(function(root){
"use strict";
const KEY="peruziniBridgeResultOutbox06",RETENTION=30*60000;
function createPump({chromeApi,client,execute,enabled,credentialCurrent,validateInventoryResult=async()=>false,clock=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),budgetMs=24000}){
 const store=chromeApi.storage.session;
 let running=null,generation=0,last={state:"idle",at:null,httpStatus:null};
 const status=(state,httpStatus=null)=>{last={state,at:clock(),httpStatus:Number.isInteger(httpStatus)?httpStatus:null};};
 const live=async(p,g)=>g===generation&&await credentialCurrent(p);
 const errorResult=(c,error)=>({version:"r20-bridge-1",requestId:c.requestId,target:c.target,status:"error",data:null,error});
 async function run(p,g){
  const deadline=clock()+budgetMs;
  const current=()=>live(p,g);
  const flush=async()=>{
   let box=(await store.get(KEY))[KEY];
   if(!box)return true;
   if(box.deviceId!==p.deviceId||box.until<=clock()){await store.remove(KEY);return true;}
   if(!await current())return false;
   if(box.type==="read_open_sheet"&&box.result.status==="ok"&&!await enabled()){
    box={...box,result:errorResult(box.result,"read_disabled_before_submission")};
    await store.set({[KEY]:box});
   }
   if(["read_authorized_journal","read_npc_folder_tree"].includes(box.type)&&box.result.status==="ok"&&!await validateInventoryResult(box.result)){
    box={...box,result:errorResult(box.result,"journal_inventory_revoked_before_submission")};await store.set({[KEY]:box});
   }
   try{
    await client.submit(p,box.result);
    await store.remove(KEY);status("result_submitted");return true;
   }catch(e){
    // An identical POST is safe to retry. Never replay the original command.
    if(e?.status===409){await store.remove(KEY);status("result_unavailable",409);return false;}
    if(e?.status===400&&!box.sanitized){
     const replacement={...box,sanitized:true,result:errorResult(box.result,"result_rejected_execution_uncertain")};
     await store.set({[KEY]:replacement});status("result_rejected",400);return false;
    }
    if(e?.status===400&&box.sanitized){await store.remove(KEY);status("result_rejected",400);return false;}
    status("result_pending",e?.status);return false;
   }
  };
  if(!await flush())return;
  do{
   if(!await current())return;
   const allowed=await enabled();
   const waitMs=allowed?Math.min(7000,Math.max(0,deadline-clock())):0;
   let command;
   try{status("polling");command=await client.poll(p,waitMs);status("poll_ok");}
   catch(e){status("poll_failed",e?.status);return;}
   if(!await current())return;
   if(command){
    status("claimed");
    let result;
    try{
     if(!await enabled())result=errorResult(command,"remote_access_disabled");
     else if(command.expiresAt<=clock())result=errorResult(command,"expired_before_execution");
     else result=await execute(command);
    }catch{
     result=errorResult(command,"consumer_exception_execution_uncertain");
    }
    if(!await current())return;
    if(command.type==="read_open_sheet"&&result?.status==="ok"&&!await enabled())result=errorResult(command,"read_disabled_before_submission");
    // Persist the response before its first POST. A transport retry never calls execute again.
    await store.set({[KEY]:{deviceId:p.deviceId,type:command.type,result,until:clock()+RETENTION,sanitized:false}});
    if(!await flush())return;
   }else{
    if(!allowed||clock()>=deadline)return;
    // Prevent a tight loop if an intermediary returns immediately.
    await sleep(Math.min(500,Math.max(0,deadline-clock())));
   }
  }while(clock()<deadline);
 }
 return {
  start(p){
   if(running)return running;
   const g=generation;
   const task=run(p,g).catch(()=>status("consumer_failed")).finally(()=>{if(running===task)running=null;});
   running=task;return task;
  },
  async stop(){generation++;await store.remove(KEY);status("idle");},
  status(){return {...last};}
 };
}
const api={createPump,KEY};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniBridgePump=api;
})(globalThis);
