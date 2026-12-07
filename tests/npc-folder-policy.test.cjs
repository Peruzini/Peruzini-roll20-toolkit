const test=require("node:test"),assert=require("node:assert/strict");
const {createPolicy,KEY,FLIGHT}=require("../extension/npc-folder-policy.js");
const {createController}=require("../extension/journal-batch.js");
const campaignId="21274538",npc={campaignId,characterId:"npc-a"},pc={campaignId,characterId:"pc-a"};
const member={characterId:npc.characterId,characterName:"NPC A",folderId:"mission-a"};
function fixture(backgroundExisting=false){
 let time=1000,enabled=true,permission=true,expands=[],probes=0,preview={state:"folder_preview",campaignId,rootId:"root-a",members:[member],folders:[{folderId:"root-a",folderName:"Peruzini NPC",parentFolderId:null},{folderId:"mission-a",folderName:"Missão A",parentFolderId:"root-a"}],collapsed:[]},tab={id:1,windowId:2,url:"https://app.roll20.net/editor/",active:true},counter=0;
 let documentId="11111111-1111-1111-1111-111111111111";const local={},session={},storage=db=>({get:async k=>({[k]:db[k]}),set:async o=>Object.assign(db,o),remove:async k=>delete db[k]});
 const chromeApi={storage:{local:storage(local),session:storage(session)},permissions:{contains:async()=>permission},tabs:{query:async()=>[tab],get:async()=>tab},windows:{get:async()=>({state:"normal"})},scripting:{executeScript:async()=>[{frameId:0,result:true}]}};
 const make=()=>createPolicy({chromeApi,backgroundExisting,enabled:async()=>enabled,clock:()=>time,nonce:()=>"grant-"+(++counter),probe:async(_t,action)=>{probes++;if(action){expands.push(action.expandId);preview={...preview,collapsed:preview.collapsed.filter(x=>x!==action.expandId)};return [{frameId:0,documentId,result:{state:"folder_expanded",rootId:action.rootId,folderId:action.expandId}}]}return [{frameId:0,documentId,result:preview}]},sleep:async()=>{}});
 return {local,session,chromeApi,make,replaceDocument:()=>documentId="22222222-2222-2222-2222-222222222222",expands,probes:()=>probes,collapse:ids=>{preview={...preview,collapsed:ids}},now:()=>time,advance:n=>time+=n,move:m=>{preview={...preview,members:m,folders:[...preview.folders,...[...new Set(m.map(x=>x.folderId))].filter(id=>!preview.folders.some(y=>y.folderId===id)).map(id=>({folderId:id,folderName:id,parentFolderId:preview.rootId}))]}},replaceRoot:()=>{preview={...preview,rootId:"root-b"}},disable:()=>{enabled=false},deny:()=>{permission=false},changeTab:()=>{tab={...tab,id:3}},setInactive:()=>{tab={...tab,active:false}}};
}
test("11B one local approval survives worker restart and 30-minute boundary, resolves only current descendants",async()=>{
 const f=fixture(),p=f.make();assert.equal(await p.resolve(npc,2000),null);assert.equal((await p.approve()).state,"npc_folder_approved");assert.ok(f.local[KEY]);f.advance(31*60000);const q=f.make(),g=await q.resolve(npc,f.now()+60000);assert.equal(g.folderId,"mission-a");assert.equal(await q.verify(g,npc),true);assert.equal(await q.resolve(pc,f.now()+60000),null);assert.equal(await q.resolve({...npc,campaignId:"other"},f.now()+60000),null);f.move([{...member,folderId:"mission-b"}]);assert.equal(await q.verify(g,npc),false);assert.equal((await q.resolve(npc,f.now()+60000)).folderId,"mission-b");
});
test("11B revocation, root replacement, disabled permission and inactive context stop automatic grants",async()=>{
 for(const change of [f=>f.replaceRoot(),f=>f.disable(),f=>f.deny(),f=>f.setInactive(),f=>f.move([])]){const f=fixture(),p=f.make();await p.approve();const g=await p.resolve(npc,2000);change(f);assert.equal(await p.verify(g,npc),false);assert.equal(await p.resolve(npc,2000),null);}
 const f=fixture(),p=f.make();await p.approve();const g=await p.resolve(npc,2000);await p.revoke();assert.equal(await p.current(g),false);assert.equal(f.local[KEY],undefined);
});
test("11B current operation binds tab and deadline while future commands can use reopened editor",async()=>{
 const f=fixture(),p=f.make();await p.approve();const g=await p.resolve(npc,2000);f.changeTab();assert.equal(await p.verify(g,npc),false);assert.equal((await p.resolve(npc,2000)).context.tabId,3);f.advance(1001);assert.equal(await p.resolve(npc,2000),null);
});
test("11B durable flight survives worker restart and revoke without automatic retry",async()=>{
 const f=fixture(),p=f.make();await p.approve();const g=await p.resolve(npc,2000);assert.equal(await p.begin(g,"req",npc),true);assert.ok(f.local[FLIGHT]);const q=f.make();assert.equal((await q.flight()).requestId,"req");assert.equal(await q.begin(g,"retry",npc),false);await q.revoke();assert.ok(await q.flight());assert.equal((await q.approve()).reason,"recovery_required");assert.equal(await q.recoveryScope(await q.flight()),true);await q.clearFlight();assert.equal(await q.flight(),null);
});
test("11B integration: persistent NPC commands arm only verified target; manual PC remains explicit; failure preserves lock",async()=>{
 const f=fixture(),policy=f.make(),calls=[];let ctl,activeTarget,fail=false;
 const writer={clear:async()=>{},arm:async()=>{calls.push("arm");assert.equal(await ctl.authorize(activeTarget),true);return {state:"write_enabled"}}};
 const result={status:"ok",data:{persistenceConfirmed:false}};
 ctl=createController({chromeApi:f.chromeApi,enabled:async()=>true,writer,manualExecute:async c=>{calls.push("execute:"+c.target.characterId);return result},folderPolicy:policy,clock:f.now,navigatorFactory:(current,verify)=>({roundTrip:async(g,t,op)=>{activeTarget=t;calls.push("open");assert.equal(await current(g),true);assert.equal(await verify(g,t),true);assert.equal(await ctl.authorize(pc),false);const r=await op(async()=>{assert.equal(await verify(g,t),true)});return fail?{state:"blocked",reason:"close_unconfirmed",recoveryRequired:true}:{state:"verified",result:r}}})});
 const command={version:"r20-bridge-1",requestId:"req",type:"edit_sheet_fields",target:npc,expiresAt:2000,edits:[{section:null,rowId:null,field:"npc_senses",before:"",after:"12"}]};
 assert.equal((await ctl.approveFolder()).state,"npc_folder_approved");assert.deepEqual(await ctl.execute(command),result);assert.deepEqual(await ctl.execute({...command,requestId:"second"}),result);assert.equal(calls.filter(x=>x==="open").length,2);assert.equal(await policy.flight(),null);
 assert.deepEqual(await ctl.execute({...command,target:pc}),result);assert.equal(calls.filter(x=>x==="open").length,2);assert.equal(calls.filter(x=>x==="arm").length,2);assert.equal(await ctl.authorize(pc),true);
 await ctl.cancel();assert.equal((await ctl.folderStatus()).state,"npc_folder_approved");fail=true;assert.equal((await ctl.execute(command)).status,"error");assert.ok(await policy.flight());assert.equal((await ctl.execute(command)).error,"journal_recovery_required");assert.equal((await ctl.folderStatus()).state,"npc_folder_approved");await ctl.revokeFolder();assert.equal((await ctl.folderStatus()).state,"npc_folder_idle");assert.ok(await policy.flight());assert.equal((await ctl.recover()).state,"journal_idle");assert.equal(await policy.flight(),null);
});

