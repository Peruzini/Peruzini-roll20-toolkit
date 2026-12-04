// Single command slot, bound atomically to the active device in pairing_state.
// Read and typed edit commands. Result retained until collected or expired.
import { validEdits, validRowAction } from './edit-contract.mjs';
const VERSION="r20-bridge-1",TTL=60000,RESULT_TTL=60000,MAX_BYTES=128*1024;
const id=x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const object=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const targetOk=t=>exact(t,["campaignId","characterId"])&&id(t.campaignId)&&id(t.characterId);
const same=(a,b)=>targetOk(a)&&targetOk(b)&&a.campaignId===b.campaignId&&a.characterId===b.characterId;
const fail=code=>Object.assign(Error(code),{code});
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(x))),b=>b.toString(16).padStart(2,"0")).join("");
export function pruneCommand(s,now){
 const c=s.command;
 if(c&&(c.deviceId!==s.device?.id||s.device.expiresAt<=now||(c.phase==="completed"?c.retainUntil:c.command.expiresAt)<=now)){const {command,...rest}=s;return rest;}
 return s;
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
    if(s.command)throw fail("command_busy");
    const command={version:VERSION,requestId,type:rowAction!==null?"manage_sheet_row":edits===null?"read_open_sheet":"edit_sheet_fields",target,...(edits===null?{}:{edits}),...(rowAction===null?{}:{rowAction}),issuedAt:now,expiresAt:now+(edits===null&&rowAction===null?TTL:120000)};
    return {state:{...s,command:{phase:"queued",deviceId:d.id,command}},result:{status:"queued",requestId,expiresAt:command.expiresAt}};
   });
  },
  async poll(owner,deviceId,token){
   const a=await authenticate(deviceId,token);
   return tx(owner,(s,now)=>{guard(s,now,a);const c=s.command;
    if(!c||c.phase!=="queued")return {state:s,result:{command:null}};
    return {state:{...s,command:{...c,phase:"claimed"}},result:{command:c.command}};
   });
  },
  async submit(owner,deviceId,token,result){
   const a=await authenticate(deviceId,token);
   return tx(owner,(s,now)=>{guard(s,now,a);const c=s.command;
    if(!c||c.phase!=="claimed")throw fail("command_unavailable");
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
    return {state:{...s,command:{...c,phase:"completed",result,retainUntil:now+RESULT_TTL}},result:{accepted:true}};
   });
  },
  collect(owner,requestId,expectedType="read_open_sheet"){
   if(!uuid(requestId))throw fail("invalid_request_id");
   return tx(owner,(s)=>{const c=s.command;
    if(!c||c.command.requestId!==requestId||(expectedType==="write"?!["edit_sheet_fields","manage_sheet_row"].includes(c.command.type):c.command.type!==expectedType))return {state:s,result:{status:"not_available",requestId}};
    if(c.phase!=="completed")return {state:s,result:{status:c.phase,requestId,expiresAt:c.command.expiresAt}};
    const {command,...rest}=s;return {state:rest,result:{status:"completed",requestId,result:c.result}};
   });
  }
 };
}
