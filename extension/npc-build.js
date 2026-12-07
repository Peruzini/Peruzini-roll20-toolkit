(function(root){"use strict";
const api=typeof module!=="undefined"&&module.exports?require("./npc-build-contract.js"):root.PeruziniNpcBuildContract;
const batch=typeof module!=="undefined"&&module.exports?require("./batch-contract.js"):root.PeruziniBatchContract;
const val=v=>typeof v==="boolean"||typeof v==="string"?v:v&&typeof v.checked==="boolean"?v.checked:null;
function createBuilder({writer,readCommand,batchCommand,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 return async(c,guard,deadline=c.expiresAt,writeHp=null)=>{
  const base={version:c.version,requestId:c.requestId,target:c.target},error=e=>({...base,status:"error",data:null,error:e});
  if(!api.validBuildCommand(c,clock()))return error("npc_build_invalid");
  const p=c.buildSpec,end=Math.min(c.expiresAt,deadline);let phase="preflight",changedScalars=0,hpTransition=null;const rows=[];
  try{
   const session=await writer.sessionMarker(c.target);if(!session)throw Error("session_missing");
   const check=async()=>{if(clock()>=end||await writer.sessionMarker(c.target)!==session)throw Error("session_or_deadline");await guard();if(clock()>=end||await writer.sessionMarker(c.target)!==session)throw Error("session_or_deadline");};
   const sub=(type,payload,ttl)=>{const now=clock();return {...base,type,...payload,issuedAt:now,expiresAt:Math.min(end,now+ttl)}};
   const read=async selection=>{await check();const r=await readCommand(sub("read_open_sheet",selection?{selection}:{},60000));await check();const d=r?.data;if(r?.status!=="ok"||d?.identity?.campaignId!==c.target.campaignId||d?.identity?.characterId!==c.target.characterId||d?.coverage?.sheetMode!=="npc")throw Error("npc_read_unverified");return d};
   const getScalar=(d,section,k)=>{const v=val(d.sections?.[section]?.[k]);if(typeof v!=="string"||d.coverage.scalarConflicts?.includes(k))throw Error("scalar_unobserved");return v};
   const observedRows=(d,r)=>{const v=d.repeated?.[api.rowGroups[r.section]]?.rows;if(!Array.isArray(v)||v.some(x=>typeof x.fields?.name!=="string"||x.conflicts?.includes("name")||!x.fields.name.trim())||new Set(v.map(x=>x.rowId)).size!==v.length)throw Error("row_anchor_unobserved");return v};
   const match=(d,r)=>{const v=observedRows(d,r).filter(x=>batch.matchesName(r,x.fields.name));if(v.length>1)throw Error("row_ambiguous");return v[0]??null};
   const beforeRow=(r,x)=>Object.fromEntries(Object.keys(r.fields).map(k=>{const v=val(x.fields?.[k]);if(v===null||typeof v!==typeof r.fields[k]||x.conflicts?.includes(k))throw Error("row_field_unobserved");return [k,v]}));
   const equal=(before,desired)=>Object.keys(desired).every(k=>before[k]===desired[k]);
   // A single initial snapshot checks all requested fields and row anchors.
   // No comparisons of unrelated attributes, no close/reopen between stages.
   const first=await read();
   for(const [section,keys] of Object.entries(api.scalarGroups))for(const k of keys)if(Object.hasOwn(p.fields,k))getScalar(first,section,k);
   for(const r of p.rows){const x=match(first,r);if(x)beforeRow(r,x);}
   if(Object.hasOwn(p.fields,"hp")){
    const validHp=v=>typeof v==="string"&&/^-?\d{1,9}$/.test(v);
    const before=getScalar(first,"npcCombat","hp"),max=Object.hasOwn(p.fields,"hp_max")?p.fields.hp_max:getScalar(first,"npcCombat","hp_max");
    if(!validHp(p.fields.hp)||!(before===""||validHp(before))||!validHp(max))throw Error("hp_payload");
    if(before!==p.fields.hp&&typeof writeHp!=="function")throw Error("hp_route_unavailable");
   }
   // Dependencies: base abilities, challenge/profile, combat, saves, skills.
   // Read current values afresh after earlier stages can change derived fields.
   for(const [section,keys] of Object.entries(api.scalarGroups)){
    const requested=keys.filter(k=>k!=="hp"&&Object.hasOwn(p.fields,k));if(!requested.length)continue;
    phase="scalar_"+section.toLowerCase();
    const fresh=await read({section,fields:requested});
    const edits=requested.map(field=>({section:null,rowId:null,field,before:getScalar(fresh,section,field),after:p.fields[field]})).filter(e=>e.before!==e.after);
    if(edits.length){await check();const r=await writer.execute(sub("edit_sheet_fields",{edits},120000),{session});if(r?.status!=="ok")throw Error("scalar_write_failed");changedScalars+=edits.length;}
   }
   for(const [index,r] of p.rows.entries()){
    phase="row_"+index;
    // A matching name/alias is not sufficient evidence of correct values.
    // Reconcile exact observed fields; no mutation of unrelated rows.
    const fresh=await read({section:r.section,fields:Object.keys(r.fields)}),x=match(fresh,r);
    let rowId,status;
    if(x&&equal(beforeRow(r,x),r.fields)){rowId=x.rowId;status="unchanged";}
    else{
     const spec=x?{...r,recovery:{rowId:x.rowId,before:beforeRow(r,x)}}:r;
     await check();const b=await batchCommand(sub("create_sheet_rows",{rows:[spec]},120000));
     if(b?.status!=="ok"||b.data?.outcome!=="complete"||b.data.rows?.length!==1)throw Error("row_write_failed");
     const item=b.data.rows[0];if(item.status!==(x?"recovered":"filled")||typeof item.rowId!=="string"||x&&item.rowId!==x.rowId)throw Error("row_write_unverified");
     rowId=item.rowId;status=x?"updated":"created";
    }
    rows.push({index,section:r.section,rowId,status});
   }
   // HP Current lives in the native Attributes & Abilities dialog. Run it
   // last: switching tabs may replace the sheet iframe and invalidate its write grant.
   if(Object.hasOwn(p.fields,"hp")){
    phase="scalar_npccombat";
    const fresh=await read({section:"npcCombat",fields:["hp","hp_max"]});
    const before=getScalar(fresh,"npcCombat","hp"),max=getScalar(fresh,"npcCombat","hp_max"),after=p.fields.hp;
    if(before!==after){
     if(typeof writeHp!=="function")throw Error("hp_route_unavailable");
     await check();
     try{if(await writeHp({before,after,max},async()=>clock()<end&&await writer.sessionMarker(c.target)===session)!==true)throw Error("hp_native_failed");}
     catch(e){throw Error(/^hp_[a-z_]{1,55}$/.test(e?.message??"")?e.message:"hp_native_failed");}
     await check();changedScalars++;hpTransition={before,after,max};
    }
   }
   phase="verify";
   // Only the previously observed old HP may be treated as a stale mirror.
   // Read-only bounded convergence; never reissue native input or skip final validation.
   if(hpTransition){
    let consecutive=0;
    for(let n=0;n<12;n++){
     const observed=await read({section:"npcCombat",fields:["hp","hp_max"]});
     const hp=getScalar(observed,"npcCombat","hp"),max=getScalar(observed,"npcCombat","hp_max");
     if(max!==hpTransition.max)throw Error("hp_max_changed");
     if(hp!==hpTransition.before&&hp!==hpTransition.after)throw Error("hp_readback_unexpected");
     if(hp===hpTransition.after)consecutive++;else consecutive=0;
     if(consecutive>=2)break;
     if(n===11)throw Error("hp_readback_timeout");
     await check();await sleep(350);await check();
    }
   }
   const final=await read();
   if(hpTransition&&getScalar(final,"npcCombat","hp_max")!==hpTransition.max)throw Error("hp_max_changed");
   for(const [section,keys] of Object.entries(api.scalarGroups))for(const k of keys)if(Object.hasOwn(p.fields,k)&&getScalar(final,section,k)!==p.fields[k])throw Error("scalar_readback_mismatch");
   for(const [i,r] of p.rows.entries()){const x=match(final,r);if(!x||x.rowId!==rows[i].rowId||!equal(beforeRow(r,x),r.fields))throw Error("row_readback_mismatch");}
   const data={stage:"native_npc_build_observed",outcome:"complete",persistenceConfirmed:false,scalarCount:Object.keys(p.fields).length,changedScalars,rows};
   if(!api.validBuildResult(data,p))throw Error("result_unverified");
   return {...base,status:"ok",data,error:null};
  }catch(e){
   const known=["session_missing","session_or_deadline","npc_read_unverified","scalar_unobserved","row_anchor_unobserved","row_ambiguous","row_field_unobserved","scalar_write_failed","row_write_failed","row_write_unverified","scalar_readback_mismatch","row_readback_mismatch","result_unverified"];
   return error("npc_build_"+phase+":"+(known.includes(e?.message)||/^hp_[a-z_]{1,55}$/.test(e?.message??"")?e.message:"operation_interrupted"));
  }
 };
}
const apiOut={createBuilder};if(typeof module!=="undefined"&&module.exports)module.exports=apiOut;else root.PeruziniNpcBuild=apiOut;
})(globalThis);
