const test=require("node:test"),assert=require("node:assert/strict");
const {createController,allowed,KEY,INFLIGHT,DIAG}=require("../extension/journal-batch.js");
const {CAMPAIGN,FOLDER}=require("../extension/journal-scope.js");
const now=1000,m={characterId:"npc-a",characterName:"Polvo gigante"},p={state:"journal_preview",campaignId:CAMPAIGN,folderName:FOLDER,missionFolderName:"A Maldição de Porto Alvor",parentFolderId:"parent-peruzini",folderId:"folder",members:[m]},target={campaignId:CAMPAIGN,characterId:m.characterId},cmd={version:"r20-bridge-1",requestId:"req",type:"edit_sheet_fields",target,expiresAt:now+60000,edits:[{section:null,rowId:null,field:"npc_senses",before:"",after:"11"}]};
function fixture(opts={}){
 const db={},calls=[],tab={id:1,windowId:2,url:"https://app.roll20.net/editor/",active:true};let ctl,member=p;
 const writer={clear:async()=>{calls.push("clear")},arm:async()=>{calls.push("arm");assert.equal(await ctl.authorize(target),true);return {state:"write_enabled"}}};
 const chromeApi={storage:{session:{get:async k=>({[k]:db[k]}),set:async o=>Object.assign(db,o),remove:async k=>delete db[k]}},permissions:{contains:async()=>true},tabs:{query:async()=>[tab],get:async()=>tab},scripting:{executeScript:async()=>[{frameId:0,result:true}]}};
 const result=opts.partial?{status:"ok",data:{outcome:"partial",rows:[{index:1,status:"uncertain",error:opts.partial}]},error:null}:opts.writerError?{status:"error",data:null,error:opts.writerError}:{status:"ok",data:{persistenceConfirmed:false}};
 ctl=createController({chromeApi,enabled:async()=>true,writer,manualExecute:async c=>{calls.push("execute:"+c.target.characterId);return result},navigatorFactory:current=>({roundTrip:async(g,t,op)=>{calls.push("open");assert.ok(await current(g));if(opts.cancel){await ctl.cancel();return {state:"blocked",reason:"grant_revoked",recoveryRequired:true}}const r=await op(async()=>{assert.ok(await current(g))});calls.push("close");if(g.adoptOpen)calls.push("reopen","close");return opts.writerError||opts.partial?{state:"blocked",reason:"operation_incomplete",recoveryRequired:true,diagnostic:{cycle:"first",phase:"operation",step:"invoke_command",reason:"operation_incomplete",trace:[]},result:r}:opts.fail?{state:"blocked",reason:"close_unconfirmed",recoveryRequired:true,diagnostic:{cycle:"first",phase:"close",step:"dom_close",reason:"close_unconfirmed",trace:[]}}:{state:"verified",result:r}}}),inventory:async()=>member,clock:()=>now,nonce:()=>"grant"});
 return {ctl,calls,db,result,move:()=>{member={...p,members:[]}}};
}
test("10C one local selection, automatic arm, legacy result and single close",async()=>{
 const f=fixture();assert.equal((await f.ctl.approve([m])).state,"journal_approved");assert.equal(await f.ctl.authorize(target),false);assert.deepEqual(await f.ctl.execute(cmd),f.result);assert.equal(f.db[INFLIGHT],undefined);assert.ok(f.db[KEY]);assert.equal(f.calls.filter(x=>x==="arm").length,1);assert.ok(f.calls.includes("close"));assert.ok(!f.calls.includes("reopen"));assert.equal(await f.ctl.authorize(target),false);
 assert.equal((await f.ctl.execute({...cmd,target:{...target,characterId:"other"}})).error,"journal_scope_or_command_blocked");assert.equal(f.calls.filter(x=>x==="open").length,1);
});
test("10C no grant uses original path; no automatic remove, PC fields or identity mutation",async()=>{
 const f=fixture();assert.deepEqual(await f.ctl.execute(cmd),f.result);assert.ok(!f.calls.includes("open"));
 for(const c of [{...cmd,type:"manage_sheet_row",rowAction:{action:"remove"}},{...cmd,edits:[{section:null,rowId:null,field:"npc_name"}]},{...cmd,type:"create_sheet_rows",rows:[{section:"attack",fields:{name:"bad"}}]}])assert.equal(allowed(c),false);
});
test("10C uncertain execution stops batch durably; no fallthrough or retry",async()=>{
 for(const opts of [{fail:true},{cancel:true}]){
  const f=fixture(opts);await f.ctl.approve([m]);const r=await f.ctl.execute(cmd);assert.equal(r.status,"error");assert.ok(f.db[INFLIGHT]);assert.equal(f.db[KEY],undefined);assert.equal((await f.ctl.execute(cmd)).error,"journal_recovery_required");assert.equal((await f.ctl.manualArm()).state,"write_blocked");
 }
});
test("10C changed folder membership, stale selection and unfinished flight fail closed",async()=>{
 const f=fixture();assert.equal((await f.ctl.approve([{...m,characterName:"Other"}])).state,"journal_blocked");await f.ctl.approve([m]);f.move();assert.equal((await f.ctl.execute(cmd)).error,"journal_scope_or_command_blocked");assert.ok(!f.calls.includes("open"));
 const x=fixture();x.db[INFLIGHT]={requestId:"prior"};assert.equal((await x.ctl.approve([m])).reason,"recovery_required");assert.equal((await x.ctl.execute(cmd)).error,"journal_recovery_required");
});