test("11C tree requires persistent grant, expands only known collapsed folders, paginates with stable snapshot",async()=>{
 const f=fixture(),p=f.make(),q={offset:0,limit:2,snapshot:null};assert.equal(await p.page(q,2000),null);await p.approve();f.collapse(["root-a","mission-a"]);const a=await p.page(q,2000);assert.ok(a);assert.deepEqual(f.expands,["root-a","mission-a"]);assert.equal(a.total,3);assert.equal(a.entries.length,2);assert.equal(await p.verifyPage(a),true);const b=await p.page({offset:2,limit:2,snapshot:a.snapshot},2000);assert.equal(b.entries.length,1);assert.equal(b.snapshot,a.snapshot);f.move([]);assert.equal(await p.verifyPage(a),false);assert.equal(await p.page({offset:2,limit:2,snapshot:a.snapshot},2000),null);
});
test("11C tree receipt blocks after revocation, expired result or uncertain flight",async()=>{
 for(const change of [async(f,p)=>p.revoke(),async(f,p)=>f.advance(120001),async(f,p)=>{const g=await p.resolve(npc,2000);await p.begin(g,"req",npc)}]){
 const f=fixture(),p=f.make();await p.approve();const a=await p.page({offset:0,limit:100,snapshot:null},2000);assert.ok(a);await change(f,p);assert.equal(await p.verifyPage(a),false);}
});

