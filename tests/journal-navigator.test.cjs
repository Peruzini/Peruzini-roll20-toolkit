const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {createNavigator,controlJournal,controlHpFrame,comparable}=require("../extension/journal-navigator.js");
const {approve,CAMPAIGN,FOLDER}=require("../extension/journal-scope.js");
const target={campaignId:CAMPAIGN,characterId:"npc-a"},member={characterId:"npc-a",characterName:"Polvo gigante"},context={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},p={state:"journal_preview",campaignId:CAMPAIGN,folderName:FOLDER,missionFolderName:"A Maldição de Porto Alvor",parentFolderId:"parent-peruzini",folderId:"folder-a",members:[member]},now=1000,grant=approve(p,[target.characterId],context,now,"grant-a");
const keys={npctrait:"npcTraits",npcaction:"npcActions",npcbonusaction:"npcBonusActions",npcreaction:"npcReactions","npcaction-l":"npcLegendaryActions","npcaction-m":"npcMythicActions"};
const snap={identity:{...target,characterName:member.characterName},sections:{npcCombat:{npc_ac:"12"}},repeated:Object.fromEntries(Object.values(keys).map(k=>[k,{status:"not-observed",rows:[]}])),coverage:{sheetMode:"npc",npcNativeRows:Object.keys(keys).map(section=>({section,count:0,rows:[],truncated:false}))}};
function fixture(opts={}){
 let open=!!opts.adopt,claimed=false,sheetActive=!!opts.adopt,reads=0,calls=[],checks=0,token=0;const input=[];let attached=false,postReads=0;
 const documentId="11111111-1111-1111-1111-111111111111",innerDoc="22222222-2222-2222-2222-222222222222",sheetDoc="33333333-3333-3333-3333-333333333333",tab={id:1,windowId:2,url:context.url,active:!opts.background};
 const chromeApi={permissions:{contains:async()=>true},debugger:{attach:async t=>{assert.equal(t.tabId,1);attached=true},detach:async()=>{attached=false},sendCommand:async(t,m,p)=>{assert.equal(t.tabId,1);assert.ok(attached);input.push([m,p]);}},tabs:{get:async()=>tab},windows:{get:async()=>({state:opts.minimized?"minimized":"normal"})},scripting:{executeScript:async({func,args,target:frame})=>{
  const [raw,mode]=args,a=JSON.parse(raw);calls.push(mode);
  if(func===controlHpFrame){
   assert.equal(a.index,2);assert.deepEqual(a.hp,{before:"",after:"39",max:"39"});
   if(mode==="hp_probe"){assert.deepEqual(frame,{tabId:1,allFrames:true});return [{frameId:4,documentId:innerDoc,result:{state:"hp_inner_candidate",path:[2],sheetActive:true}},{frameId:7,documentId:sheetDoc,result:{state:"hp_descendant",path:opts.wrongSheetPath?[3,0]:[2,0]}},...(opts.ambiguousInner?[{frameId:8,documentId:"44444444-4444-4444-4444-444444444444",result:{state:"hp_inner_candidate",path:[2],sheetActive:true}}]:[])];}
   assert.deepEqual(frame,{tabId:1,documentIds:[innerDoc]});
   const states={hp_post_input:"hp_post_stable",hp_commit_ready:"hp_commit_ready",hp_open:"hp_opened",hp_reset:"hp_reset",hp_seal:"hp_sealed",hp_prepare:"hp_point",hp_point:"hp_point",hp_guard:"hp_guard",hp_focus:"hp_focused",hp_after:"hp_after",hp_committed:"hp_committed",hp_return:"hp_returned"};
   if(mode==="hp_open")sheetActive=false;if(mode==="hp_return")sheetActive=true;
   if(mode==="hp_post_input"&&!opts.hpFailure){postReads++;const state=opts.postTimeout?"waiting":opts.postUnexpected?"blocked":opts.replacedAfterInput?(postReads===1?"waiting":"hp_post_stable"):(postReads===1?"hp_needs_commit":postReads===2?"waiting":"hp_post_stable");return [{frameId:4,documentId:innerDoc,result:{state,reason:state==="blocked"?"hp_value_mismatch":undefined,replaced:!!opts.replacedAfterInput}}];}
   if(mode==="hp_guard"&&opts.replacedDuringTab&&input.some(([m,p])=>m==="Input.dispatchKeyEvent"&&p.key==="Tab"&&p.type==="rawKeyDown"))return [{frameId:4,documentId:innerDoc,result:{state:"blocked",reason:"hp_control_replaced"}}];
   if(mode==="hp_prepare"&&opts.hpUnstable)return [{frameId:4,documentId:innerDoc,result:{state:"waiting"}}];
   return [{frameId:4,documentId:mode===opts.replacedInner?"changed":innerDoc,result:mode===opts.hpFailure?{state:"blocked",reason:"hp_control_replaced"}:{state:states[mode],x:50,y:55,width:500,height:400}}];
  }
  assert.equal(func,controlJournal);assert.deepEqual(frame,opts.background?{tabId:1,documentIds:[documentId]}:{tabId:1,frameIds:[0]});assert.equal(a.characterId,"npc-a");assert.equal(a.folderId,"folder-a");
  let state="ready",reason;
  if(mode==="idle"&&open){state="blocked";reason="dialog_already_open"}
  if(mode==="open"){open=true;claimed=false;sheetActive=!opts.needsTab;state="dispatched"}
  if(mode==="claim"||mode==="adopt"){assert.ok(open);claimed=true;state="claimed"}
  if(mode==="sheet"){if(opts.sheetThrow)throw new TypeError("Cannot read properties of undefined (reading private-field)");sheetActive=true;state="dispatched";}
  if(mode==="verify")assert.ok(open&&claimed);
  if(mode==="close"){assert.ok(open&&claimed);if(opts.closeThrow)throw Error("Frame was removed");open=false;state="dispatched"}
  if(mode==="wait_closed")state="closed";
  if(mode==="hp_frame")return [{frameId:0,documentId,result:{state:"hp_frame",index:2}}];
  if(mode==="hp_map"){assert.deepEqual(a.hpPoint,{state:"hp_point",x:50,y:55,width:500,height:400});return [{frameId:0,documentId,result:opts.obstructedFrame?{state:"blocked",reason:"hp_outer_frame_obstructed"}:{state:"hp_mapped",index:2,x:150,y:255}}];}
  return [{frameId:0,documentId:opts.wrongDocument?"other":documentId,result:{state,reason}}];
 }}};
 const reader={scan:async()=>({documents:{0:documentId,4:innerDoc,7:sheetDoc},resolved:open&&sheetActive?{status:"identified-candidate",candidateCount:1,identity:{...target,characterId:opts.wrongIdentity?"foreign":"npc-a",characterName:member.characterName,frameId:7,sheetMode:opts.pc?"pc":"npc"}}:{status:"unknown",candidateCount:opts.preexisting?1:0}}),read:async(_t,_s,check)=>{await check();reads++;if(opts.readThrow)throw Error("Campos indisponíveis.");return reads===2&&opts.changed?{...snap,sections:{npcCombat:{npc_ac:"13"}}}:snap}};
 const nav=createNavigator({chromeApi,reader,identity:{targetMatches:(s,t)=>s.identity?.campaignId===t.campaignId&&s.identity?.characterId===t.characterId},enabled:async()=>true,grantCurrent:async()=>!opts.revoke||++checks<opts.revoke,clock:()=>now,sleep:async()=>{},nonce:()=>"token-"+(++token),inventory:async()=>opts.moved?{...p,members:[]}:p,scopeCheck:opts.scopeCheck??(opts.background?async()=>true:null)});
 return {nav,calls,input,attached:()=>attached,reads:()=>reads,backgroundGrant:{...grant,persistent:true,context:{...context,background:true,topDocumentId:documentId}}};
}
test("10B two exact native opens, identity reads and closes prove equal reopened data",async()=>{
 const f=fixture(),r=await f.nav.roundTrip(grant,target);assert.equal(r.state,"verified");assert.equal(r.persistenceConfirmed,true);assert.equal(f.reads(),2);assert.equal(f.calls.filter(x=>x==="open").length,2);assert.equal(f.calls.filter(x=>x==="close").length,2);
});
test("10B preexisting sheet, unapproved ID, changed membership and revoked grant block before open",async()=>{
 for(const [o,t] of [[{preexisting:true},target],[{}, {...target,characterId:"foreign"}],[{moved:true},target],[{revoke:1},target]]){
  const f=fixture(o),r=await f.nav.roundTrip(grant,t);assert.equal(r.state,"blocked");assert.ok(!f.calls.includes("open"));assert.ok(!f.calls.includes("close"));
 }
});
test("10B wrong NPC identity or PC mode never closes or reads the dialog; uncertain state stops retry",async()=>{
 for(const o of [{wrongIdentity:true},{pc:true}]){
  const f=fixture(o),r=await f.nav.roundTrip(grant,target);assert.equal(r.state,"blocked");assert.equal(r.recoveryRequired,true);assert.equal(f.reads(),0);assert.ok(!f.calls.includes("close"));const n=f.calls.length;assert.equal((await f.nav.roundTrip(grant,target)).reason,"recovery_required");assert.equal(f.calls.length,n);
 }
});
test("10B changed reopened snapshot stops without closing second dialog; no claim of persistence",async()=>{
 const f=fixture({changed:true}),r=await f.nav.roundTrip(grant,target);assert.equal(r.reason,"snapshot_changed");assert.equal(r.persistenceConfirmed,undefined);assert.equal(f.calls.filter(x=>x==="close").length,1);
});
test("10B comparison rejects truncated, unobserved or ambiguous native rows",()=>{
 assert.equal(comparable(snap),comparable(JSON.parse(JSON.stringify(snap))));
 for(const rows of [[],[...snap.coverage.npcNativeRows,snap.coverage.npcNativeRows[0]],snap.coverage.npcNativeRows.map((g,i)=>i?g:{...g,truncated:true}),snap.coverage.npcNativeRows.map((g,i)=>i?g:{...g,count:1,rows:[{rowId:"row-a"}]})])assert.throws(()=>comparable({...snap,coverage:{...snap.coverage,npcNativeRows:rows}}));
});
function domFixture(opts={}){
 let visibleDialog=false,opened=0,closed=0,tabbed=0,foreign=false,obstructed=false,dialogReplaced=false;
 const node=(attrs={},textContent="")=>({isConnected:true,disabled:false,tagName:"BUTTON",textContent,classList:{contains:x=>x==="character"&&attrs["data-itemid"]==="npc-a"},getAttribute:k=>attrs[k]??null,getClientRects:()=>[{left:10,top:10,right:30,bottom:30}],getBoundingClientRect:()=>({left:10,top:10,right:30,bottom:30}),scrollIntoView(){},contains(e){return e===this},closest:()=>null,querySelectorAll:()=>[]});
 const folder=node({"data-globalfolderid":"folder-a"}),row=node({"data-itemid":"npc-a"}),name=node({},member.characterName),other=node({"data-characterid":"foreign"}),d=node({"data-characterid":"npc-a"}),replacement=node({"data-characterid":"npc-a"}),tab=node(opts.tabAttrs??{"data-tab":"charsheet"},opts.tabText??"Character Sheet"),otherTab=node({"data-tab":"charsheet"},"Character Sheet"),close=node(),root=node();
 let hit=name;root.querySelectorAll=()=>[folder];folder.querySelectorAll=()=>[row];row.closest=s=>s==="[data-globalfolderid]"?folder:null;row.querySelectorAll=()=>[name];name.closest=s=>s==="[data-itemid]"?row:null;
 name.click=()=>{opened++;visibleDialog=true};tab.click=()=>tabbed++;close.click=()=>{closed++;visibleDialog=false};tab.closest=otherTab.closest=close.closest=s=>s===".ui-dialog"?d:null;
 d.querySelectorAll=s=>s==='a,button,[role="tab"]'?(opts.noTab?[]:opts.ambiguous?[tab,otherTab]:[tab]):s===".ui-dialog-titlebar-close"?[close]:[];d.getClientRects=()=>visibleDialog?[{}]:[];
 const doc={querySelectorAll:s=>s==="#journalfolderroot"?[root]:s===".ui-dialog"?(visibleDialog?[foreign?other:dialogReplaced?replacement:d]:[]):[],elementFromPoint:(x,y)=>obstructed?other:opts.centerBlocked&&x===20?other:hit};
 const sandbox={document:doc,getComputedStyle:()=>({visibility:"visible",display:"block"}),innerWidth:100,innerHeight:100,Date:{now:()=>now}};const run=vm.runInNewContext("("+controlJournal.toString()+")",sandbox);const a={folderId:"folder-a",characterId:"npc-a",characterName:member.characterName,nonce:"token-a",deadline:now+10000};
 return {call:(mode,patch={})=>run(JSON.stringify({...a,...patch}),mode),hitTab:()=>{hit=tab},hitClose:()=>{hit=close},obstruct:()=>{obstructed=true},foreign:()=>{foreign=true},replace:()=>{dialogReplaced=true},preopen:()=>{visibleDialog=true},hide:()=>{visibleDialog=false},counts:()=>[opened,tabbed,closed]};
}
test("10B injected native DOM controller owns only opened matching dialog",()=>{
 const f=domFixture();assert.equal(f.call("idle").state,"ready");assert.equal(f.call("close").reason,"ownership");assert.equal(f.call("open").state,"dispatched");assert.equal(f.call("claim").state,"claimed");f.hitTab();assert.equal(f.call("sheet").state,"dispatched");assert.equal(f.call("verify").state,"ready");f.hitClose();assert.equal(f.call("close").state,"dispatched");assert.equal(f.call("wait_closed").state,"waiting");assert.equal(f.call("wait_closed").state,"waiting");assert.equal(f.call("wait_closed").state,"closed");assert.deepEqual(f.counts(),[1,1,1]);
});
test("10B injected controller refuses obstructed open, foreign or replaced dialog and wrong nonce",()=>{
 const a=domFixture();a.obstruct();assert.equal(a.call("open").reason,"item_obstructed");assert.deepEqual(a.counts(),[0,0,0]);
 const b=domFixture();b.preopen();assert.equal(b.call("open").reason,"dialog_already_open");assert.equal(b.call("close").reason,"ownership");
 const c=domFixture();c.call("open");c.foreign();assert.equal(c.call("claim").reason,"foreign_dialog");assert.deepEqual(c.counts(),[1,0,0]);
 const d=domFixture();d.call("open");d.call("claim");assert.equal(d.call("close",{nonce:"other"}).reason,"ownership");d.replace();assert.equal(d.call("close").reason,"dialog_replaced");assert.deepEqual(d.counts(),[1,0,0]);
});

