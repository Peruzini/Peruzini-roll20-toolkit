// Durable FIFO per authenticated device. Exactly one in-flight mutation; no re-delivery of claimed commands.
// Results are repeat-readable for a bounded retention period; expiry is an explicit terminal outcome.
import { validEdits, validRowAction } from './edit-contract.mjs';
const VERSION="r20-bridge-1",TTL=60000,RESULT_TTL=30*60000,MAX_BYTES=128*1024,MAX_RECORDS=128,MAX_PENDING=4,MAX_STATE_BYTES=1500000,RESULT_RESERVE=MAX_BYTES+8192;
const id=x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const object=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const targetOk=t=>exact(t,["campaignId","characterId"])&&id(t.campaignId)&&id(t.characterId);
const same=(a,b)=>targetOk(a)&&targetOk(b)&&a.campaignId===b.campaignId&&a.characterId===b.characterId;
const fail=code=>Object.assign(Error(code),{code});
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(x))),b=>b.toString(16).padStart(2,"0")).join("");
const writeType=t=>["edit_sheet_fields","manage_sheet_row","fill_backpack_weight"].includes(t);
const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).byteLength;
const terminal=c=>["completed","expired_unclaimed","expired_claimed"].includes(c.phase);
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
  retained:list.filter(terminal).length,capacity:MAX_RECORDS,storageBytes:bytes(s),storageLimitBytes:MAX_STATE_BYTES,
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
  enqueue(owner,target,edits=null,rowAction=null){
   if(!targetOk(target))throw fail("invalid_target");
   if(edits!==null&&!validEdits(edits)||rowAction!==null&&(!validRowAction(rowAction)||edits!==null))throw fail("invalid_edits");
   const requestId=makeId();if(!uuid(requestId))throw fail("invalid_request_id");
   return tx(owner,(s,now)=>{
    const d=s.device;if(!d||d.expiresAt<=now||!Number.isSafeInteger(d.lastSeen)||d.lastSeen>now||now-d.lastSeen>90000)throw fail("device_offline");
    const list=records(s);if(list.length>=MAX_RECORDS)throw fail("queue_capacity");
    if(list.filter(c=>!terminal(c)).length>=MAX_PENDING)throw fail("command_busy");
    if(list.some(c=>c.command.requestId===requestId))throw fail("invalid_request_id");
    const command={version:VERSION,requestId,type:rowAction!==null?"manage_sheet_row":edits===null?"read_open_sheet":"edit_sheet_fields",target,...(edits===null?{}:{edits}),...(rowAction===null?{}:{rowAction}),issuedAt:now,expiresAt:now+(edits===null&&rowAction===null?TTL:120000)};
    const next=withRecords(s,[...list,{phase:"queued",deviceId:d.id,command}]);
    const reserved=records(next).filter(c=>!terminal(c)||c.phase==="expired_claimed").length*RESULT_RESERVE;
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
   return tx(owner,(s,now)=>{guard(s,now,a);const c=records(s).find(c=>c.command.requestId===result?.requestId);
    if(c?.phase==="completed"){if(JSON.stringify(c.result)===JSON.stringify(result))return {state:s,result:{accepted:true,duplicate:true}};throw fail("invalid_result");}
    if(!c||!["claimed","expired_claimed"].includes(c.phase))throw fail("command_unavailable");
    const cmd=c.command;
    if(!exact(result,["version","requestId","status","target","data","error"])||result.version!==VERSION||result.requestId!==cmd.requestId||!same(result.target,cmd.target)||!["ok","unavailable","identity_mismatch","ambiguous","error"].includes(result.status))throw fail("invalid_result");
    if(result.status==="ok"){
     const d=result.data;
     if(cmd.type==="manage_sheet_row"){
      const a=cmd.rowAction;
      if(result.error!==null||!exact(d,["stage","persistenceConfirmed","action","section","rowId","beforeCount","afterCount"])||d.stage!=="native_row_change_observed"||d.persistenceConfirmed!==false||d.action!==a.action||d.section!==a.section||!id(d.rowId)||!Number.isSafeInteger(d.beforeCount)||!Number.isSafeInteger(d.afterCount)||d.beforeCount<0||d.afterCount<0||(a.action==="create"?d.afterCount!==d.beforeCount+1:d.rowId!==a.rowId||d.afterCount!==d.beforeCount-1))throw fail("invalid_result");
     }else if(cmd.type==="edit_sheet_fields"){
      if(result.error!==null||!exact(d,["stage","persistenceConfirmed","results"])||d.stage!=="native_input_observed"||d.persistenceConfirmed!==false||!Array.isArray(d.results)||d.results.length!==cmd.edits.length||d.results.some((v,i)=>!exact(v,["section","rowId","field","before","after","status"])||v.status!=="native_input_observed"||Object.keys(cmd.edits[i]).some(k=>JSON.stringify(v[k])!==JSON.stringify(cmd.edits[i][k]))))throw fail("invalid_result");
     }else if(result.error!==null||!object(d)||d.schemaVersion!=="0.3.0"||d.identity?.campaignId!==cmd.target.campaignId||d.identity?.characterId!==cmd.target.characterId||d.coverage?.status!=="partial"||!object(d.sections)||!object(d.repeated)||new TextEncoder().encode(JSON.stringify(d)).byteLength>MAX_BYTES)throw fail("invalid_result");
    }else if(result.data!==null||typeof result.error!=="string"||!result.error.length||result.error.length>200)throw fail("invalid_result");
    if(new TextEncoder().encode(JSON.stringify(result)).byteLength>MAX_BYTES+4096)throw fail("invalid_result");
    return {state:put({...s,device:{...s.device,lastResult:now}},{...c,phase:"completed",result,finishedAt:now,retainUntil:now+RESULT_TTL}),result:{accepted:true}};
   });
  },
  collect(owner,requestId,expectedType="read_open_sheet"){
   if(!uuid(requestId))throw fail("invalid_request_id");
   return tx(owner,(s)=>{const c=records(s).find(c=>c.command.requestId===requestId);
    if(!c||(expectedType==="write"?!writeType(c.command.type):c.command.type!==expectedType))return {state:s,result:{status:"not_available",requestId}};
    if(c.phase==="completed")return {state:s,result:{status:"completed",requestId,result:c.result,retainUntil:c.retainUntil}};
    if(terminal(c))return {state:s,result:{status:c.phase,requestId,expiresAt:c.command.expiresAt,retainUntil:c.retainUntil,mutationPossible:c.phase==="expired_claimed"&&writeType(c.command.type)}};
    return {state:s,result:{status:c.phase,requestId,expiresAt:c.command.expiresAt}};
   });
  },
  status(owner){return tx(owner,(s,now)=>({state:s,result:diagnostic(s,now)}));}
 };
}