test("11D creation session only authorizes a known descendant folder and holds durable flight",async()=>{
 const f=fixture(),p=f.make(),spec={kind:"npc",parentFolderId:"mission-a",name:"New"};assert.equal(await p.prepareCreation(spec,2000),null);await p.approve();assert.equal(await p.prepareCreation({...spec,parentFolderId:"outside"},2000),null);const s=await p.prepareCreation(spec,2000);assert.ok(s);assert.equal(await p.beginCreation(s,"req",{campaignId,characterId:"npc-journal-create"}),true);assert.ok(await p.flight());assert.equal(await p.prepareCreation(spec,2000),null);await p.revoke();assert.equal(await p.creationSnapshot(s),null);assert.ok(await p.flight());
});

test("11E composite commands require persistent grant, run exactly one native session and do not fall through to PC",async()=>{
 const f=fixture(),policy=f.make(),calls=[];let ctl;
 const writer={clear:async()=>{},arm:async()=>{calls.push("arm");assert.equal(await ctl.authorize(npc),true);return {state:"write_enabled"}}};
 const result={status:"ok",data:{outcome:"complete",persistenceConfirmed:false}};
 ctl=createController({chromeApi:f.chromeApi,enabled:async()=>true,writer,manualExecute:async()=>{calls.push("manual");return result},folderPolicy:policy,clock:f.now,buildNpc:async(c,guard)=>{calls.push("build");await guard();return result},navigatorFactory:(current,verify,budget)=>({roundTrip:async(g,t,op)=>{assert.equal(budget,240000);calls.push("open");assert.equal(await current(g),true);assert.equal(await verify(g,t),true);const r=await op(async()=>{assert.equal(await verify(g,t),true)},g.expiresAt);calls.push("close");return {state:"verified",result:r}}})});
 const c={version:"r20-bridge-1",requestId:"12345678-abcd-1234-abcd-123456789abc",type:"build_npc_sheet",target:npc,issuedAt:1000,expiresAt:2000,buildSpec:{fields:{npc_ac:"14"},rows:[]}};
 assert.equal((await ctl.execute(c)).error,"npc_build_scope_blocked");await ctl.approveFolder();assert.equal((await ctl.execute({...c,target:pc})).error,"npc_build_scope_blocked");assert.deepEqual(calls,[]);assert.deepEqual(await ctl.execute(c),result);assert.deepEqual(calls,["open","arm","build","close"]);assert.equal(await policy.flight(),null);
});

test("11F group lock survives worker restart, tracks progress and can be recovered without automatic replay",async()=>{
 const f=fixture(),p=f.make();assert.equal(await p.prepareGroup("group",2000),null);await p.approve();const s=await p.prepareGroup("group",2000);assert.ok(s);assert.equal(await p.beginGroup(s),true);assert.equal(await p.groupCurrent(s),true);await p.checkpointGroup(s,[{index:0,kind:"create",characterId:"new",status:"complete",error:null}]);const q=f.make();assert.equal((await q.groupFlight()).progress[0].characterId,"new");assert.equal(await q.prepareGroup("other",2000),null);await q.revoke();assert.equal(await q.groupCurrent(s),false);assert.ok(await q.groupFlight());await q.clearGroup();assert.equal(await q.groupFlight(),null);
});