test("10D10 diagnostic survives failure locally and is encoded within existing MCP error limit",async()=>{const f=fixture({fail:true});await f.ctl.approve([m]);const r=await f.ctl.execute(cmd);assert.equal(r.error,"journal_execution_uncertain:first:close:dom_close:close_unconfirmed");assert.equal(r.data,null);assert.ok(r.error.length<=200);assert.deepEqual((await f.ctl.status()).diagnostic,f.db[DIAG]);assert.equal(f.db[DIAG].reason,"close_unconfirmed");});

test("10E1 returns only explicitly authorized IDs without navigation, blocks moved and cancelled grants",async()=>{const f=fixture(),query={version:"r20-bridge-1",type:"read_authorized_journal",requestId:"journal",target:{campaignId:CAMPAIGN,characterId:"journal-authorized"},expiresAt:now+60000};assert.equal((await f.ctl.execute(query)).status,"error");await f.ctl.approve([m]);const r=await f.ctl.execute(query);assert.equal(r.status,"ok");assert.deepEqual(r.data.members,[m]);assert.equal(await f.ctl.verifyInventoryResult(r),true);assert.ok(!f.calls.includes("open"));assert.ok(!f.calls.includes("arm"));f.move();assert.equal((await f.ctl.execute(query)).status,"error");assert.equal(await f.ctl.verifyInventoryResult(r),false);await f.ctl.cancel();assert.equal((await f.ctl.execute(query)).status,"error");});

test("10F7 preserves native writer failure instead of generic operation_incomplete, retains recovery lock",async()=>{const f=fixture({writerError:"preflight[0]:npc_open_edit_panel"});await f.ctl.approve([m]);const r=await f.ctl.execute(cmd);assert.equal(r.error,"journal_execution_uncertain:first:operation:invoke_command:operation_incomplete:preflight[0]:npc_open_edit_panel");assert.equal(r.data,null);assert.ok(f.db[INFLIGHT]);assert.equal(f.db[KEY],undefined);assert.equal((await f.ctl.status()).diagnostic.operationFailure.reason,"preflight[0]:npc_open_edit_panel");assert.equal((await f.ctl.execute(cmd)).error,"journal_recovery_required");});
test("10F7 does not disclose arbitrary writer exception text",async()=>{const f=fixture({writerError:"Private sheet value: confidential text"});await f.ctl.approve([m]);const r=await f.ctl.execute(cmd);assert.match(r.error,/writer_error_unclassified$/);assert.ok(!JSON.stringify(f.db[DIAG]).includes("confidential"));});


test("10G4F4 adoption is single-use, rejects writes and inventory, permits only selected read",async()=>{
 const f=fixture();assert.equal((await f.ctl.approve([m],true)).state,"journal_adopt_approved");assert.equal(f.db[KEY].adoptOpen,true);assert.equal(f.db[KEY].expiresAt,now+5*60000);
 assert.equal((await f.ctl.execute(cmd)).error,"journal_scope_or_command_blocked");
 assert.equal((await f.ctl.execute({...cmd,type:"read_authorized_journal",target:{campaignId:CAMPAIGN,characterId:"journal-authorized"}})).error,"journal_inventory_not_authorized");
 assert.equal((await f.ctl.execute({...cmd,type:"read_open_sheet",target:{...target,characterId:"foreign"}})).error,"journal_scope_or_command_blocked");
 assert.equal((await f.ctl.execute({...cmd,type:"read_open_sheet"})).status,"ok");assert.equal(f.db[KEY],undefined);assert.equal(f.db[INFLIGHT],undefined);assert.ok(!f.calls.includes("arm"));assert.ok(f.calls.includes("reopen"));
});

test("10G5A partial batch preserves sanitized row diagnostic",async()=>{const reason="fill:fill_failed:write_uncertain_read_before_retry:commit_input:native_value_not_confirmed";const f=fixture({partial:reason});await f.ctl.approve([m]);const r=await f.ctl.execute({...cmd,type:"create_sheet_rows",rows:[{section:"npcaction",fields:{name:"Faca"}}]});assert.equal(r.status,"error");assert.ok(r.error.endsWith(reason));const d=(await f.ctl.status()).diagnostic.operationFailure;assert.equal(d.rowIndex,1);assert.equal(d.reason,reason);assert.ok(f.db[INFLIGHT]);});
test("10G5A unsafe partial diagnostic redacted",async()=>{const f=fixture({partial:"fill:private value 123"});await f.ctl.approve([m]);const r=await f.ctl.execute({...cmd,type:"create_sheet_rows",rows:[{section:"npcaction",fields:{name:"Faca"}}]});assert.match(r.error,/writer_error_unclassified$/);assert.ok(!JSON.stringify(f.db[DIAG]).includes("private value"));});