test("10D8 already active NPC sheet skips tab click; inactive sheet gets one click per open",async()=>{for(const needsTab of [false,true]){const f=fixture({needsTab}),r=await f.nav.roundTrip(grant,target);assert.equal(r.state,"verified");assert.equal(f.calls.filter(x=>x==="sheet").length,needsTab?2:0);}});
test("10D8 native tab variants, exact caption, absent and ambiguous controls",()=>{for(const opts of [{tabAttrs:{"aria-controls":"character-sheet"},tabText:""},{tabAttrs:{},tabText:"Ficha de personagem"}]){const f=domFixture(opts);f.call("open");f.call("claim");f.hitTab();assert.equal(f.call("sheet").state,"dispatched");assert.equal(f.counts()[1],1);}const a=domFixture({noTab:true});a.call("open");a.call("claim");assert.equal(a.call("sheet").state,"waiting");const b=domFixture({ambiguous:true});b.call("open");b.call("claim");assert.equal(b.call("sheet").reason,"sheet_tab_ambiguous");assert.equal(b.counts()[1],0);const c=domFixture({tabAttrs:{"role":"tab","aria-selected":"true","data-tab":"charsheet"}});c.call("open");c.call("claim");assert.equal(c.call("sheet").state,"active");assert.equal(c.counts()[1],0);});