test("11G3 serialized tree page with reordered keys remains valid; altered fields or ordering fail closed",async()=>{const f=fixture(),p=f.make();await p.approve();const a=await p.page({offset:0,limit:100,snapshot:null},2000);assert.ok(a);const reordered=JSON.parse(JSON.stringify(a,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v));assert.notEqual(JSON.stringify(reordered.entries),JSON.stringify(a.entries));assert.equal(await p.verifyPage(reordered),true);for(const bad of [{...reordered,entries:reordered.entries.map((e,i)=>i===0?{...e,name:"Alterado"}:e)},{...reordered,entries:[...reordered.entries].reverse()},{...reordered,entries:reordered.entries.map((e,i)=>i===0?{...e,extra:true}:e)},{...reordered,campaignId:"other"},{...reordered,expiresAt:reordered.expiresAt+1}])assert.equal(await p.verifyPage(bad),false);await p.revoke();assert.equal(await p.verifyPage(reordered),false);});

test("11G3 inventory submission never scans Journal twice, including restart and changed tree; next read validates scope",async()=>{const f=fixture(),p=f.make();await p.approve();const a=await p.page({offset:0,limit:100,snapshot:null},2000);assert.ok(a);const n=f.probes();assert.equal(await p.verifyPage(a),true);assert.equal(await f.make().verifyPage(a),true);f.replaceRoot();assert.equal(await p.verifyPage(a),true);assert.equal(f.probes(),n);assert.equal(await p.page({offset:0,limit:100,snapshot:null},2000),null);await p.revoke();assert.equal(await p.verifyPage(a),false);});

test("11G4I separates controller legacy batch, durable NPC recovery, expired command and policy denial without scanning twice",async()=>{
 const f=fixture(),policy=f.make(),ctl=createController({chromeApi:f.chromeApi,enabled:async()=>true,writer:{clear:async()=>{}},manualExecute:async()=>{},folderPolicy:policy,clock:f.now,createEntry:async()=>{throw Error("unexpected creation")}});
 const q={version:"r20-bridge-1",type:"read_npc_folder_tree",requestId:"req",target:{campaignId,characterId:"npc-folder-tree"},expiresAt:2000,treeQuery:{offset:0,limit:100,snapshot:null}};
 // Use actual command type defined by the controller.
 const c={...q,type:"create_npc_journal_entry",target:{campaignId,characterId:"npc-journal-create"}};
 assert.equal((await ctl.execute({...c,expiresAt:999})).error,"npc_create_scope_blocked:deadline_expired");
 f.session.peruziniJournalBatch10C={expiresAt:999};assert.equal((await ctl.execute(c)).error,"npc_create_scope_blocked:legacy_batch_expired");delete f.session.peruziniJournalBatch10C;
 f.local[FLIGHT]={requestId:"prior"};assert.equal((await ctl.execute(c)).error,"npc_create_scope_blocked:npc_recovery_pending");delete f.local[FLIGHT];
 const spec={parentFolderId:"mission-a"};assert.equal(await policy.prepareCreation(spec,2000),null);assert.equal(policy.scopeReason(),"grant_missing");
 await policy.approve();f.setInactive();assert.equal(await policy.prepareCreation(spec,2000),null);assert.equal(policy.scopeReason(),"editor_tab_inactive");
});

