(function(root){"use strict";
const api=typeof module!=="undefined"&&module.exports?require("./batch-contract.js"):root.PeruziniBatchContract;
const groupFor=s=>s.startsWith("spell-")?"spells":({...{"npctrait":"npcTraits","npcaction":"npcActions","npcbonusaction":"npcBonusActions","npcreaction":"npcReactions","npcaction-l":"npcLegendaryActions","npcaction-m":"npcMythicActions"},attack:"attacks",inventory:"equipment",traits:"features",proficiencies:"proficiencies"})[s];
const own=(o,k)=>Object.hasOwn(o,k);
const valueOf=v=>typeof v==="string"||typeof v==="boolean"?v:v&&typeof v.checked==="boolean"?v.checked:null;
function createBatchWriter({writer,readCommand,clock=Date.now}){
 return async cmd=>{
  if(!api.validBatchCommand(cmd,clock()))throw Error("invalid_batch");
  const base={version:cmd.version,requestId:cmd.requestId,target:cmd.target};
  const session=await writer.sessionMarker(cmd.target);
  const results=[];let stopped=false,uncertain=false;
  const sub=(type,payload,ttl)=>{const now=clock();return {...base,type,...payload,issuedAt:now,expiresAt:Math.min(cmd.expiresAt,now+ttl)};};
  const read=async(selection)=>{
   if(clock()>=cmd.expiresAt)throw Error("deadline");
   const response=await readCommand(sub("read_open_sheet",{selection},60000));
   if(response?.status!=="ok")throw Error("read_failed");
   const rows=response.data?.repeated?.[groupFor(selection.section)]?.rows;
   if(!Array.isArray(rows))throw Error("read_scope");
   return rows;
  };
  for(const [index,r] of cmd.rows.entries()){
   const item=(status,rowId=null,error=null)=>results.push({index,section:r.section,rowId,status,error});
   if(stopped){item("not_attempted");continue;}
   let rowId=null,attempted=false,phase="preflight";
   try{
    if(!session||await writer.sessionMarker(cmd.target)!==session||clock()>=cmd.expiresAt)throw Error("session_or_deadline");
    const anchor=api.anchors[r.section],name=r.fields[anchor];
    const observed=await read({section:r.section,fields:[anchor]});
    if(observed.some(x=>typeof x.fields?.[anchor]!=="string"||x.conflicts?.includes(anchor)))throw Error("anchor_unobserved");
    const duplicates=observed.filter(x=>api.matchesName(r,x.fields[anchor]));
    if(duplicates.length>1)throw Error("ambiguous_existing");
    // A matching existing name is never edited. A new row is permitted only
    // if all native row IDs agree with the selectively observed anchors.
    const recovery=r.recovery;
    if(recovery){
     phase="recover_preflight";
     const existing=observed.find(x=>x.rowId===recovery.rowId);
     if(!existing||existing.fields[anchor]!==recovery.before[anchor]||duplicates.some(x=>x.rowId!==recovery.rowId))throw Error("recovery_anchor_mismatch");
     rowId=recovery.rowId;
    }else{
     if(duplicates.length===1){item("skipped_existing",duplicates[0].rowId);continue;}
     if(observed.some(x=>!x.fields[anchor].trim()))throw Error("blank_existing_row");
     phase="create";attempted=true;
    const created=await writer.execute(sub("manage_sheet_row",{rowAction:{action:"create",section:r.section,rowId:null,anchorField:null,anchorValue:null}},120000),{session,expectedIds:observed.map(x=>x.rowId).sort()});
    if(created?.status!=="ok"){
     // Only explicit preflight/authorization rejection proves this creation did not run.
     if(typeof created?.error==="string"&&(/^(preflight:|precondition:)/.test(created.error)||["write_session_missing","identity_changed","row_context_changed","row_pointer_moved","batch_row_set_changed"].includes(created.error)))attempted=false;
     throw Error("create_failed");
    }
    rowId=created.data?.rowId??null;
     if(!rowId)throw Error("row_id_missing");
    }
    phase=recovery?"read_recovery_row":"read_new_row";
    const keys=Object.keys(r.fields),fresh=await read({section:r.section,rowId,fields:keys});
    if(fresh.length!==1||fresh[0].rowId!==rowId)throw Error("new_row_unobserved");
    const f=fresh[0].fields;
    if(!own(f,anchor)||f[anchor]!== (recovery?recovery.before[anchor]:""))throw Error(recovery?"recovery_anchor_mismatch":"new_anchor_not_blank");
    const edits=[];
    for(const field of keys){
     const before=valueOf(f[field]),after=r.fields[field];
     if(!own(f,field)||fresh[0].conflicts?.includes(field)||before===null||typeof before!==typeof after)throw Error("new_field_unobserved");
     if(recovery&&before!==recovery.before[field])throw Error("recovery_value_mismatch");
     if(before!==after)edits.push({section:r.section,rowId,field,before,after});
    }
    phase="fill";
    // Activate a native attack before preflighting dependent controls. Each
    // stage is checked against the exact row and existing grant; never resend.
    const activate=edits.filter(e=>e.field==="attack_flag"&&e.after===true&&r.section.startsWith("npcaction")||e.field==="attack_flag"&&e.after===true&&["npcbonusaction","npcreaction"].includes(r.section));
    const stages=activate.length?[activate,edits.filter(e=>!activate.includes(e))]:[edits];
    for(const stage of stages){
     if(!stage.length)continue;
     if(await writer.sessionMarker(cmd.target)!==session||clock()>=cmd.expiresAt)throw Error("session_or_deadline");
     attempted=true;
     const filled=await writer.execute(sub("edit_sheet_fields",{edits:stage},120000),{session});
     if(filled?.status!=="ok"){
      const detail=typeof filled?.error==="string"&&/^(?:preflight\[\d{1,2}\]:[a-z_]+(?::[a-z0-9_]+)?|write_uncertain_read_before_retry:[a-z_]+:[a-z_]+|write_session_missing|identity_changed)$/.test(filled.error)?filled.error:"unclassified";
      // The real NPC trait write returned this error despite saving both
      // values. Reconcile by read only, with all stage fields equal; never retry.
      if(/^write_uncertain_read_before_retry:(?:commit_input|post_input):native_value_not_confirmed$/.test(detail)&&await writer.sessionMarker(cmd.target)===session){
       const check=await read({section:r.section,rowId,fields:stage.map(e=>e.field)});
       if(check.length===1&&check[0].rowId===rowId&&stage.every(e=>!check[0].conflicts?.includes(e.field)&&valueOf(check[0].fields?.[e.field])===e.after))continue;
      }
      throw Error("fill_failed:"+detail.slice(0,110));
     }
    }
    phase="verify";
    const final=await read({section:r.section,rowId,fields:keys});
    if(final.length!==1||final[0].rowId!==rowId||keys.some(k=>final[0].conflicts?.includes(k)||valueOf(final[0].fields?.[k])!==r.fields[k]))throw Error("readback_mismatch");
    item(recovery?"recovered":"filled",rowId);
   }catch(e){
    const known=["deadline","read_failed","read_scope","session_or_deadline","anchor_unobserved","ambiguous_existing","blank_existing_row","create_failed","row_id_missing","new_row_unobserved","new_anchor_not_blank","new_field_unobserved","fill_failed","readback_mismatch","recovery_anchor_mismatch","recovery_value_mismatch"];
    uncertain=attempted;stopped=true;item(uncertain?"uncertain":"blocked",uncertain?rowId:null,phase+":"+(known.includes(e?.message)||/^fill_failed:(?:preflight\[\d{1,2}\]:[a-z_]+(?::[a-z0-9_]+)?|write_uncertain_read_before_retry:[a-z_]+:[a-z_]+|write_session_missing|identity_changed|unclassified)$/.test(e?.message||"")?e.message:"operation_failed"));
   }
  }
  return {...base,status:"ok",data:{stage:"native_batch_observed",persistenceConfirmed:false,outcome:stopped?"partial":"complete",mutationPossible:uncertain,rows:results},error:null};
 };
}
const exportsApi={createBatchWriter};
if(typeof module!=="undefined"&&module.exports)module.exports=exportsApi;else root.PeruziniBatchWrite=exportsApi;
})(globalThis);