test("10D10 diagnostic distinguishes phase and substep, never echoes exception details",async()=>{for(const [opts,phase,step,reason] of [[{needsTab:true,sheetThrow:true},"sheet","dom_sheet","missing_property"],[{closeThrow:true},"close","dom_close","frame_removed"],[{readThrow:true},"read","reader_read","reader_fields_unavailable"]]){const f=fixture(opts),r=await f.nav.roundTrip(grant,target);assert.equal(r.state,"blocked");assert.equal(r.diagnostic.phase,phase);assert.equal(r.diagnostic.step,step);assert.equal(r.diagnostic.reason,reason);assert.equal(r.diagnostic.cycle,"first");assert.ok(r.diagnostic.trace.length<=24);assert.ok(!JSON.stringify(r.diagnostic).includes("private-field"));}});
test("10D10 reopened snapshot difference is attributed to second cycle",async()=>{const f=fixture({changed:true}),r=await f.nav.roundTrip(grant,target);assert.equal(r.diagnostic.cycle,"reopen");assert.equal(r.diagnostic.phase,"compare");assert.equal(r.diagnostic.step,"compare_reopened");assert.equal(r.reason,"snapshot_changed");});

test("10F1 journal opening uses accessible points when center is obstructed and never clicks foreign elements",()=>{const f=domFixture({centerBlocked:true});assert.equal(f.call("open").state,"dispatched");assert.equal(f.counts()[0],1);const b=domFixture();b.obstruct();const r=b.call("open");assert.equal(r.reason,"item_obstructed");assert.equal(r.diagnostic.samples,7);assert.equal(r.diagnostic.hits.other,7);assert.equal(b.counts()[0],0);});