test("11G4K prepared creation can reconcile after restart, but input_possible and legacy never auto-clear",async()=>{
 const f=fixture(),p=f.make(),spec={kind:"folder",parentFolderId:"mission-a",name:"Test"},target={campaignId,characterId:"npc-journal-create"};
 await p.approve();let s=await p.prepareCreation(spec,2000);assert.equal(await p.beginCreation(s,"prepared",target),true);assert.equal((await p.flight()).phase,"prepared");
 assert.equal(await f.make().reconcilePrepared(),true);assert.equal(await p.flight(),null);
 s=await p.prepareCreation(spec,2000);await p.beginCreation(s,"input",target);assert.equal(await p.markCreationInput(s,"wrong"),false);assert.equal(await p.markCreationInput(s,"input"),true);assert.equal((await p.flight()).phase,"input_possible");assert.equal(await f.make().reconcilePrepared(),false);assert.equal(await p.clearFlight("wrong"),false);assert.ok(await p.flight());
 await p.clearFlight("input");f.local[FLIGHT]={kind:"journal_creation",requestId:"legacy",rootId:"root-a",target};assert.equal(await p.reconcilePrepared(),false);assert.ok(await p.flight());
});
test("11G4K recovery reports verified idle only after lock disappears",async()=>{
 const f=fixture(),p=f.make(),ctl=createController({chromeApi:f.chromeApi,enabled:async()=>true,writer:{clear:async()=>{}},manualExecute:async()=>{},folderPolicy:p,clock:f.now});
 await p.approve();const s=await p.prepareCreation({parentFolderId:"mission-a"},2000);await p.beginCreation(s,"old",{campaignId,characterId:"npc-journal-create"});
 assert.equal((await ctl.status()).recovery.requestId,"old");const remove=f.chromeApi.storage.local.remove;f.chromeApi.storage.local.remove=async()=>{};
 assert.equal((await ctl.recover()).reason,"recovery_clear_unconfirmed");assert.equal((await ctl.status()).state,"journal_recovery_required");
 f.chromeApi.storage.local.remove=remove;assert.deepEqual(await ctl.recover(),{state:"journal_idle",recoveryVerified:true});assert.equal((await ctl.status()).state,"journal_idle");
});

test("11G4P evidence survives worker restart only for matching uncertain creation and live grant",async()=>{
 const f=fixture(),p=f.make();await p.approve();const s=await p.prepareCreation({parentFolderId:"mission-a"},2000);
 await p.beginCreation(s,"op",{campaignId,characterId:"npc-journal-create"});
 assert.equal(await p.recordCreationEvidence(s,"op","failure",{state:"no"}),false);
 await p.markCreationInput(s,"op");assert.equal(await p.recordCreationEvidence(s,"other","failure",{state:"no"}),false);
 assert.equal(await p.recordCreationEvidence(s,"op","after_choose",{state:"captured"}),true);
 assert.equal(await p.recordCreationEvidence(s,"op","failure",{state:"captured",reason:"folder_dialog_unverified"}),true);
 const r=await f.make().readCreationEvidence();assert.equal(r.requestId,"op");assert.deepEqual(Object.keys(r.evidence),["after_choose","failure"]);
 await p.revoke();assert.equal(await p.readCreationEvidence(),null);assert.ok(await p.flight());
});

test("11G4Z durable intent binds fresh ID, survives flight clear and resumes only same request",async()=>{
 const f=fixture(),p=f.make();await p.approve();const q={kind:"npc",parentFolderId:"mission-a",name:"Final"},a=await p.prepareCreation(q,2000);
 assert.equal(await p.beginCreation(a,"req",{campaignId,characterId:"npc-journal-create"}),true);assert.equal(await p.markCreationInput(a,"req"),true);assert.equal(await p.beginPartial(a,"req",q),true);
 assert.equal(await p.checkpointPartial(a,"req",q,{id:"npc-a",name:"NPC A"}),false);
 f.move([member,{characterId:"new",characterName:"Placeholder",folderId:"mission-a"}]);
 assert.equal(await p.checkpointPartial(a,"req",q,{id:"new",name:"Placeholder"}),true);await p.clearFlight("req");
 const next=f.make(),r=await next.partial(),b=await next.prepareCreation(q,2000);assert.deepEqual(await next.resumePartial(b,q,r),{id:"new",name:"Placeholder"});
 assert.equal(await next.resumePartial(b,{...q,name:"Other"},r),null);assert.equal(await next.finishPartial(b,q,"new"),false);
 f.move([member,{characterId:"new",characterName:"Final",folderId:"mission-a"}]);assert.equal(await next.finishPartial(b,q,"new"),true);assert.equal(await next.partial(),null);
});
test("11G4Z local legacy authorization checks exact scoped ID and prior name",async()=>{const f=fixture(),p=f.make();await p.approve();const q={parentFolderId:"mission-a",entryId:"npc-a",observedName:"NPC A",name:"Final"};for(const bad of [{...q,entryId:"pc-a"},{...q,observedName:"Wrong"},{...q,parentFolderId:"root-a"}])assert.equal((await p.approvePartial(bad)).state,"npc_partial_blocked");assert.equal((await p.approvePartial(q)).state,"npc_partial_approved");assert.equal((await p.partial()).entryId,"npc-a");assert.equal((await p.approvePartial({...q,name:"Other"})).state,"npc_partial_blocked");});

