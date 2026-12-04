// Single command slot, bound atomically to the active device in pairing_state.
// No write commands. Result retained only until consumed or expiration cleanup.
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
  enqueue(owner,target,writeRowId=null){
   if(!targetOk(target)||writeRowId!==null&&!id(writeRowId))throw fail("invalid_target");
   const requestId=makeId();if(!uuid(requestId))throw fail("invalid_request_id");
   return tx(owner,(s,now)=>{
    const d=s.device;if(!d||d.expiresAt<=now||!Number.isSafeInteger(d.lastSeen)||d.lastSeen>now||now-d.lastSeen>90000)throw fail("device_offline");
    if(s.command)throw fail("command_busy");
    const command={version:VERSION,requestId,type:writeRowId===null?"read_open_sheet":"fill_backpack_weight",target,...(writeRowId===null?{}:{rowId:writeRowId}),issuedAt:now,expiresAt:now+TTL};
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
     if(cmd.type==="fill_backpack_weight"){
      if(result.error!==null||!exact(d,["rowId","itemName","before","after","unit","stage","persistenceConfirmed"])||d.rowId!==cmd.rowId||d.itemName!=="Mochila"||d.before!==""||d.after!=="5"||d.unit!=="lb"||d.stage!=="dom_updated"||d.persistenceConfirmed!==false)throw fail("invalid_result");
     }else if(result.error!==null||!object(d)||d.schemaVersion!=="0.3.0"||d.identity?.campaignId!==cmd.target.campaignId||d.identity?.characterId!==cmd.target.characterId||d.coverage?.status!=="partial"||!object(d.sections)||!object(d.repeated)||new TextEncoder().encode(JSON.stringify(d)).byteLength>MAX_BYTES)throw fail("invalid_result");
    }else if(result.data!==null||typeof result.error!=="string"||!result.error.length||result.error.length>200)throw fail("invalid_result");
    return {state:{...s,command:{...c,phase:"completed",result,retainUntil:now+RESULT_TTL}},result:{accepted:true}};
   });
  },
  collect(owner,requestId,expectedType="read_open_sheet"){
   if(!uuid(requestId))throw fail("invalid_request_id");
   return tx(owner,(s)=>{const c=s.command;
    if(!c||c.command.requestId!==requestId||c.command.type!==expectedType)return {state:s,result:{status:"not_available",requestId}};
    if(c.phase!=="completed")return {state:s,result:{status:c.phase,requestId,expiresAt:c.command.expiresAt}};
    const {command,...rest}=s;return {state:rest,result:{status:"completed",requestId,result:c.result}};
   });
  }
 };
}
