// Durable FIFO per authenticated device. Exactly one in-flight mutation; no re-delivery of claimed commands.
// Results are repeat-readable for a bounded retention period; expiry is an explicit terminal outcome.
import { validEdits, validRowAction } from './edit-contract.mjs';
import { validSelection, validSelectedData } from './read-selection.mjs';
import { validBatch, validBatchResult } from './batch-contract.mjs';
import { validBuildSpec, validBuildResult } from './npc-build-contract.mjs';
import { TARGET as groupTarget, TTL as groupTTL, validGroupSpec, validGroupResult } from './npc-group-contract.mjs';
const VERSION="r20-bridge-1",TTL=60000,RESULT_TTL=30*60000,MAX_BYTES=128*1024,MAX_RECORDS=128,MAX_PENDING=4,MAX_STATE_BYTES=1500000,READ_RESERVE=MAX_BYTES+8192,SMALL_RESERVE=8192;
const id=x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const object=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const targetOk=t=>exact(t,["campaignId","characterId"])&&id(t.campaignId)&&id(t.characterId);
const journalTarget={campaignId:"21274538",characterId:"journal-authorized"},treeTarget={campaignId:"21274538",characterId:"npc-folder-tree"},createTarget={campaignId:"21274538",characterId:"npc-journal-create"};
export const validCreateSpec=q=>exact(q,["kind","parentFolderId","name"])&&["folder","npc"].includes(q.kind)&&id(q.parentFolderId)&&typeof q.name==="string"&&q.name.length>=1&&q.name.length<=160&&q.name.trim()===q.name&&!/[\u0000-\u001f]/.test(q.name);
const validCreateData=(d,q)=>exact(d,["stage","kind","parentFolderId","entryId","name","npcModeConfirmed","persistenceConfirmed"])&&d.stage==="native_journal_creation_observed"&&d.kind===q.kind&&d.parentFolderId===q.parentFolderId&&id(d.entryId)&&d.entryId!==q.parentFolderId&&d.name===q.name&&d.npcModeConfirmed===(q.kind==="npc")&&d.persistenceConfirmed===false;
export const validTreeQuery=q=>exact(q,["offset","limit","snapshot"])&&Number.isSafeInteger(q.offset)&&q.offset>=0&&q.offset<=2000&&Number.isSafeInteger(q.limit)&&q.limit>=1&&q.limit<=100&&(q.snapshot===null||receiptOk(q.snapshot));
const validTreeData=(d,now,q)=>exact(d,["campaignId","rootId","folderName","snapshot","offset","limit","total","entries","observedAt","expiresAt"])&&d.campaignId===treeTarget.campaignId&&id(d.rootId)&&d.folderName==="Peruzini NPC"&&receiptOk(d.snapshot)&&(q.snapshot===null||d.snapshot===q.snapshot)&&d.offset===q.offset&&d.limit===q.limit&&Number.isSafeInteger(d.total)&&d.total>=1&&d.total<=2000&&d.offset<=d.total&&Array.isArray(d.entries)&&d.entries.length===Math.min(q.limit,d.total-d.offset)&&new Set(d.entries.map(e=>e?.kind+":"+e?.id)).size===d.entries.length&&d.entries.every(e=>exact(e,["kind","id","name","parentFolderId"])&&["folder","character"].includes(e.kind)&&id(e.id)&&typeof e.name==="string"&&e.name.length>0&&e.name.length<=160&&e.name.trim()===e.name&&!/[\u0000-\u001f]/.test(e.name)&&(e.kind==="folder"&&e.id===d.rootId?e.parentFolderId===null&&e.name==="Peruzini NPC":id(e.parentFolderId)&&e.parentFolderId!==e.id))&&Number.isSafeInteger(d.observedAt)&&Number.isSafeInteger(d.expiresAt)&&d.observedAt<=now+5000&&d.expiresAt>now&&d.expiresAt===d.observedAt+120000;
const same=(a,b)=>targetOk(a)&&targetOk(b)&&a.campaignId===b.campaignId&&a.characterId===b.characterId;
const validJournalData=(d,now)=>exact(d,["campaignId","folderName","missionFolderName","members","observedAt","expiresAt"])&&d.campaignId===journalTarget.campaignId&&d.folderName==="Peruzini NPC"&&d.missionFolderName==="A Maldição de Porto Alvor"&&Number.isSafeInteger(d.observedAt)&&Number.isSafeInteger(d.expiresAt)&&d.observedAt<=now+5000&&d.expiresAt>now&&d.expiresAt>=d.observedAt&&d.expiresAt-d.observedAt<=1800000&&Array.isArray(d.members)&&d.members.length>=1&&d.members.length<=12&&new Set(d.members.map(m=>m?.characterId)).size===d.members.length&&d.members.every(m=>exact(m,["characterId","characterName"])&&id(m.characterId)&&m.characterId!==journalTarget.characterId&&typeof m.characterName==="string"&&m.characterName.length>0&&m.characterName.length<=160&&m.characterName.trim()===m.characterName&&!/[\u0000-\u001f]/.test(m.characterName));
const fail=code=>Object.assign(Error(code),{code});
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(x))),b=>b.toString(16).padStart(2,"0")).join("");
const writeType=t=>["edit_sheet_fields","manage_sheet_row","fill_backpack_weight","create_sheet_rows","create_npc_journal_entry","build_npc_sheet","manage_npc_group"].includes(t);
const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).byteLength;
const terminal=c=>["completed","acknowledged","expired_unclaimed","expired_claimed"].includes(c.phase);
const reserveFor=c=>["manage_sheet_row","create_sheet_rows","create_npc_journal_entry","build_npc_sheet","manage_npc_group"].includes(c.command.type)?SMALL_RESERVE:c.command.type==="edit_sheet_fields"&&Array.isArray(c.command.edits)?Math.min(READ_RESERVE,bytes(c.command.edits)+SMALL_RESERVE):READ_RESERVE;
const reservedBytes=list=>list.filter(c=>!terminal(c)||c.phase==="expired_claimed").reduce((n,c)=>n+reserveFor(c),0);
const receiptOk=x=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
const ackSummary=c=>({status:"acknowledged",requestId:c.command.requestId,retainUntil:c.retainUntil,resultStatus:c.resultStatus,mutationPossible:c.mutationPossible});
const records=s=>Array.isArray(s.commands)?s.commands:s.command?[s.command]:[];
export function pruneCommand(s,now){
 const old=records(s),d=s.device;
 let changed=!!s.command;
 const next=[];
 for(const c of old){
  if(!d||c.deviceId!==d.id||d.expiresAt<=now){changed=true;continue;}
  if(terminal(c)){
   if(c.retainUntil>now)next.push(c);else changed=true;
  }else if(c.command.expiresAt<=now){
   changed=true;
   const retainUntil=c.command.expiresAt+RESULT_TTL;
   if(retainUntil>now)next.push({...c,phase:c.phase==="queued"?"expired_unclaimed":"expired_claimed",retainUntil,finishedAt:c.command.expiresAt});
  }else next.push(c);
 }
 if(!changed)return s;
 const {command,...rest}=s;
 return {...rest,commands:next};
}
function withRecords(s,list){const {command,...rest}=s;return {...rest,commands:list};}
function put(s,c){return withRecords(s,records(s).map(x=>x.command.requestId===c.command.requestId?c:x));}
function diagnostic(s,now){
 const list=records(s),d=s.device;
 return {queued:list.filter(c=>c.phase==="queued").length,claimed:list.filter(c=>c.phase==="claimed").length,
  retained:list.filter(c=>terminal(c)&&c.phase!=="acknowledged").length,acknowledged:list.filter(c=>c.phase==="acknowledged").length,capacity:MAX_RECORDS,storageBytes:bytes(s),storageLimitBytes:MAX_STATE_BYTES,reservedBytes:reservedBytes(list),availableBytes:Math.max(0,MAX_STATE_BYTES-bytes(s)-reservedBytes(list)),
  lastPoll:Number.isSafeInteger(d?.lastPoll)?new Date(d.lastPoll).toISOString():null,
  lastClaim:Number.isSafeInteger(d?.lastClaim)?new Date(d.lastClaim).toISOString():null,
  lastResult:Number.isSafeInteger(d?.lastResult)?new Date(d.lastResult).toISOString():null,
  consumerReport:d?.consumerReport??null,
  consumer:Number.isSafeInteger(d?.lastPoll)&&now-d.lastPoll<=45000?"active":"not_observed"};
}
export function createCommandChannel({store,clock=Date.now,makeId=()=>crypto.randomUUID()}){
 if(typeof store?.transact!=="function")throw fail("storage_unavailable");
 const tx=(owner,fn)=>store.transact(owner,current=>{const now=clock();return fn(pruneCommand(current??{pairing:null,device:null},now),now)});
 const authenticate=async (deviceId,token)=>{if(!uuid(deviceId)||typeof token!=="string"||! /^[0-9a-f]{64}$/.test(token))throw fail("unauthorized");return {deviceId,tokenHash:await hash(token)};};
 const guard=(s,now,a)=>{const d=s.device;if(!d||d.id!==a.deviceId||d.tokenHash!==a.tokenHash||d.expiresAt<=now)throw fail("unauthorized");};
 return {
  async enqueue(owner,target,edits=null,rowAction=null,selection=null,rows=null,operationId=null,journal=false,treeQuery=null,createSpec=null,buildSpec=null,groupSpec=null){
   if(groupSpec!==null&&(!validGroupSpec(groupSpec)||!same(target,groupTarget)||!uuid(operationId)||journal!==false||[edits,rowAction,selection,rows,treeQuery,createSpec,buildSpec].some(x=>x!==null)))throw fail("invalid_target");
   if(groupSpec===null&&same(target,groupTarget))throw fail("invalid_target");
   if(buildSpec!==null&&(!validBuildSpec(buildSpec)||target?.campaignId!=="21274538"||!uuid(operationId)||journal!==false||[edits,rowAction,selection,rows,treeQuery,createSpec].some(x=>x!==null)||[journalTarget.characterId,treeTarget.characterId,createTarget.characterId].includes(target.characterId)))throw fail("invalid_target");
   if(createSpec!==null&&(!validCreateSpec(createSpec)||!same(target,createTarget)||!uuid(operationId)||journal!==false||[edits,rowAction,selection,rows,treeQuery].some(x=>x!==null)))throw fail("invalid_target");
   if(createSpec===null&&same(target,createTarget))throw fail("invalid_target");
   if(treeQuery!==null&&(!validTreeQuery(treeQuery)||!same(target,treeTarget)||journal!==false||[edits,rowAction,selection,rows,operationId].some(x=>x!==null)))throw fail("invalid_target");
   if(treeQuery===null&&same(target,treeTarget))throw fail("invalid_target");
   if(journal!==false&&(journal!==true||!same(target,journalTarget)||[edits,rowAction,selection,rows,operationId].some(x=>x!==null)))throw fail("invalid_target");
   if(!journal&&same(target,journalTarget))throw fail("invalid_target");
   if(operationId!==null&&(rows===null&&createSpec===null&&buildSpec===null&&groupSpec===null||!uuid(operationId)))throw fail("invalid_operation_id");
   if(rows!==null&&(!validBatch(rows)||edits!==null||rowAction!==null||selection!==null))throw fail("invalid_batch");
   if(selection!==null&&(!validSelection(selection)||edits!==null||rowAction!==null))throw fail("invalid_selection");
   if(!targetOk(target))throw fail("invalid_target");
   if(edits!==null&&!validEdits(edits)||rowAction!==null&&(!validRowAction(rowAction)||edits!==null))throw fail("invalid_edits");
   const requestId=operationId===null?makeId():operationId.toLowerCase();if(!uuid(requestId))throw fail("invalid_request_id");
   // Canonicalize object keys, not array order or text, for a stable retry digest.
   const canonical=v=>Array.isArray(v)?v.map(canonical):object(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
   const operationDigest=operationId===null?null:await hash(JSON.stringify(canonical(groupSpec!==null?{target,groupSpec}:buildSpec!==null?{target,buildSpec}:createSpec===null?{target,rows}:{target,createSpec})));
   return tx(owner,(s,now)=>{
    const list=records(s);
    const existing=list.find(c=>c.command.requestId===requestId);
    if(existing&&operationDigest!==null){
     if(existing.operationDigest!==operationDigest)throw fail("operation_conflict");
     return {state:s,result:{status:existing.phase,requestId,duplicate:true,expiresAt:existing.command.expiresAt,...(terminal(existing)?{retainUntil:existing.retainUntil}:{}),...(existing.phase==="expired_claimed"?{mutationPossible:true}:{})}};
    }
    const d=s.device;if(!d||d.expiresAt<=now||!Number.isSafeInteger(d.lastSeen)||d.lastSeen>now||now-d.lastSeen>90000)throw fail("device_offline");if(list.filter(c=>c.phase!=="acknowledged").length>=MAX_RECORDS)throw fail("queue_capacity");
    if(list.filter(c=>!terminal(c)).length>=MAX_PENDING)throw fail("command_busy");
    if(list.some(c=>c.command.requestId===requestId))throw fail("invalid_request_id");
    const command={version:VERSION,requestId,type:groupSpec!==null?"manage_npc_group":buildSpec!==null?"build_npc_sheet":createSpec!==null?"create_npc_journal_entry":treeQuery!==null?"read_npc_folder_tree":journal?"read_authorized_journal":rows!==null?"create_sheet_rows":rowAction!==null?"manage_sheet_row":edits===null?"read_open_sheet":"edit_sheet_fields",target,...(groupSpec===null?{}:{groupSpec}),...(buildSpec===null?{}:{buildSpec}),...(createSpec===null?{}:{createSpec}),...(treeQuery===null?{}:{treeQuery}),...(edits===null?{}:{edits}),...(rowAction===null?{}:{rowAction}),...(selection===null?{}:{selection}),...(rows===null?{}:{rows}),issuedAt:now,expiresAt:now+(groupSpec!==null?groupTTL:buildSpec!==null?240000:edits===null&&rowAction===null&&rows===null&&createSpec===null?TTL:120000)};
    const next=withRecords(s,[...list,{phase:"queued",deviceId:d.id,command,...(operationDigest===null?{}:{operationDigest})}]);
    const reserved=reservedBytes(records(next));
    if(bytes(next)+reserved>MAX_STATE_BYTES)throw fail("queue_capacity");
    return {state:next,result:{status:"queued",requestId,expiresAt:command.expiresAt,position:list.filter(c=>!terminal(c)).length+1}};
   });
  },
  async poll(owner,deviceId,token,{recordContact=true}={}){
   const a=await authenticate(deviceId,token);
   return tx(owner,(s,now)=>{guard(s,now,a);const list=records(s);
    const contacted=recordContact?{...s,device:{...s.device,lastPoll:now}}:s;
    if(list.some(c=>c.phase==="claimed"))return {state:contacted,result:{command:null}};
    const c=list.find(c=>c.phase==="queued");
    if(!c)return {state:contacted,result:{command:null}};
    return {state:put({...contacted,device:{...contacted.device,lastPoll:now,lastClaim:now}},{...c,phase:"claimed",claimedAt:now}),result:{command:c.command}};
   });
  },
  async submit(owner,deviceId,token,result){
   const a=await authenticate(deviceId,token);
   if(bytes(result??null)>MAX_BYTES+4096)throw fail("invalid_result");
   const digest=await hash(JSON.stringify(result??null));
   return tx(owner,(s,now)=>{guard(s,now,a);const c=records(s).find(c=>c.command.requestId===result?.requestId);
    if(c?.phase==="completed"){if(JSON.stringify(c.result)===JSON.stringify(result))return {state:s,result:{accepted:true,duplicate:true}};throw fail("invalid_result");}
    if(c?.phase==="acknowledged"){if(c.resultDigest===digest)return {state:s,result:{accepted:true,duplicate:true}};throw fail("invalid_result");}
    if(!c||!["claimed","expired_claimed"].includes(c.phase))throw fail("command_unavailable");
    const cmd=c.command;
    if(!exact(result,["version","requestId","status","target","data","error"])||result.version!==VERSION||result.requestId!==cmd.requestId||!same(result.target,cmd.target)||!["ok","unavailable","identity_mismatch","ambiguous","error"].includes(result.status))throw fail("invalid_result");
    if(result.status==="ok"){
     const d=result.data;
     if(cmd.type==="manage_npc_group"){
      if(result.error!==null||!validGroupResult(d,cmd.groupSpec))throw fail("invalid_result");
     }else if(cmd.type==="build_npc_sheet"){
      if(result.error!==null||!validBuildResult(d,cmd.buildSpec))throw fail("invalid_result");
     }else if(cmd.type==="create_npc_journal_entry"){
      if(result.error!==null||!validCreateData(d,cmd.createSpec))throw fail("invalid_result");
     }else if(cmd.type==="read_npc_folder_tree"){
      if(result.error!==null||!validTreeData(d,now,cmd.treeQuery))throw fail("invalid_result");
     }else if(cmd.type==="read_authorized_journal"){
      if(result.error!==null||!validJournalData(d,now))throw fail("invalid_result");
     }else if(cmd.type==="create_sheet_rows"){
      if(result.error!==null||!validBatchResult(d,cmd.rows))throw fail("invalid_result");
     }else if(cmd.type==="manage_sheet_row"){
      const a=cmd.rowAction;
      if(result.error!==null||!exact(d,["stage","persistenceConfirmed","action","section","rowId","beforeCount","afterCount"])||d.stage!=="native_row_change_observed"||d.persistenceConfirmed!==false||d.action!==a.action||d.section!==a.section||!id(d.rowId)||!Number.isSafeInteger(d.beforeCount)||!Number.isSafeInteger(d.afterCount)||d.beforeCount<0||d.afterCount<0||(a.action==="create"?d.afterCount!==d.beforeCount+1:d.rowId!==a.rowId||d.afterCount!==d.beforeCount-1))throw fail("invalid_result");
     }else if(cmd.type==="edit_sheet_fields"){
      if(result.error!==null||!exact(d,["stage","persistenceConfirmed","results"])||d.stage!=="native_input_observed"||d.persistenceConfirmed!==false||!Array.isArray(d.results)||d.results.length!==cmd.edits.length||d.results.some((v,i)=>!exact(v,["section","rowId","field","before","after","status"])||v.status!=="native_input_observed"||Object.keys(cmd.edits[i]).some(k=>JSON.stringify(v[k])!==JSON.stringify(cmd.edits[i][k]))))throw fail("invalid_result");
     }else if(result.error!==null||!object(d)||d.schemaVersion!=="0.3.0"||d.identity?.campaignId!==cmd.target.campaignId||d.identity?.characterId!==cmd.target.characterId||d.coverage?.status!=="partial"||!object(d.sections)||!object(d.repeated)||(cmd.selection?!validSelectedData(d,cmd.selection):Object.hasOwn(d.coverage,"selection"))||new TextEncoder().encode(JSON.stringify(d)).byteLength>MAX_BYTES)throw fail("invalid_result");
    }else if(result.data!==null||typeof result.error!=="string"||!result.error.length||result.error.length>200)throw fail("invalid_result");
    if(new TextEncoder().encode(JSON.stringify(result)).byteLength>MAX_BYTES+4096)throw fail("invalid_result");
    return {state:put({...s,device:{...s.device,lastResult:now}},{...c,phase:"completed",result,finishedAt:now,retainUntil:["read_authorized_journal","read_npc_folder_tree"].includes(cmd.type)&&result.status==="ok"?Math.min(now+RESULT_TTL,result.data.expiresAt):now+RESULT_TTL}),result:{accepted:true}};
   });
  },
  async collect(owner,requestId,expectedType="read_open_sheet"){
   if(!uuid(requestId))throw fail("invalid_request_id");
   const value=await tx(owner,(s)=>{const c=records(s).find(c=>c.command.requestId===requestId);
    if(!c||(expectedType==="write"?!writeType(c.command.type):c.command.type!==expectedType))return {state:s,result:{status:"not_available",requestId}};
    if(c.phase==="completed")return {state:s,result:{status:"completed",requestId,result:c.result,retainUntil:c.retainUntil}};
    if(c.phase==="acknowledged")return {state:s,result:ackSummary(c)};
    if(terminal(c))return {state:s,result:{status:c.phase,requestId,expiresAt:c.command.expiresAt,retainUntil:c.retainUntil,mutationPossible:c.phase==="expired_claimed"&&writeType(c.command.type)}};
    return {state:s,result:{status:c.phase,requestId,expiresAt:c.command.expiresAt}};
   });
   return value.status==="completed"?{...value,receipt:await hash(JSON.stringify(value.result))}:value;
  },
  async acknowledge(owner,requestId,receipt){
   if(!uuid(requestId))throw fail("invalid_request_id");
   if(!receiptOk(receipt))throw fail("invalid_receipt");
   const snapshot=await tx(owner,s=>({state:s,result:records(s).find(c=>c.command.requestId===requestId)??null}));
   if(!snapshot)return {status:"not_available",requestId};
   if(snapshot.phase==="acknowledged"){
    if(snapshot.resultDigest!==receipt)throw fail("invalid_receipt");
    return ackSummary(snapshot);
   }
   if(snapshot.phase!=="completed")return {status:"not_completed",requestId,phase:snapshot.phase};
   const serialized=JSON.stringify(snapshot.result);
   if(await hash(serialized)!==receipt)throw fail("invalid_receipt");
   return tx(owner,s=>{
    const c=records(s).find(x=>x.command.requestId===requestId);
    if(!c)return {state:s,result:{status:"not_available",requestId}};
    if(c.phase==="acknowledged"){
     if(c.resultDigest!==receipt)throw fail("invalid_receipt");
     return {state:s,result:ackSummary(c)};
    }
    if(c.phase!=="completed"||JSON.stringify(c.result)!==serialized)throw fail("result_changed");
    const {version,type,target,expiresAt}=c.command;
    const compact={phase:"acknowledged",deviceId:c.deviceId,command:{version,requestId,type,target,expiresAt},retainUntil:c.retainUntil,finishedAt:c.finishedAt,resultDigest:receipt,...(c.operationDigest?{operationDigest:c.operationDigest}:{}),resultStatus:c.result.status,mutationPossible:writeType(type)&&(c.result.status!=="ok"||c.result.data?.mutationPossible===true)};
    return {state:put(s,compact),result:ackSummary(compact)};
   });
  },
  status(owner){return tx(owner,(s,now)=>({state:s,result:diagnostic(s,now)}));}
 };
}