test("11G4Z uncreated intent can be discarded locally only with unchanged direct membership",async()=>{const f=fixture(),p=f.make();await p.approve();const q={kind:"npc",parentFolderId:"mission-a",name:"Final"},a=await p.prepareCreation(q,2000);await p.beginCreation(a,"req",{campaignId,characterId:"npc-journal-create"});await p.markCreationInput(a,"req");await p.beginPartial(a,"req",q);assert.equal((await p.discardUncreatedPartial()).state,"npc_partial_blocked");await p.clearFlight("req");f.move([member,{characterId:"new",characterName:"Placeholder",folderId:"mission-a"}]);assert.equal((await p.discardUncreatedPartial()).reason,"journal_changed");f.move([member]);assert.equal((await p.discardUncreatedPartial()).state,"npc_partial_discarded");assert.equal(await p.partial(),null);});

test("11G5A1 storage key reordering preserves legacy and fresh NPC checkpoints across restart",async()=>{
 const {PARTIAL}=require("../extension/npc-folder-policy.js"),f=fixture(),p=f.make();
 const get=f.chromeApi.storage.local.get;
 f.chromeApi.storage.local.get=async k=>{const r=await get(k);return k===PARTIAL&&r[k]?{[k]:Object.fromEntries(Object.entries(r[k]).reverse())}:r};
 await p.approve();const q={parentFolderId:"mission-a",entryId:"npc-a",observedName:"NPC A",name:"Final"};
 assert.equal((await p.approvePartial(q)).state,"npc_partial_approved");
 const next=f.make(),r=await next.partial();assert.equal((await next.partialStatus()).state,"npc_partial_ready");
 assert.equal(await next.partialCurrent(Object.fromEntries(Object.entries(r).reverse())),true);
 assert.equal(await next.partialCurrent({...r,entryId:"wrong"}),false);
 assert.equal(await next.partialCurrent({...r,extra:1}),false);
 const a=await next.prepareCreation({kind:"npc",parentFolderId:q.parentFolderId,name:q.name},2000);
 assert.deepEqual(await next.resumePartial(a,{kind:"npc",parentFolderId:q.parentFolderId,name:q.name},r),{id:"npc-a",name:"NPC A"});
 await next.revoke();assert.equal(await next.partialStatus(),null);
});
test("11G5A1 storage corruption is not accepted as a successful checkpoint",async()=>{
 const {PARTIAL}=require("../extension/npc-folder-policy.js"),f=fixture(),p=f.make();await p.approve();
 const set=f.chromeApi.storage.local.set;
 f.chromeApi.storage.local.set=async o=>set(o[PARTIAL]?{...o,[PARTIAL]:{...o[PARTIAL],entryId:"altered"}}:o);
 const q={parentFolderId:"mission-a",entryId:"npc-a",observedName:"NPC A",name:"Final"};
 assert.equal((await p.approvePartial(q)).reason,"checkpoint_failed");assert.equal((await p.partialStatus()).state,"npc_partial_identity_unverified");
});

test("11G7C persistent existing NPC resolves in inactive tab but binds document",async()=>{const f=fixture(true),p=f.make();await p.approve();f.setInactive();const g=await p.resolve(npc,2000);assert.equal(g.context.background,true);assert.equal(await p.verify(g,npc),true);f.replaceDocument();assert.equal(await p.verify(g,npc),false);});

test("11G7E candidate background predicate does not expand access to other NPCs",async()=>{const f=fixture(t=>t?.characterId===npc.characterId),p=f.make();await p.approve();const other={campaignId,characterId:"npc-b"};f.move([member,{...member,characterId:other.characterId,characterName:"NPC B"}]);f.setInactive();assert.equal((await p.resolve(npc,2000)).context.background,true);assert.equal(await p.resolve(other,2000),null);});
