const test=require("node:test"),assert=require("node:assert/strict");
const {createPump,KEY}=require("../extension/bridge-pump.js");
const credential={deviceId:"fixture-device"},cmd={version:"r20-bridge-1",requestId:"fixture-request",target:{campaignId:"fixture-game",characterId:"fixture-character"},type:"edit_sheet_fields",expiresAt:10000};
function setup({failSubmit=false,failPoll=false,enabled=true,command=cmd}={}){
 let now=0,executes=0,polls=0,submits=0,live=true,allow=enabled,fail=failSubmit;
 const db={};const chromeApi={storage:{session:{get:async k=>({[k]:db[k]}),set:async v=>Object.assign(db,v),remove:async k=>delete db[k]}}};
 const result={version:cmd.version,requestId:cmd.requestId,target:cmd.target,status:"error",error:"fixture",data:null};
 const client={poll:async(p,wait)=>{polls++;if(failPoll)throw Object.assign(Error("fixture"),{status:503});if(polls===1)return command;now+=Math.max(wait,1);return null;},submit:async(p,r)=>{submits++;assert.equal(r.requestId,cmd.requestId);if(fail)throw Object.assign(Error("fixture"),{status:503});return true;}};
 const pump=createPump({chromeApi,client,enabled:async()=>allow,credentialCurrent:async()=>live,clock:()=>now,sleep:async ms=>{now+=ms},budgetMs:8000,execute:async()=>{executes++;return result}});
 return {pump,db,executes:()=>executes,polls:()=>polls,submits:()=>submits,enable:()=>allow=true,recover:()=>fail=false,revoke:()=>live=false};
}
test("fast pump is single-flight and never re-executes on result retry",async()=>{
 const s=setup({failSubmit:true});const a=s.pump.start(credential),b=s.pump.start(credential);assert.equal(a,b);await a;
 assert.equal(s.executes(),1);assert.equal(s.submits(),1);assert.ok(s.db[KEY]);assert.equal(s.pump.status().state,"result_pending");
 s.recover();await s.pump.start(credential);assert.equal(s.executes(),1);assert.equal(s.submits(),2);assert.equal(s.db[KEY],undefined);
});
test("poll failure is distinguishable from heartbeat, no command executed",async()=>{
 const s=setup({failPoll:true});await s.pump.start(credential);assert.equal(s.executes(),0);assert.equal(s.pump.status().state,"poll_failed");assert.equal(s.pump.status().httpStatus,503);
});
test("disabled access returns an error without editing",async()=>{
 const s=setup({enabled:false});await s.pump.start(credential);assert.equal(s.executes(),0);assert.equal(s.submits(),1);
});
test("revocation and stop discard pending outbox",async()=>{
 const s=setup({failSubmit:true});await s.pump.start(credential);assert.ok(s.db[KEY]);s.revoke();await s.pump.stop();assert.equal(s.db[KEY],undefined);
});