test("10F3 transient absence permits bounded settling of the same claimed dialog only",()=>{const f=domFixture();f.call("open");f.call("claim");assert.equal(f.call("settle").state,"waiting");f.hide();assert.equal(f.call("settle").state,"waiting");assert.equal(f.call("sheet").state,"waiting");assert.equal(f.call("verify").reason,"dialog_missing");f.preopen();assert.equal(f.call("settle").state,"waiting");assert.equal(f.call("settle").state,"waiting");assert.equal(f.call("settle").state,"ready");f.hitTab();assert.equal(f.call("sheet").state,"dispatched");assert.equal(f.call("sheet").state,"dispatched");assert.equal(f.counts()[1],1);f.replace();assert.equal(f.call("settle").reason,"dialog_replaced");});
test("10F3 closing must be stable across three consecutive observations",()=>{const f=domFixture();f.call("open");f.call("claim");f.hitClose();f.call("close");assert.equal(f.call("wait_closed").state,"waiting");f.preopen();assert.equal(f.call("wait_closed").state,"waiting");f.hide();assert.equal(f.call("wait_closed").state,"waiting");assert.equal(f.call("wait_closed").state,"waiting");assert.equal(f.call("wait_closed").state,"closed");});

test("10F5 structural diagnostics distinguish absent/visible owned dialogs without disclosing sheet text",()=>{const f=domFixture({tabText:"private contents",noTab:true});f.call("open");f.call("claim");const a=f.call("sheet");assert.equal(a.state,"waiting");assert.equal(a.structure.ownedVisible,true);assert.equal(a.structure.ownedIdentityMatched,true);assert.equal(a.structure.controls,0);assert.ok(!JSON.stringify(a.structure).includes("private contents"));f.hide();const b=f.call("sheet");assert.equal(b.state,"waiting");assert.equal(b.structure.visibleDialogs,0);assert.equal(b.structure.ownedVisible,false);assert.equal(f.counts()[1],0);});


