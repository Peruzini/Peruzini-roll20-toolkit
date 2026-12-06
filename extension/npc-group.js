(function(root){"use strict";
const api=typeof module!=="undefined"&&module.exports?require("./npc-group-contract.js"):root.PeruziniNpcGroupContract;
const build=typeof module!=="undefined"&&module.exports?require("./npc-build-contract.js"):root.PeruziniNpcBuildContract;
const rowFields=["name","description","attack_flag","attack_type","attack_range","attack_tohit","attack_target","attack_damage","attack_damagetype","attack_damage2","attack_damagetype2"];
const norm=v=>v.normalize("NFC").toLocaleLowerCase("pt-BR");
const val=v=>typeof v==="string"||typeof v==="boolean"?v:v&&typeof v.checked==="boolean"?v.checked:null;
function modelFromSnapshot(d){
 if(d?.coverage?.sheetMode!=="npc"||d.coverage.selection||!Array.isArray(d.coverage.npcNativeRows)||!d.sections||!d.repeated)throw Error("template_unverified");
 const fields={},rows=[];
 for(const [section,keys] of Object.entries(build.scalarGroups))for(const k of keys){
  if(d.coverage.scalarConflicts?.includes(k))throw Error("template_scalar_conflict");
  const v=val(d.sections[section]?.[k]);if(typeof v==="string")fields[k]=v;
 }
 // Do not copy an incomplete core or truncated/missing native repeating rows.
 if([...build.scalarGroups.npcAbilities,"npc_ac","hp_max"].some(k=>typeof fields[k]!=="string"||!fields[k].trim()))throw Error("template_core_unobserved");
 const native=d.coverage.npcNativeRows;
 if(native.length!==Object.keys(build.rowGroups).length)throw Error("template_rows_unverified");
 for(const [section,group] of Object.entries(build.rowGroups)){
  const g=native.filter(x=>x.section===section),observed=d.repeated[group]?.rows;
  if(g.length!==1||g[0].truncated||!Array.isArray(g[0].rows)||g[0].count!==g[0].rows.length||!Array.isArray(observed)||new Set(observed.map(x=>x.rowId)).size!==observed.length||JSON.stringify(observed.map(x=>x.rowId).sort())!==JSON.stringify(g[0].rows.map(x=>x.rowId).sort()))throw Error("template_rows_unverified");
  for(const r of observed){
   const out={};
   for(const k of rowFields){if(r.conflicts?.includes(k))throw Error("template_row_conflict");const v=val(r.fields?.[k]);if(v!==null)out[k]=v;}
   if(typeof out.name!=="string"||!out.name.trim()||typeof out.description!=="string")throw Error("template_row_unobserved");
   if(out.attack_flag===true&&["attack_type","attack_range","attack_tohit","attack_target","attack_damage","attack_damagetype"].some(k=>typeof out[k]!=="string"))throw Error("template_attack_unobserved");
   if(out.attack_flag!==true)for(const k of rowFields.filter(k=>k.startsWith("attack_")&&k!=="attack_flag"))delete out[k];
   rows.push({section,fields:out});
  }
 }
 const spec={fields,rows};if(!build.validBuildSpec(spec))throw Error("template_unsupported");return spec;
}
function createGroupRunner({policy,clock=Date.now}){
 return async(c,executeOne)=>{
  const base={version:c.version,requestId:c.requestId,target:c.target},error=reason=>({...base,status:"error",data:null,error:reason});
  if(!api.validGroupCommand(c,clock()))return error("npc_group_invalid");
  const p=c.groupSpec;let session=null,started=false;const results=[];
  const child=(type,characterId,payload,ttl)=>{const now=clock();return {...base,type,target:{campaignId:api.TARGET.campaignId,characterId},...payload,issuedAt:now,expiresAt:Math.min(c.expiresAt,now+ttl)}};
  const reason=r=>typeof r?.error==="string"&&/^[a-z_0-9:]{1,160}$/.test(r.error)?r.error:"operation_unverified";
  try{
   session=await policy.prepareGroup(c.requestId,c.expiresAt);if(!session)return error("npc_group_scope_blocked");
   const tree=session.preview,ids=new Set(tree.members.map(x=>x.characterId)),folders=new Set(tree.folders.map(x=>x.folderId));
   if(p.models.some(m=>m.sourceCharacterId&&!ids.has(m.sourceCharacterId))||p.members.some(m=>m.kind==="update"?!ids.has(m.characterId):!folders.has(m.parentFolderId)||tree.members.some(x=>x.folderId===m.parentFolderId&&norm(x.characterName)===norm(m.name))))return error("npc_group_scope_or_duplicate");
   if(!await policy.beginGroup(session))return error("npc_group_scope_blocked");started=true;
   const check=async()=>clock()<c.expiresAt&&await policy.groupCurrent(session);
   const models=new Map();
   // Resolve every source before any destination mutation, even if it is also
   // a target. A source is read through the normal verified NPC navigator.
   for(const m of p.models){
    if(!await check())return error("npc_group_revoked");
    if(m.spec){models.set(m.modelId,m.spec);continue;}
    const r=await executeOne(child("read_open_sheet",m.sourceCharacterId,{},60000),session);
    if(r?.status!=="ok")return error("npc_group_template_read_failed");
    if(r.data?.identity?.campaignId!==api.TARGET.campaignId||r.data?.identity?.characterId!==m.sourceCharacterId)return error("npc_group_template_identity");
    try{models.set(m.modelId,modelFromSnapshot(r.data));}catch{return error("npc_group_template_unverified");}
   }
   const specs=p.members.map(m=>{const model=models.get(m.modelId);return {fields:{...model.fields,...m.fields},rows:model.rows}});
   if(specs.some(s=>!build.validBuildSpec(s)))return error("npc_group_template_invalid");
   let stopped=false;
   for(const [i,m] of p.members.entries()){
    const record=(status,characterId=null,error=null)=>results.push({index:i,kind:m.kind,characterId,status,error});
    if(stopped){record("not_attempted");continue;}
    if(!await check()){record("blocked",null,"group_revoked_or_expired");stopped=true;continue;}
    let id=m.kind==="update"?m.characterId:null,attempted=false;
    try{
     if(m.kind==="create"){
      attempted=true;const r=await executeOne(child("create_npc_journal_entry","npc-journal-create",{createSpec:{kind:"npc",parentFolderId:m.parentFolderId,name:m.name}},120000),session);
      if(r?.status!=="ok"||r.data?.kind!=="npc"||r.data?.npcModeConfirmed!==true||typeof r.data?.entryId!=="string"){record("uncertain",null,reason(r));stopped=true;continue;}
      id=r.data.entryId;
     }
     if(!await check()){record(attempted?"uncertain":"blocked",attempted?id:null,"group_revoked_or_expired");stopped=true;continue;}
     attempted=true;
     const r=await executeOne(child("build_npc_sheet",id,{buildSpec:specs[i]},240000),session);
     if(r?.status!=="ok"||!build.validBuildResult(r.data,specs[i])){record("uncertain",id,reason(r));stopped=true;continue;}
     record("complete",id);
    }catch{record(attempted?"uncertain":"blocked",attempted?id:null,"operation_interrupted");stopped=true;}
    finally{await policy.checkpointGroup(session,results);}
   }
   const data={stage:"native_npc_group_observed",outcome:results.every(r=>r.status==="complete")?"complete":"partial",persistenceConfirmed:false,mutationPossible:results.some(r=>r.status==="uncertain"),members:results};
   return api.validGroupResult(data,p)?{...base,status:"ok",data,error:null}:error("npc_group_result_unverified");
  }catch{return error("npc_group_execution_uncertain")}
  finally{if(started&&!await policy.flight())await policy.clearGroup(session);}
 };
}
const apiOut={modelFromSnapshot,createGroupRunner};if(typeof module!=="undefined"&&module.exports)module.exports=apiOut;else root.PeruziniNpcGroup=apiOut;
})(globalThis);