test("10G4F4 explicit one-NPC adoption closes existing dialog, reopens once and closes again",async()=>{
 const f=fixture({adopt:true}),r=await f.nav.roundTrip({...grant,adoptOpen:true},target);
 assert.equal(r.state,"verified");assert.equal(r.persistenceConfirmed,true);assert.equal(f.calls.filter(x=>x==="adopt").length,1);assert.equal(f.calls.filter(x=>x==="open").length,1);assert.equal(f.calls.filter(x=>x==="close").length,2);
});
test("10G4F4 adoption rejects foreign sheet and changed snapshot",async()=>{
 const f=fixture({adopt:true,wrongIdentity:true}),r=await f.nav.roundTrip({...grant,adoptOpen:true},target);assert.equal(r.reason,"identity_mismatch");assert.ok(!f.calls.includes("adopt"));assert.ok(!f.calls.includes("close"));
 const g=fixture({adopt:true,changed:true}),q=await g.nav.roundTrip({...grant,adoptOpen:true},target);assert.equal(q.reason,"snapshot_changed");assert.equal(g.calls.filter(x=>x==="close").length,1);
});
test("10G4F4 DOM adoption claims only the matching single open dialog",()=>{
 const f=domFixture();f.preopen();assert.equal(f.call("adopt").state,"claimed");f.hitClose();assert.equal(f.call("close").state,"dispatched");assert.deepEqual(f.counts(),[0,0,1]);
 const g=domFixture();g.preopen();g.foreign();assert.equal(g.call("adopt").reason,"adopt_dialog_unverified");assert.equal(g.call("close").reason,"ownership");
});


test("10G6 normal write opens and closes once without full snapshot",async()=>{
 const f=fixture({changed:true,readThrow:true}),result={status:"ok",data:{persistenceConfirmed:false,results:[{field:"npc_senses",status:"native_input_observed"}]}};
 let executions=0;const r=await f.nav.roundTrip(grant,target,async guard=>{await guard();executions++;return result});
 assert.equal(r.state,"verified");assert.equal(r.persistenceConfirmed,false);assert.equal(r.result,result);assert.equal(executions,1);assert.equal(f.reads(),0);assert.equal(f.calls.filter(x=>x==="open").length,1);assert.equal(f.calls.filter(x=>x==="close").length,1);assert.ok(!r.diagnostic.trace.some(x=>x.cycle==="reopen"));
});
test("10G6 explicit adoption with read command retains the requested round trip",async()=>{
 const f=fixture({adopt:true}),result={status:"ok",data:{}},r=await f.nav.roundTrip({...grant,adoptOpen:true},target,async guard=>{await guard();return result});
 assert.equal(r.state,"verified");assert.equal(r.persistenceConfirmed,true);assert.equal(f.reads(),2);assert.equal(f.calls.filter(x=>x==="open").length,1);assert.equal(f.calls.filter(x=>x==="close").length,2);
});
test("10G6 real operation failure still requires recovery; no reopening or second mutation",async()=>{
 for(const result of [{status:"error",error:"native_value_not_confirmed"},{status:"ok",data:{outcome:"partial"}}]){
  const f=fixture();let executions=0;const r=await f.nav.roundTrip(grant,target,async()=>{executions++;return result});
  assert.equal(r.reason,"operation_incomplete");assert.equal(r.recoveryRequired,true);assert.equal(f.reads(),0);assert.equal(executions,1);assert.equal(f.calls.filter(x=>x==="open").length,1);assert.equal(f.calls.filter(x=>x==="close").length,0);
 }
});
test("10G6 failure to close a verified operation is not reported as success",async()=>{
 const f=fixture({closeThrow:true});const r=await f.nav.roundTrip(grant,target,async()=>({status:"ok",data:{}}));
 assert.equal(r.state,"blocked");assert.equal(r.reason,"frame_removed");assert.equal(r.recoveryRequired,true);assert.equal(f.reads(),0);assert.equal(f.calls.filter(x=>x==="open").length,1);
});

test("11B injected folder policy permits only verified NPC mode; PC never reaches operation",async()=>{for(const [pc,allow] of [[true,true],[false,false],[false,true]]){const f=fixture({pc,scopeCheck:async()=>allow});let n=0;const r=await f.nav.roundTrip(grant,target,async()=>{n++;return {status:"ok",data:{}}});assert.equal(n,!pc&&allow?1:0);assert.equal(r.state,!pc&&allow?"verified":"blocked");}});

test("11G7C journal navigation accepts only pinned inactive document with persistent scope",async()=>{const f=fixture({background:true});const r=await f.nav.roundTrip(f.backgroundGrant,target);assert.equal(r.state,"verified");});
test("11G7C journal blocks a changed top document or minimized window",async()=>{for(const opts of [{background:true,wrongDocument:true},{background:true,minimized:true}]){const f=fixture(opts);const r=await f.nav.roundTrip(f.backgroundGrant,target);assert.notEqual(r.state,"verified");assert.ok(!f.calls.includes("open"));}});

test("11G7D background HP uses only exact target native input and restores sheet",async()=>{const f=fixture({background:true});const r=await f.nav.roundTrip(f.backgroundGrant,target,async(guard,deadline,writeHp)=>{await guard();assert.equal(await writeHp({before:"",after:"39",max:"39"},async()=>true),true);await guard();return {status:"ok",data:{}}});assert.equal(r.state,"verified");assert.equal(f.input.filter(([m])=>m==="Input.insertText").length,1);assert.equal(f.input.find(([m])=>m==="Input.insertText")[1].text,"39");assert.equal(f.calls.filter(x=>x==="hp_return").length,1);assert.equal(f.attached(),false);});
test("11G7D replaced HP control before native input detaches, blocks and retains recovery",async()=>{const f=fixture({background:true,hpFailure:"hp_point"});const r=await f.nav.roundTrip(f.backgroundGrant,target,async(_g,_d,writeHp)=>{await writeHp({before:"",after:"39",max:"39"},async()=>true);return {status:"ok",data:{}}});assert.equal(r.reason,"hp_control_replaced");assert.equal(r.recoveryRequired,true);assert.equal(f.input.length,0);assert.equal(f.attached(),false);assert.ok(!f.calls.includes("close"));});

test("11G7E2 HP CDP pointer is translated into top-document coordinates",async()=>{const f=fixture({background:true});const r=await f.nav.roundTrip(f.backgroundGrant,target,async(_g,_d,writeHp)=>{await writeHp({before:"",after:"39",max:"39"},async()=>true);return {status:"ok",data:{}}});assert.equal(r.state,"verified");assert.deepEqual(f.input.filter(([m])=>m==="Input.dispatchMouseEvent").map(([,p])=>[p.x,p.y]),[[150,255],[150,255]]);});
test("11G7E2 mismatched sheet ancestry, ambiguous inner frame, changed document and obstructed outer iframe block native input",async()=>{for(const [opts,reason] of [[{wrongSheetPath:true},"hp_inner_frame_unverified"],[{ambiguousInner:true},"hp_inner_frame_unverified"],[{replacedInner:"hp_point"},"hp_document_changed"],[{obstructedFrame:true},"hp_outer_frame_obstructed"]]){const f=fixture({background:true,...opts}),r=await f.nav.roundTrip(f.backgroundGrant,target,async(_g,_d,writeHp)=>{await writeHp({before:"",after:"39",max:"39"},async()=>true);return {status:"ok",data:{}}});assert.equal(r.reason,reason);assert.equal(f.input.length,0);assert.equal(f.attached(),false);assert.equal(r.recoveryRequired,true);}});

function hpProbeFixture({wrongIndex=false,duplicate=false,missingActive=false}={}){const classes=(...names)=>({contains:k=>names.includes(k)}),vis=e=>Object.assign(e,{isConnected:true,getClientRects:()=>[{}],getAttribute:()=>null});const d=vis({}),nav=vis({closest:()=>d});const titles=["Character Sheet","Bio & Info","Attributes & Abilities"];if(duplicate)titles[1]=titles[2];nav.children=titles.map((text,i)=>{const li=vis({tagName:"LI",classList:classes(...(!missingActive&&i===0?["active"]:[]))});const link=vis({tagName:"A",textContent:text,parentElement:li,closest:()=>null});li.children=[link];return li;});d.querySelectorAll=s=>s===".nav.nav-tabs"?[nav]:[];const doc={querySelectorAll:s=>s==="#dialog-window.ui-dialog"?[d]:[]};const top={length:3};top.top=top;const child={top,parent:top};top.frames=[{}, {}, child];const sandbox={window:child,document:doc,getComputedStyle:()=>({visibility:"visible",display:"block"}),Date:{now:()=>1000}};const run=vm.runInNewContext("("+controlHpFrame.toString()+")",sandbox);return run(JSON.stringify({nonce:"one",deadline:2000,index:wrongIndex?1:2}),"hp_probe");}
test("11G7E2 actual inner DOM probe requires exact tab structure and ancestor index",()=>{const r=hpProbeFixture();assert.equal(r.state,"hp_inner_candidate");assert.equal(r.sheetActive,true);assert.deepEqual(Array.from(r.path),[2]);assert.equal(hpProbeFixture({wrongIndex:true}).state,"hp_other_frame");assert.equal(hpProbeFixture({duplicate:true}).reason,"hp_tabs_unverified");assert.equal(hpProbeFixture({missingActive:true}).reason,"hp_tabs_unverified");});

test("11G7E5 stabilization occurs after debugger attachment and before input; no input if unsealed",async()=>{const f=fixture({background:true});const r=await f.nav.roundTrip(f.backgroundGrant,target,async(_g,_d,writeHp)=>{await writeHp({before:"",after:"39",max:"39"},async()=>true);return {status:"ok",data:{}}});assert.equal(r.state,"verified");assert.equal(f.calls.filter(x=>x==="hp_reset").length,1);assert.equal(f.calls.filter(x=>x==="hp_seal").length,1);assert.ok(f.calls.indexOf("hp_reset")<f.calls.indexOf("hp_seal"));assert.ok(f.calls.indexOf("hp_seal")<f.calls.indexOf("hp_guard"));assert.equal(f.input.filter(([m])=>m==="Input.insertText").length,1);for(const opts of [{hpUnstable:true},{hpFailure:"hp_seal"}]){const x=fixture({background:true,...opts});const result=await x.nav.roundTrip(x.backgroundGrant,target,async(_g,_d,writeHp)=>{await writeHp({before:"",after:"39",max:"39"},async()=>true);return {status:"ok",data:{}}});assert.equal(result.state,"blocked");assert.equal(x.input.length,0);assert.equal(x.attached(),false);assert.equal(result.recoveryRequired,true);}});

test("11G7F1 replacement after acknowledged insert is observed without a second input or Tab on replacement",async()=>{const f=fixture({background:true,replacedAfterInput:true}),r=await f.nav.roundTrip(f.backgroundGrant,target,async(_g,_d,writeHp)=>{await writeHp({before:"",after:"39",max:"39"},async()=>true);return {status:"ok",data:{}}});assert.equal(r.state,"verified");assert.equal(f.input.filter(([m])=>m==="Input.insertText").length,1);assert.equal(f.input.filter(([m,p])=>m==="Input.dispatchKeyEvent"&&p.key==="Tab").length,0);assert.equal(f.calls.filter(x=>x==="hp_post_input").length,2);assert.equal(f.calls.filter(x=>x==="hp_return").length,1);});
test("11G7F1 rerender during Tab commit continues observation without dispatching another key",async()=>{const f=fixture({background:true,replacedDuringTab:true}),r=await f.nav.roundTrip(f.backgroundGrant,target,async(_g,_d,writeHp)=>{await writeHp({before:"",after:"39",max:"39"},async()=>true);return {status:"ok",data:{}}});assert.equal(r.state,"verified");assert.equal(f.input.filter(([m])=>m==="Input.insertText").length,1);assert.deepEqual(f.input.filter(([m,p])=>m==="Input.dispatchKeyEvent"&&p.key==="Tab").map(([,p])=>p.type),["rawKeyDown"]);});
test("11G7F1 post-input timeout and unexpected value retain recovery without replay",async()=>{for(const [opts,reason] of [[{postTimeout:true},"hp_post_input_timeout"],[{postUnexpected:true},"hp_value_mismatch"]]){const f=fixture({background:true,...opts}),r=await f.nav.roundTrip(f.backgroundGrant,target,async(_g,_d,writeHp)=>{await writeHp({before:"",after:"39",max:"39"},async()=>true);return {status:"ok",data:{}}});assert.equal(r.reason,reason);assert.equal(r.recoveryRequired,true);assert.equal(f.input.filter(([m])=>m==="Input.insertText").length,1);assert.ok(!f.calls.includes("hp_return"));assert.equal(f.attached(),false);}});

function hpDomFixture(){
 const classes=(...names)=>({contains:k=>names.includes(k)}),rect={left:10,top:10,right:30,bottom:30};
 const vis=e=>Object.assign({isConnected:true,getClientRects:()=>[rect],getBoundingClientRect:()=>rect,getAttribute:()=>null,closest:()=>null,scrollIntoView:()=>{}},e);
 const d=vis({}),nav=vis({closest:()=>d});let selected=0,rows=[];
 const doc={activeElement:null,querySelectorAll:s=>s==="#dialog-window.ui-dialog"?[d]:[],elementFromPoint:()=>hit};let hit=null;
 nav.children=["Character Sheet","Bio & Info","Attributes & Abilities"].map((text,i)=>{const li=vis({tagName:"LI",classList:{contains:k=>k==="active"&&selected===i}}),link=vis({tagName:"A",textContent:text,parentElement:li,contains:e=>e===link,scrollIntoView:()=>{hit=link},click:()=>{selected=i}});li.children=[link];return li;});
 d.querySelectorAll=s=>s===".nav.nav-tabs"?[nav]:s===".attrib"?rows:[];
 function replace(value,maxValue="39"){
  const row=vis({closest:()=>d}),cur=vis({type:"text",value,closest:s=>s===".attrib"?row:null,scrollIntoView:()=>{hit=cur}}),max=vis({type:"text",value:maxValue,closest:s=>s===".attrib"?row:null});
  const label={classList:classes("attrname"),textContent:"hp"},cg={classList:classes("current"),querySelectorAll:()=>[cur]},mg={classList:classes("max"),querySelectorAll:()=>[max]},divider={classList:classes("divider")};row.children=[label,cg,divider,mg];rows=[row];hit=cur;return {row,cur,max};
 }
 const top={length:3};top.top=top;const child={top,parent:top};top.frames=[{}, {}, child];const sandbox={window:child,document:doc,getComputedStyle:()=>({visibility:"visible",display:"block"}),Date:{now:()=>1000},innerWidth:500,innerHeight:400};
 const run=vm.runInNewContext("("+controlHpFrame.toString()+")",sandbox),raw=JSON.stringify({nonce:"one",deadline:2000,index:2,hp:{before:"38",after:"39",max:"39"}}),call=mode=>run(raw,mode);
 const first=replace("38");assert.equal(call("hp_open").state,"hp_opened");assert.equal(call("hp_reset").state,"hp_reset");assert.equal(call("hp_prepare").state,"waiting");assert.equal(call("hp_prepare").state,"waiting");assert.equal(call("hp_prepare").state,"hp_point");assert.equal(call("hp_seal").state,"hp_sealed");return {call,first,replace,doc,duplicate:()=>{rows=[rows[0],rows[0]]}};
}
test("11G7F1 real frame handler observes replacement only after input, requires two same references and matching Max",()=>{const f=hpDomFixture();f.replace("39");assert.equal(f.call("hp_guard").reason,"hp_control_replaced");assert.equal(f.call("hp_post_input").state,"waiting");f.replace("39");assert.equal(f.call("hp_post_input").state,"waiting");assert.equal(f.call("hp_post_input").state,"hp_post_stable");assert.equal(f.call("hp_return").state,"hp_returned");});
test("11G7F1 real frame handler rejects focused replacement, duplicate row, changed Max, and unexpected value",()=>{for(const kind of ["focus","duplicate","max","value"]){const f=hpDomFixture(),r=f.replace(kind==="value"?"40":"39",kind==="max"?"40":"39");if(kind==="focus")f.doc.activeElement=r.cur;if(kind==="duplicate")f.duplicate();assert.equal(f.call("hp_post_input").reason,{focus:"hp_replacement_focused",duplicate:"hp_row_not_unique",max:"hp_controls_unverified",value:"hp_value_mismatch"}[kind]);}});
test("11G7F1 original focused desired value allows one guarded commit, but old mirror cannot confirm",()=>{const f=hpDomFixture();f.doc.activeElement=f.first.cur;assert.equal(f.call("hp_post_input").state,"waiting");f.first.cur.value="39";assert.equal(f.call("hp_post_input").state,"hp_needs_commit");assert.equal(f.call("hp_commit_ready").state,"hp_commit_ready");f.doc.activeElement=null;assert.equal(f.call("hp_post_input").state,"waiting");assert.equal(f.call("hp_post_input").state,"hp_post_stable");assert.equal(f.call("hp_return").state,"hp_returned");});
