const test=require("node:test"),assert=require("node:assert/strict");
const {createCreator,validSpec}=require("../extension/npc-journal-create.js");
const target={campaignId:"21274538",characterId:"npc-journal-create"},spec={kind:"npc",parentFolderId:"mission",name:"Capitão"};
const cmd={version:"r20-bridge-1",requestId:"operation",target,expiresAt:2000,createSpec:spec};
function fixture(opts={}){
 const p={folders:[{folderId:"root",folderName:"Peruzini NPC",parentFolderId:null},{folderId:"mission",folderName:"Missão",parentFolderId:"root"}],members:[{characterId:"old",characterName:"Antigo",folderId:"mission"}]},calls=[];
 if(opts.duplicate)p.members[0].characterName="CAPITÃO";
 const context={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};
 const evidence=[];let flight=false,revoked=false,mode=opts.alreadyNpc?"npc":"pc",dialog="none",newId="new",name="Placeholder",partial=opts.partial??null;
 if(opts.partial?.entryId)p.members.push({characterId:newId,characterName:opts.partial.observedName,folderId:"mission"});
 const snap=()=>JSON.parse(JSON.stringify(p));
 const policy={prepareCreation:async()=>opts.noGrant?null:{preview:snap(),rootId:"root",context},beginCreation:async()=>{if(flight)return false;flight=true;return true},creationSnapshot:async()=>revoked?null:snap(),clearFlight:async()=>{flight=false},markCreationInput:async()=>true,partial:async()=>partial,partialCurrent:async r=>require("../extension/npc-folder-policy.js").sameStored(partial,r),beginPartial:async()=>{partial={entryId:null,name:spec.name};return true},checkpointPartial:async(_s,_id,_q,e)=>{partial={...partial,entryId:e.id,observedName:e.name};return true},resumePartial:async(_s,q,r)=>r.entryId==="new"&&q.name===r.name?{id:"new",name:r.observedName}:null,finishPartial:async()=>{partial=null;return true},...(opts.evidence?{recordCreationEvidence:async(_s,id,stage,r)=>{assert.equal(id,"operation");evidence.push({stage,r});return true}}:{})};
 const add=(kind,n)=>{if(kind==="folder")p.folders.push({folderId:newId,folderName:n,parentFolderId:"mission"});else{p.members.push({characterId:newId,characterName:n,folderId:"mission"});dialog="owned"}};
 const adapter={control:async(ctx,a,s)=>{
  calls.push(s);assert.equal(a.parentFolderId,"mission");assert.equal(ctx,context);
  if(s==="npc_dialog_ready"){calls.pop();return {state:dialog==="owned"?"ready":dialog==="none"?"waiting":"blocked",reason:dialog==="foreign"?"foreign_dialog":undefined};}
  if(s==="resume")return {state:"resume_bound"};
  if(s==="open_new"){dialog="owned";return {state:"opened"};}
  if(s==="menu")return opts.preInput?{state:"blocked",reason:"window_not_focused",preInput:true}:opts.uncertainInput?{state:"blocked",reason:"context_menu_input_failed"}:{state:"menu_requested"};
  if(s==="choose"){
   if(opts.blockCreate)return {state:"blocked",reason:"create_control_unverified"};
   if(a.kind==="npc"||!opts.folderDialog)add(a.kind,opts.correctName?a.name:name);
   if(opts.multiple)p.members.push({characterId:"foreign",characterName:"Other",folderId:"mission"});
   if(opts.revoke)revoked=true;
   return {state:"create_dispatched"};
  }
  if(s==="edit"){if(opts.editGone)dialog="none";else dialog="owned";return {state:"edit_dispatched"};}
  if(s==="name"){if(opts.editGone&&!calls.includes("edit"))return {state:"blocked",reason:"name_control_unverified"};if(opts.nameBlocked)return {state:"blocked",reason:"folder_dialog_unverified"};if(a.newId===null){assert.equal(a.kind,"folder");add("folder",a.name);}else{assert.equal(a.newId,newId);const e=a.kind==="folder"?p.folders.find(x=>x.folderId===newId):p.members.find(x=>x.characterId===newId);e[a.kind==="folder"?"folderName":"characterName"]=a.name;}name=a.name;return {state:"name_dispatched"};}
  if(s==="close"){assert.equal(a.newId,newId);dialog="none";return {state:"close_dispatched"};}
  if(s==="sheet")return {state:"sheet_dispatched"};
  throw Error("unexpected_step");
 },openJournal:async(_ctx,a,guard)=>{calls.push("open_new");assert.equal(a.newId,newId);await guard();dialog=opts.openFail?"none":"owned";return {state:opts.openFail?"blocked":"ready",reason:opts.openFail?"journal_claim_timeout":undefined};},dialog:async()=>dialog,identity:async(_c,id,n)=>{assert.equal(id,newId);return name===n?{characterId:id,characterName:n,sheetMode:mode,frameId:4,frameName:"new-frame"}:null},mode:async(_c,i)=>{calls.push("mode");assert.equal(i.characterId,newId);if(opts.modeBlocked)return false;mode="npc";return true},release:async()=>true,...(opts.evidence?{evidence:async()=>({state:"naming_diagnostic_observed",visibleDialogs:[]})}:{})};
 return {run:createCreator({policy,adapter,clock:()=>1000,sleep:async()=>{}}),calls,flight:()=>flight,p,evidence,partial:()=>partial};
}
test("11D validates kind, exact parent and bounded name",()=>{assert.ok(validSpec(spec));for(const q of [{...spec,kind:"pc"},{...spec,name:" x "},{...spec,parentFolderId:"../other"},{...spec,extra:true}])assert.equal(validSpec(q),false);});
test("11D creation uses fresh ID only and verifies NPC mode before successful close",async()=>{const f=fixture(),r=await f.run(cmd);assert.equal(r.status,"ok");assert.deepEqual(r.data,{stage:"native_journal_creation_observed",kind:"npc",parentFolderId:"mission",entryId:"new",name:"Capitão",npcModeConfirmed:true,persistenceConfirmed:false});assert.deepEqual(f.calls,["menu","choose","name","mode","close"]);assert.equal(f.p.members[0].characterName,"Antigo");assert.equal(f.flight(),false);});
test("11D folder creation supports explicit name dialog and freshly observed ID",async()=>{for(const folderDialog of [true,false]){const f=fixture({folderDialog}),r=await f.run({...cmd,createSpec:{...spec,kind:"folder",name:"Nova missão"}});assert.equal(r.status,"ok");assert.equal(r.data.kind,"folder");assert.equal(r.data.npcModeConfirmed,false);assert.equal(r.data.entryId,"new");assert.equal(f.flight(),false);}});
test("11D missing grant or duplicate name never clicks or creates",async()=>{for(const opts of [{noGrant:true},{duplicate:true}]){const f=fixture(opts),r=await f.run(cmd);assert.equal(r.status,"error");assert.deepEqual(f.calls,[]);assert.equal(f.flight(),false);}});
test("11D revocation, unknown creation control, multiple new IDs and unverified NPC mode never report success or retry",async()=>{for(const opts of [{revoke:true},{blockCreate:true},{multiple:true},{modeBlocked:true}]){const f=fixture(opts),r=await f.run(cmd);assert.equal(r.status,"error");assert.match(r.error,/^npc_create_uncertain:/);assert.equal(f.calls.filter(x=>x==="choose").length,1);assert.ok(!f.calls.includes("close"));assert.equal(f.flight(),true);}});

test("11G4A native right-click uses verified parent coordinates and one press/release, not synthetic contextmenu",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),calls=[],ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};
 const chromeApi={tabs:{get:async()=>({...ctx,id:1,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async arg=>{calls.push(arg.args[1]);return [{frameId:0,result:{state:"menu_pointer",x:40,y:50}}]}},debugger:{attach:async()=>calls.push("attach"),detach:async()=>calls.push("detach"),sendCommand:async(_t,m,p)=>{assert.equal(m,"Input.dispatchMouseEvent");assert.equal(p.button,"right");assert.equal(p.x,40);assert.equal(p.y,50);calls.push(p.type)}}};
 const a=nativeAdapter({chromeApi});assert.deepEqual(await a.control(ctx,{},"menu"),{state:"menu_requested"});assert.deepEqual(calls,["menu","attach","menu_pointer","mousePressed","mouseReleased","detach"]);
});
test("11G4A refuses changed pointer, inactive window or missing permission before native input",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};
 for(const why of ["pointer","window","permission"]){let sent=0,detached=0;
 const chromeApi={tabs:{get:async()=>({...ctx,id:1,active:true})},windows:{get:async()=>({focused:why!=="window"})},permissions:{contains:async()=>why!=="permission"},scripting:{executeScript:async arg=>[{frameId:0,result:{state:"menu_pointer",x:why==="pointer"&&arg.args[1]==="menu_pointer"?41:40,y:50}}]},debugger:{attach:async()=>{},detach:async()=>{detached++},sendCommand:async()=>{sent++}}};
 const a=nativeAdapter({chromeApi}),r=await a.control(ctx,{},"menu");assert.equal(r.state,"blocked");assert.equal(sent,0);assert.equal(detached,why==="pointer"?1:0);assert.equal(r.preInput,true);
 }
});

test("11G4E captured native Journal menu is selected by exact container and LI label, not guessed classes",async()=>{
 const {controlCreation}=require("../extension/npc-journal-create.js");
 const previous={document:global.document,getComputedStyle:global.getComputedStyle,key:global.__peruziniNpcCreate11D};
 const make=(tag,txt="",attrs={})=>{const e={tagName:tag,textContent:txt,children:[],isConnected:true,disabled:false,visible:true,attrs,classList:{contains:k=>(attrs.class||"").split(" ").includes(k)},getAttribute:k=>attrs[k]??null,getClientRects(){return this.visible?[{}]:[]},getBoundingClientRect:()=>({left:0,right:100,top:0,bottom:40}),closest:()=>null,scrollIntoView(){},contains(n){return n===this||this.children.some(c=>c.contains(n))},click(){this.clicked=(this.clicked||0)+1}};return e};
 const root=make("OL"),parent=make("LI","",{"data-globalfolderid":"root",class:"dd-folder"}),head=make("DIV","Peruzini NPC",{class:"dd-content"}),list=make("OL","",{class:"dd-list"}),menu=make("DIV","",{id:"journalmenu",class:"d20contextmenu"}),ul=make("UL"),folder=make("LI","Add Subfolder"),character=make("LI","Add Character"),handout=make("LI","Add Handout"),danger=make("LI","Delete Folder and its contents");
 const link=(p,...children)=>{p.children=children;for(const c of children)c.parentElement=p};link(root,parent);link(parent,head,list);link(menu,ul);link(ul,folder,character,handout,danger);
 root.querySelectorAll=q=>q==="li.dd-folder[data-globalfolderid]"?[parent]:[];
 parent.querySelectorAll=()=>[];
 menu.visible=false;
 global.document={addEventListener(){},removeEventListener(){},querySelectorAll:q=>q==="#journalfolderroot"?[root]:q==="div#journalmenu.d20contextmenu"?[menu]:[],elementFromPoint:()=>menu.visible?folder:head};
 global.getComputedStyle=e=>({visibility:"visible",display:e.visible?"block":"none"});
 const a={nonce:"fixture",rootId:"root",parentFolderId:"root",kind:"folder",name:"Test",deadline:Date.now()+2000};
 try{delete global.__peruziniNpcCreate11D;assert.equal((await controlCreation(a,"menu")).state,"menu_pointer");menu.visible=true;assert.deepEqual(await controlCreation(a,"choose"),{state:"choose_pointer",x:50,y:20});assert.deepEqual(await controlCreation(a,"choose_pointer"),{state:"choose_pointer",x:50,y:20});assert.equal(folder.clicked,undefined);assert.equal(character.clicked,undefined);assert.equal(danger.clicked,undefined);assert.equal((await controlCreation(a,"choose")).reason,"ui_busy");}
 finally{global.document=previous.document;global.getComputedStyle=previous.getComputedStyle;if(previous.key===undefined)delete global.__peruziniNpcCreate11D;else global.__peruziniNpcCreate11D=previous.key;}
});

test("11G4G verified pre-input rejection releases only its own flight; uncertain input retains it",async()=>{
 for(const opts of [{preInput:true},{uncertainInput:true}]){
  const f=fixture(opts),r=await f.run(cmd);
  assert.equal(r.status,"error");
  assert.match(r.error,opts.preInput?/^npc_create_blocked:window_not_focused$/:/^npc_create_uncertain:context_menu_input_failed$/);
  assert.deepEqual(f.calls,["menu"]);assert.equal(f.flight(),!opts.preInput);
 }
});
test("11G4G focuses the exact authorized active window before measuring and dispatching once",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},calls=[];let focused=false;
 const chromeApi={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused}),update:async(id,params)=>{assert.equal(id,2);assert.deepEqual(params,{focused:true});focused=true;calls.push("focus")}},permissions:{contains:async()=>true},scripting:{executeScript:async arg=>{assert.equal(focused,true);calls.push(arg.args[1]);return [{frameId:0,result:{state:"menu_pointer",x:40,y:50}}]}},debugger:{attach:async()=>calls.push("attach"),detach:async()=>calls.push("detach"),sendCommand:async(_t,_m,p)=>calls.push(p.type)}};
 const r=await nativeAdapter({chromeApi}).control(ctx,{},"menu");assert.deepEqual(r,{state:"menu_requested"});assert.deepEqual(calls,["focus","menu","attach","menu_pointer","mousePressed","mouseReleased","detach"]);
});
test("11G4G CDP press rejection is uncertain, never pre-input",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};let n=0;
 const chromeApi={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async()=>[{frameId:0,result:{state:"menu_pointer",x:40,y:50}}]},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async()=>{n++;throw Error("transport")}}};
 const r=await nativeAdapter({chromeApi}).control(ctx,{},"menu");assert.equal(n,1);assert.deepEqual(r,{state:"blocked",reason:"context_menu_input_failed"});
});

test("11G4K durable checkpoint refusal prevents even the first native click",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};let n=0;
 const chromeApi={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async()=>[{frameId:0,result:{state:"menu_pointer",x:40,y:50}}]},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async()=>{n++}}};
 const r=await nativeAdapter({chromeApi}).control(ctx,{},"menu",async()=>false);assert.equal(n,0);assert.deepEqual(r,{state:"blocked",reason:"input_checkpoint_failed",preInput:true});
});

test("11G4P folder failure retains immediate and failure evidence, no duplicate click",async()=>{
 const f=fixture({folderDialog:true,nameBlocked:true,evidence:true}),r=await f.run({...cmd,createSpec:{...spec,kind:"folder"}});
 assert.equal(r.error,"npc_create_uncertain:folder_dialog_unverified:evidence_captured");
 assert.deepEqual(f.calls,["menu","choose","name"]);assert.equal(f.flight(),true);
 assert.deepEqual(f.evidence.map(x=>[x.stage,x.r.stage,x.r.reason]),[["after_choose","choose",null],["failure","name","folder_dialog_unverified"]]);
});
test("11G4P evidence timeout is bounded and never dispatches input",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};
 const api={tabs:{get:async()=>({...ctx,active:true})},scripting:{executeScript:async()=>new Promise(()=>{})}};
 const a=nativeAdapter({chromeApi:api,observeNaming:()=>{},evidenceTimeoutMs:5});
 assert.deepEqual(await a.evidence(ctx,{rootId:"root",parentFolderId:"root",nonce:"op"}),{state:"capture_timeout"});
});

test("11G4R native creation selection dispatches one left press and release after verified menu pointer",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},calls=[];
 const api={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async o=>{calls.push(o.args[1]);return [{frameId:0,result:{state:"choose_pointer",x:101,y:202}}]}},debugger:{attach:async()=>calls.push("attach"),detach:async()=>calls.push("detach"),sendCommand:async(_t,m,p)=>{assert.equal(m,"Input.dispatchMouseEvent");assert.equal(p.button,"left");assert.equal(p.x,101);assert.equal(p.y,202);assert.equal(p.clickCount,1);assert.equal(p.buttons,p.type==="mousePressed"?1:0);calls.push(p.type)}}};
 const r=await nativeAdapter({chromeApi:api}).control(ctx,{deadline:Date.now()+30000},"choose",async()=>{calls.push("scope");return true});
 assert.deepEqual(r,{state:"create_dispatched"});assert.deepEqual(calls,["choose","attach","scope","choose_pointer","mousePressed","mouseReleased","detach"]);
});
test("11G4R changed pointer, revoked grant or inactive editor prevents native selection",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};
 for(const reason of ["pointer","grant","tab","window"]){let sent=0;
 const api={tabs:{get:async()=>({...ctx,active:reason!=="tab"})},windows:{get:async()=>({focused:reason!=="window"})},permissions:{contains:async()=>true},scripting:{executeScript:async o=>[{frameId:0,result:{state:"choose_pointer",x:reason==="pointer"&&o.args[1]==="choose_pointer"?102:101,y:202}}]},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async()=>sent++}};
 const r=await nativeAdapter({chromeApi:api}).control(ctx,{deadline:Date.now()+30000},"choose",async()=>reason!=="grant");assert.equal(r.state,"blocked");assert.equal(sent,0);
 }
});
test("11G4R failed native selection press is uncertain and is never replayed",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};let sent=0;
 const api={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async()=>[{frameId:0,result:{state:"choose_pointer",x:101,y:202}}]},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async()=>{sent++;throw Error("transport")}}};
 const r=await nativeAdapter({chromeApi:api}).control(ctx,{deadline:Date.now()+30000},"choose");assert.deepEqual(r,{state:"blocked",reason:"create_input_uncertain"});assert.equal(sent,1);
});

test("11G4T SweetAlert2 name entry sends native insertText and one confirm click",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},calls=[];
 const api={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async o=>{const stage=o.args[1];calls.push(stage);return [{frameId:0,result:stage==="name"?{state:"swal_name_ready"}:{state:"swal_name_pointer",x:120,y:220}}]}},debugger:{attach:async()=>calls.push("attach"),detach:async()=>calls.push("detach"),sendCommand:async(_t,m,p)=>{if(m==="Input.insertText"){assert.deepEqual(p,{text:"Homologação"});calls.push("text")}else{assert.equal(m,"Input.dispatchMouseEvent");assert.equal(p.button,"left");assert.equal(p.x,120);assert.equal(p.y,220);calls.push(p.type)}}}};
 const r=await nativeAdapter({chromeApi:api}).control(ctx,{kind:"folder",newId:null,name:"Homologação",deadline:Date.now()+30000},"name",async()=>{calls.push("scope");return true});assert.equal(r.state,"name_dispatched");
 assert.deepEqual(calls,["scope","attach","name","text","swal_name_pointer","scope","swal_name_commit","mousePressed","mouseReleased","detach"]);
});
test("11G4T name mismatch, grant revocation or moved confirm refuses confirmation",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};
 for(const reason of ["value","grant","pointer","input"]){let textCalls=0,clicks=0,scopes=0;
 const api={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async o=>{const stage=o.args[1];return [{frameId:0,result:stage==="name"?{state:"swal_name_ready"}:reason==="value"?{state:"blocked",reason:"folder_name_unverified"}:{state:"swal_name_pointer",x:reason==="pointer"&&stage==="swal_name_commit"?121:120,y:220}}]}},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async(_t,m)=>{if(m==="Input.insertText"){textCalls++;if(reason==="input")throw Error("transport")}else clicks++}}};
 const r=await nativeAdapter({chromeApi:api}).control(ctx,{kind:"folder",name:"Test",deadline:Date.now()+30000},"name",async()=>++scopes===1||reason!=="grant");assert.equal(r.state,"blocked");assert.equal(textCalls,1);assert.equal(clicks,0);
 }
});
test("11G4T fresh folder modal is bound to exact input and confirm, preexisting modal blocks",async()=>{
 const {controlCreation}=require("../extension/npc-journal-create.js");
 const old={doc:global.document,style:global.getComputedStyle,key:global.__peruziniNpcCreate11D};
 const make=(tag,txt="",attrs={})=>({tagName:tag,textContent:txt,children:[],isConnected:true,disabled:false,visible:true,attrs,classList:{contains:k=>(attrs.class||"").split(" ").includes(k)},getAttribute:k=>attrs[k]??null,getClientRects(){return this.visible?[{}]:[]},getBoundingClientRect:()=>({left:0,right:100,top:0,bottom:40}),closest(q){return q.startsWith(".swal2-popup")?this.parentElement:null},scrollIntoView(){},contains(n){return n===this||this.children.some(c=>c.contains(n))},click(){throw Error("synthetic click forbidden")}});
 const root=make("OL"),parent=make("LI","",{"data-globalfolderid":"root",class:"dd-folder"}),head=make("DIV","Peruzini NPC",{class:"dd-content"}),list=make("OL","",{class:"dd-list"}),popup=make("DIV","",{class:"swal2-popup swal2-modal",role:"dialog"}),input=make("INPUT"),confirm=make("BUTTON");
 const link=(p,...children)=>{p.children=children;for(const c of children)c.parentElement=p};link(root,parent);link(parent,head,list);link(popup,input,confirm);
 root.querySelectorAll=q=>q==="li.dd-folder[data-globalfolderid]"?[parent]:[];parent.querySelectorAll=()=>[];
 popup.querySelectorAll=q=>q==='input.swal2-input[type="text"]'?[input]:q==="button.swal2-confirm"?[confirm]:[];
 input.value="";input.focus=()=>{global.document.activeElement=input};input.select=()=>{input.selectionStart=0;input.selectionEnd=input.value.length};
 global.document={addEventListener(){},removeEventListener(){},querySelectorAll:q=>q==="#journalfolderroot"?[root]:q.includes("swal2-popup")||q==='[role="dialog"],.ui-dialog,dialog'?[popup]:[],elementFromPoint:()=>popup.visible?confirm:head};
 global.getComputedStyle=e=>({visibility:"visible",display:e.visible?"block":"none"});
 const a={nonce:"fixture",rootId:"root",parentFolderId:"root",kind:"folder",name:"Test",deadline:Date.now()+30000};
 try{delete global.__peruziniNpcCreate11D;assert.equal((await controlCreation(a,"menu")).reason,"ui_busy");
 popup.visible=false;assert.equal((await controlCreation(a,"menu")).state,"menu_pointer");const marker=global.__peruziniNpcCreate11D;marker.chosen=true;marker.selection={kind:"folder"};popup.visible=true;
 assert.equal((await controlCreation(a,"name")).state,"swal_name_ready");assert.equal((await controlCreation(a,"swal_name_pointer")).reason,"folder_name_unverified");
 input.value="Test";assert.deepEqual(await controlCreation(a,"swal_name_pointer"),{state:"swal_name_pointer",x:50,y:20});assert.deepEqual(await controlCreation(a,"swal_name_commit"),{state:"swal_name_pointer",x:50,y:20});assert.equal((await controlCreation(a,"swal_name_commit")).reason,"folder_dialog_unverified");
 }finally{global.document=old.doc;global.getComputedStyle=old.style;if(old.key===undefined)delete global.__peruziniNpcCreate11D;else global.__peruziniNpcCreate11D=old.key}
});

test("11G4W stable nested-folder lineage permits detached DOM replacement only after trusted context provenance",async()=>{
 const {controlCreation}=require("../extension/npc-journal-create.js"),old={doc:global.document,style:global.getComputedStyle,key:global.__peruziniNpcCreate11D};
 const make=(tag,txt="",attrs={})=>({tagName:tag,textContent:txt,children:[],isConnected:true,disabled:false,visible:true,attrs,classList:{contains:k=>(attrs.class||"").split(" ").includes(k)},getAttribute:k=>attrs[k]??null,getClientRects(){return this.visible?[{}]:[]},getBoundingClientRect:()=>({left:0,right:100,top:0,bottom:40}),closest:()=>null,scrollIntoView(){},contains(n){return n===this||this.children.some(c=>c.contains(n))}});
 const link=(p,...children)=>{p.children=children;for(const c of children)c.parentElement=p};
 const journal=make("OL"),root=make("LI","",{"data-globalfolderid":"root",class:"dd-folder"}),rootHead=make("DIV","Peruzini NPC",{class:"dd-content"}),rootList=make("OL","",{class:"dd-list"});
 const nested=(label="Mission")=>{const p=make("LI","",{"data-globalfolderid":"mission",class:"dd-folder"}),h=make("DIV",label,{class:"dd-content"});link(p,h);p.querySelectorAll=()=>[];return {p,h}};
 let current=nested();link(journal,root);link(root,rootHead,rootList);link(rootList,current.p);
 const menu=make("DIV"),ul=make("UL"),folder=make("LI","Add Subfolder"),npc=make("LI","Add Character"),handout=make("LI","Add Handout");link(menu,ul);link(ul,folder,npc,handout);menu.visible=false;
 journal.querySelectorAll=q=>q==="li.dd-folder[data-globalfolderid]"?[root,current.p]:[];
 let listener;global.document={addEventListener:(type,f)=>{assert.equal(type,"contextmenu");listener=f},removeEventListener(){},querySelectorAll:q=>q==="#journalfolderroot"?[journal]:q==="div#journalmenu.d20contextmenu"?[menu]:[],elementFromPoint:()=>menu.visible?npc:current.h};
 global.getComputedStyle=e=>({visibility:"visible",display:e.visible?"block":"none"});
 const a={nonce:"fixture",rootId:"root",parentFolderId:"mission",kind:"npc",name:"Test",deadline:Date.now()+30000};
 const replace=(label="Mission")=>{current.p.isConnected=false;current.h.isConnected=false;current=nested(label);link(rootList,current.p)};
 try{delete global.__peruziniNpcCreate11D;
 assert.equal((await controlCreation(a,"menu")).state,"menu_pointer");assert.equal((await controlCreation(a,"menu_pointer")).state,"menu_pointer");
 listener({isTrusted:true,button:2,target:current.h});replace();menu.visible=true;
 assert.equal((await controlCreation(a,"choose")).state,"choose_pointer");replace();
 assert.equal((await controlCreation(a,"choose_pointer")).state,"choose_pointer");assert.equal(global.__peruziniNpcCreate11D.rebinds,2);
 replace("Other");assert.equal((await controlCreation(a,"name")).reason,"ownership_lineage_changed");
 }finally{global.document=old.doc;global.getComputedStyle=old.style;if(old.key===undefined)delete global.__peruziniNpcCreate11D;else global.__peruziniNpcCreate11D=old.key}
});
test("11G4W NPC creation failure captures exact stage and retains lock",async()=>{
 const f=fixture({blockCreate:true,evidence:true}),r=await f.run(cmd);
 assert.equal(r.error,"npc_create_uncertain:create_control_unverified:evidence_captured");assert.equal(f.flight(),true);
 assert.deepEqual(f.evidence.map(x=>[x.stage,x.r.stage]),[["failure","choose"]]);
});

test("11G4Z recovers the exact existing NPC ID without Add Character",async()=>{const f=fixture({partial:{entryId:"new",observedName:"Placeholder",name:spec.name}}),r=await f.run(cmd);assert.equal(r.status,"ok");assert.equal(r.data.stage,"native_journal_creation_observed");assert.equal(r.data.entryId,"new");assert.deepEqual(f.calls,["resume","open_new","name","mode","close"]);assert.equal(f.p.members.length,2);assert.equal(f.partial(),null);assert.equal(f.flight(),false);});
test("11G4Z failed conversion preserves observed ID, and unknown partial blocks new creation",async()=>{const f=fixture({modeBlocked:true}),r=await f.run(cmd);assert.equal(r.status,"error");assert.equal(f.partial().entryId,"new");assert.equal(f.flight(),true);const g=fixture({partial:{entryId:null,name:spec.name}}),x=await g.run(cmd);assert.equal(x.error,"npc_partial_unresolved");assert.deepEqual(g.calls,[]);});

test("11G5A3 recovered NPC uses verified Journal navigation, never reopens on claim timeout",async()=>{
 const f=fixture({partial:{entryId:"new",observedName:"Placeholder",name:spec.name},openFail:true,evidence:true}),r=await f.run(cmd);
 assert.equal(r.error,"npc_create_uncertain:journal_claim_timeout:evidence_captured");assert.deepEqual(f.calls,["resume","open_new"]);assert.equal(f.partial().entryId,"new");assert.equal(f.flight(),true);assert.equal(f.evidence.at(-1).r.stage,"open");
});
test("11G5A3 waits after Edit before naming and captures the exact failing stage",async()=>{
 const f=fixture({partial:{entryId:"new",observedName:"Placeholder",name:spec.name},editGone:true,evidence:true}),r=await f.run(cmd);
 assert.equal(r.error,"npc_create_uncertain:npc_dialog_timeout:evidence_captured");assert.deepEqual(f.calls,["resume","open_new","name","edit"]);assert.deepEqual(f.evidence.map(e=>[e.stage,e.r.stage]),[["after_open","open_settle"],["after_edit","after_edit"],["failure","edit_settle"]]);assert.equal(f.partial().entryId,"new");assert.equal(f.flight(),true);
});
test("11G5A3 native adapter reuses exact opener and bounded claim/settle protocol",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),{controlJournal}=require("../extension/journal-navigator.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},calls=[];let claims=0,settles=0;
 const api={tabs:{get:async()=>({...ctx,active:true})},scripting:{executeScript:async o=>{assert.equal(o.func,controlJournal);const [raw,mode]=o.args,a=JSON.parse(raw);assert.equal(a.characterId,"new");assert.equal(a.characterName,"Placeholder");assert.equal(a.folderId,"mission");calls.push(mode);return [{frameId:0,result:{state:mode==="open"?"dispatched":mode==="claim"?++claims===3?"claimed":"waiting":mode==="settle"?++settles===3?"ready":"waiting":"ready"}}]}}};
 const r=await nativeAdapter({chromeApi:api,journalControl:controlJournal,sleep:async()=>{}}).openJournal(ctx,{parentFolderId:"mission",newId:"new",observedName:"Placeholder",nonce:"op",deadline:Date.now()+30000},async()=>true);
 assert.equal(r.state,"ready");assert.deepEqual(calls,["idle","open","claim","claim","claim","settle","settle","settle","verify"]);
});

test("11G5A5 NPC native naming inserts text and clicks verified save once",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},calls=[];
 const api={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async o=>{const stage=o.args[1];calls.push(stage);return [{frameId:0,result:stage==="name"?{state:"npc_name_bound"}:stage==="npc_name_focus"?{state:"npc_name_ready"}:{state:"npc_name_pointer",x:120,y:220}}]}},debugger:{attach:async()=>calls.push("attach"),detach:async()=>calls.push("detach"),sendCommand:async(_t,m,p)=>{if(m==="Input.insertText"){assert.deepEqual(p,{text:"Final"});calls.push("text")}else{assert.equal(m,"Input.dispatchMouseEvent");assert.equal(p.button,"left");assert.equal(p.x,120);assert.equal(p.y,220);calls.push(p.type)}}}};
 const r=await nativeAdapter({chromeApi:api}).control(ctx,{kind:"npc",newId:"new",observedName:"Placeholder",name:"Final",deadline:Date.now()+30000},"name",async()=>{calls.push("scope");return true});
 assert.equal(r.state,"name_dispatched");assert.deepEqual(calls,["scope","name","attach","scope","npc_name_focus","text","npc_name_pointer","scope","npc_name_commit","mousePressed","mouseReleased","detach"]);
});
test("11G5A5 NPC native naming refuses missing field, changed value, changed pointer and revoked grant",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};
 for(const reason of ["missing","value","pointer","grant","input"]){let texts=0,clicks=0,scopes=0;
 const api={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async o=>{const stage=o.args[1];return [{frameId:0,result:stage==="name"?reason==="missing"?{state:"blocked",reason:"name_control_unverified"}:{state:"npc_name_bound"}:stage==="npc_name_focus"?{state:"npc_name_ready"}:reason==="value"?{state:"blocked",reason:"name_value_unverified"}:{state:"npc_name_pointer",x:reason==="pointer"&&stage==="npc_name_commit"?121:120,y:220}}]}},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async(_t,m)=>{if(m==="Input.insertText"){texts++;if(reason==="input")throw Error("transport")}else clicks++}}};
 const r=await nativeAdapter({chromeApi:api}).control(ctx,{kind:"npc",newId:"new",observedName:"Placeholder",name:"Final",deadline:Date.now()+30000},"name",async()=>++scopes<3||reason!=="grant");assert.equal(r.state,"blocked");assert.equal(texts,reason==="missing"?0:1);assert.equal(clicks,0);
 }
});
test("11G5A5 real character name CSS class, exact old value and save button are bound without touching other text fields",async()=>{
 const {controlCreation}=require("../extension/npc-journal-create.js"),old={doc:global.document,style:global.getComputedStyle,key:global.__peruziniNpcCreate11D};
 const make=(tag,txt="",attrs={})=>({tagName:tag,textContent:txt,children:[],isConnected:true,disabled:false,visible:true,attrs,classList:{contains:k=>(attrs.class||"").split(" ").includes(k)},getAttribute:k=>attrs[k]??null,getClientRects(){return this.visible?[{}]:[]},getBoundingClientRect:()=>({left:0,right:100,top:0,bottom:40}),closest(q){return q===".ui-dialog"?this.parentElement:null},scrollIntoView(){},contains(n){return n===this||this.children.some(c=>c.contains(n))},click(){throw Error("synthetic forbidden")}});
 const journal=make("OL"),root=make("LI","",{"data-globalfolderid":"root",class:"dd-folder"}),head=make("DIV","Peruzini NPC",{class:"dd-content"}),row=make("LI","",{"data-itemid":"new",class:"character"}),label=make("SPAN","Placeholder"),d=make("DIV","",{"data-characterid":"new",class:"ui-dialog"}),input=make("INPUT","",{class:"name",type:"text"}),other=make("INPUT","",{type:"text"}),save=make("BUTTON","Save Changes",{class:"save-button"});
 const link=(p,...children)=>{p.children=children;for(const c of children)c.parentElement=p};link(journal,root);link(root,head,row);link(row,label);link(d,input,other,save);row.closest=q=>q==="[data-globalfolderid]"?root:null;label.closest=q=>q==="[data-itemid]"?row:null;
 journal.querySelectorAll=q=>q==="li.dd-folder[data-globalfolderid]"?[root]:[];root.querySelectorAll=q=>q==="[data-itemid]"?[row]:[];row.querySelectorAll=q=>q===".name"?[label]:[];
 let duplicate=false,foreign=false;d.querySelectorAll=q=>q==='input.name[type="text"]'?(duplicate?[input,other]:[input]):q==="button.save-button"?[save]:[];d.getAttribute=k=>k==="data-characterid"?(foreign?"wrong":"new"):null;
 input.value="Placeholder";other.value="Untouched";input.focus=()=>{global.document.activeElement=input};input.select=()=>{input.selectionStart=0;input.selectionEnd=input.value.length};
 global.document={querySelectorAll:q=>q==="#journalfolderroot"?[journal]:q===".ui-dialog"&&d.visible?[d]:[],elementFromPoint:()=>save};
 global.getComputedStyle=e=>({visibility:"visible",display:e.visible?"block":"none"});
 const a={nonce:"op",rootId:"root",parentFolderId:"root",kind:"npc",name:"Final",observedName:"Placeholder",newId:"new",deadline:Date.now()+30000};
 try{delete global.__peruziniNpcCreate11D;d.visible=false;assert.equal((await controlCreation(a,"resume")).state,"resume_bound");d.visible=true;for(let i=0;i<3;i++)await controlCreation(a,"npc_dialog_ready");
 duplicate=true;assert.equal((await controlCreation(a,"name")).reason,"name_control_ambiguous");duplicate=false;foreign=true;assert.equal((await controlCreation(a,"name")).reason,"new_dialog_unverified");foreign=false;
 input.value="Wrong";assert.equal((await controlCreation(a,"name")).reason,"name_before_mismatch");input.value="Placeholder";
 assert.equal((await controlCreation(a,"name")).state,"npc_name_bound");assert.equal((await controlCreation(a,"npc_name_focus")).state,"npc_name_ready");
 assert.equal((await controlCreation(a,"npc_name_pointer")).reason,"name_value_unverified");input.value="Final";
 assert.deepEqual(await controlCreation(a,"npc_name_pointer"),{state:"npc_name_pointer",x:50,y:20});assert.deepEqual(await controlCreation(a,"npc_name_commit"),{state:"npc_name_pointer",x:50,y:20});assert.equal((await controlCreation(a,"npc_name_commit")).reason,"name_already_attempted");assert.equal(other.value,"Untouched");
 }finally{global.document=old.doc;global.getComputedStyle=old.style;if(old.key===undefined)delete global.__peruziniNpcCreate11D;else global.__peruziniNpcCreate11D=old.key}
});

test("11G5A7 naming refocuses only the authorized active window, refuses failed focus and revoked scope",async()=>{
 const {nativeAdapter}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};
 for(const why of ["ok","inactive","permission","focus","revoked"]){
  let focused=false,focus=0,scope=0,injects=0,sent=0;
  const api={tabs:{get:async()=>({...ctx,active:why!=="inactive"})},windows:{get:async()=>({focused}),update:async(id,p)=>{assert.equal(id,2);assert.deepEqual(p,{focused:true});focus++;focused=why!=="focus"}},permissions:{contains:async()=>why!=="permission"},scripting:{executeScript:async o=>{injects++;assert.equal(focused,true);return [{frameId:0,result:{state:"blocked",reason:"name_control_unverified"}}]}},debugger:{attach:async()=>{throw Error("must not attach")},sendCommand:async()=>{sent++}}};
  const r=await nativeAdapter({chromeApi:api}).control(ctx,{kind:"npc",newId:"new",name:"Final",observedName:"Placeholder",deadline:Date.now()+30000},"name",async()=>++scope<2||why!=="revoked");
  assert.equal(r.reason,{ok:"name_control_unverified",inactive:"name_tab_changed",permission:"name_debugger_permission_missing",focus:"name_window_not_focused",revoked:"name_scope_changed"}[why]);assert.equal(focus,["ok","focus","revoked"].includes(why)?1:0);assert.equal(injects,why==="ok"?1:0);assert.equal(sent,0);
 }
});
test("11G5A7 initial NPC launcher is scoped to exact sheet and refuses ambiguous or obstructed buttons",()=>{
 const {chooseNpcMode}=require("../extension/npc-journal-create.js"),old={document:global.document,style:global.getComputedStyle};
 for(const why of ["ok","duplicate","foreign","blocked","disabled","wrongName","unrelated"]){
  let clicks=0;
  const visible={isConnected:true,getClientRects:()=>[{}]};
  const root={...visible,closest:()=>null,getAttribute:k=>k==="data-characterid"?(why==="foreign"?"other":"new"):null,querySelectorAll:q=>q==="button"?(why==="duplicate"?[button,button2]:[button,other]):q==='[name="attr_character_name"]'?[{value:why==="wrongName"?"Wrong":"Final"}]:[]};
  const button={...visible,textContent:"Create an NPC",disabled:why==="disabled",getAttribute:()=>null,closest:q=>q===".charsheet"?(why==="unrelated"?{}:root):null,scrollIntoView(){},getBoundingClientRect:()=>({left:0,right:100,top:0,bottom:40}),contains:()=>false,click(){clicks++}};
  const button2={...button},other={...button,textContent:"Use the Charactermancer"};
  global.document={querySelectorAll:q=>q===".charsheet"?[root]:[],elementFromPoint:()=>why==="blocked"?other:button};
  global.getComputedStyle=()=>({visibility:"visible",display:"block"});
  try{assert.equal(chooseNpcMode({characterId:"new",characterName:"Final"}),why==="ok");assert.equal(clicks,why==="ok"?1:0)}finally{global.document=old.document;global.getComputedStyle=old.style}
 }
});

test("11G5A9 exact three-choice launcher outside charsheet is diagnosed passively and clicked only under verified identity",()=>{
 const {chooseNpcMode}=require("../extension/npc-journal-create.js"),old={document:global.document,style:global.getComputedStyle,window:global.window};
 for(const why of ["ok","noPrompt","missingPeer","duplicate","obstruction","foreign"]){
  let clicks=0;
  const visible={isConnected:true,getClientRects:()=>[{}]};
  const root={...visible,closest:()=>null,getAttribute:k=>k==="data-characterid"?"new":null,querySelectorAll:q=>q==='[name="attr_character_name"]'?[{value:"Final"}]:[]};
  const make=text=>({...visible,tagName:"BUTTON",textContent:text,getAttribute:()=>null,closest:q=>q===".charsheet"&&why==="foreign"?{}:null,scrollIntoView(){},getBoundingClientRect:()=>({left:0,right:100,top:0,bottom:40}),contains:()=>false,click(){clicks++}});
  const b=make("Create an NPC"),a=make("Use the Charactermancer"),c=make("Edit sheet directly"),duplicate=make("Create an NPC");
  const options=why==="missingPeer"?[a,b]:why==="duplicate"?[a,b,c,duplicate]:[a,b,c];
  const g={tagName:"DIV",textContent:why==="noPrompt"?"Other dialog":"How do you want to create this character? Use the Charactermancer Create an NPC Edit sheet directly",contains:e=>options.includes(e)};
  for(const e of options)e.parentElement=g;
  global.window={name:"frame"};
  global.document={body:{},documentElement:{},querySelectorAll:q=>q===".charsheet"?[root]:q===".mancer_confirm"?[]:options,elementFromPoint:()=>why==="obstruction"?a:b};
  global.getComputedStyle=()=>({visibility:"visible",display:"block"});
  try{const d=chooseNpcMode({characterId:"new",characterName:"Final",frameId:4,frameName:"frame",sheetMode:"pc"},true);assert.equal(d.state,"npc_mode_diagnostic_observed");assert.equal(clicks,0);assert.equal(d.controls.find(x=>x.label==="create an npc").insideSheet,false);assert.equal(chooseNpcMode({characterId:"new",characterName:"Final"}),why==="ok");assert.equal(clicks,why==="ok"?1:0)}finally{global.document=old.document;global.getComputedStyle=old.style;global.window=old.window}
 }
});

test("11G5A11 observed non-semantic mancer_confirm uses rendered label, exact group and bound pointer",()=>{
 const {chooseNpcMode}=require("../extension/npc-journal-create.js"),old={document:global.document,style:global.getComputedStyle,window:global.window,key:global.__peruziniMancerMode11G5A11};
 for(const why of ["ok","duplicate","foreignForm","obstructed","changed"]){
  const vis={isConnected:true,getClientRects:()=>[{}]},root={...vis,closest:()=>null,getAttribute:k=>k==="data-characterid"?"new":null,querySelectorAll:q=>q==='[name="attr_character_name"]'?[{value:"Final"}]:[]};
  const form={contains:e=>e===root&&why!=="foreignForm"};
  const make=(label,inner=label)=>({...vis,tagName:"DIV",textContent:label,innerText:inner,getAttribute:()=>null,closest:()=>null,contains:()=>false,getBoundingClientRect:()=>({left:100,right:180,top:50,bottom:90}),click(){throw Error("synthetic forbidden")}});
  let b=make("Create anNPC","Create an\nNPC");const a=make("Use the Charactermancer"),c=make("Edit sheet directly"),dup=make("Create an NPC");
  const p={...vis,innerText:"How do you want to create this character? Use the Charactermancer Create an NPC Edit sheet directly",closest:q=>q===".sheetform"?form:null,querySelectorAll:()=>why==="duplicate"?[b,a,c,dup]:[b,a,c]};
  global.window={name:"frame",innerWidth:800,innerHeight:600};
  global.document={querySelectorAll:q=>q===".charsheet"?[root]:q===".mancer_confirm"?[p]:[],elementFromPoint:()=>why==="obstructed"?a:b};global.getComputedStyle=()=>({visibility:"visible",display:"block"});
  const i={characterId:"new",characterName:"Final",frameName:"frame",frameId:4,sheetMode:"pc"};
  try{delete global.__peruziniMancerMode11G5A11;const diag=chooseNpcMode(i,true);assert.equal(diag.state,["duplicate","foreignForm"].includes(why)?"npc_mode_diagnostic_blocked":"npc_mode_diagnostic_observed");const ptr=chooseNpcMode(i,false,"pointer");assert.equal(ptr.state,["ok","changed"].includes(why)?"mancer_pointer":"blocked");if(why==="changed")b=make("Create an NPC");if(why==="ok"||why==="changed")assert.equal(chooseNpcMode(i,false,"commit").state,why==="ok"?"mancer_pointer":"blocked");assert.equal(chooseNpcMode(i),false)}finally{global.document=old.document;global.getComputedStyle=old.style;global.window=old.window;if(old.key===undefined)delete global.__peruziniMancerMode11G5A11;else global.__peruziniMancerMode11G5A11=old.key}
 }
});
test("11G5A11 native frame mapping refuses wrong frame, foreign ID, overlap or scaling",()=>{
 const {modeFramePointer}=require("../extension/npc-journal-create.js"),old={document:global.document,style:global.getComputedStyle};
 for(const why of ["ok","wrongFrame","foreign","blocked","scaled"]){
 const vis={isConnected:true,getClientRects:()=>[{}]},d={...vis,getAttribute:k=>k==="data-characterid"?(why==="foreign"?"other":"new"):null,querySelectorAll:q=>q==="iframe"?[f]:[]};
 const f={...vis,getAttribute:k=>k==="name"?(why==="wrongFrame"?"wrong":"frame"):null,closest:()=>d,getBoundingClientRect:()=>({left:30,top:40,width:why==="scaled"?900:800,height:600}),offsetWidth:800,offsetHeight:600,clientWidth:800,clientHeight:600,clientLeft:0,clientTop:0};
 global.document={querySelectorAll:()=>[d],elementFromPoint:()=>why==="blocked"?d:f};global.getComputedStyle=()=>({visibility:"visible",display:"block"});
 try{assert.deepEqual(modeFramePointer({characterId:"new",frameName:"frame"},{x:140,y:70,width:800,height:600}),why==="ok"?{x:170,y:110}:null)}finally{global.document=old.document;global.getComputedStyle=old.style}
 }
});
test("11G5A11 mode adapter sends one native press/release and refuses changed pointer or scope",async()=>{
 const {nativeAdapter,chooseNpcMode,modeFramePointer}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},i={characterId:"new",characterName:"Final",frameName:"frame",frameId:4,sheetMode:"pc"};
 for(const why of ["ok","pointer","scope"]){
 let guards=0,events=[],attach=0;
 const reader={scan:async()=>({resolved:{identity:i}})},identity={targetMatches:()=>true};
 const api={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async o=>[{frameId:o.target.frameIds[0],result:o.func===chooseNpcMode?{state:"mancer_pointer",x:why==="pointer"&&o.args[2]==="commit"?141:140,y:70,width:800,height:600,stable:true}:o.func===modeFramePointer?{state:"ready",x:170,y:110}:null}]},debugger:{attach:async()=>attach++,detach:async()=>{},sendCommand:async(_t,m,p)=>{assert.equal(m,"Input.dispatchMouseEvent");assert.equal(p.x,170);assert.equal(p.y,110);events.push(p.type)}}};
 const r=await nativeAdapter({chromeApi:api,reader,identity,sleep:async()=>{}}).mode(ctx,i,async()=>{guards++;return !attach||why!=="scope"},Date.now()+30000);
 assert.equal(why==="ok"?r:r.reason,why==="ok"?true:why==="pointer"?"mode_pointer_changed":"mode_scope_after_attach");assert.equal(attach,1);assert.deepEqual(events,why==="ok"?["mousePressed","mouseReleased"]:[]);
 }
});

test("11G5A13 passive frame mapping identifies viewport mismatch separately from scaling and hit",()=>{const {modeFramePointer}=require("../extension/npc-journal-create.js"),old={document:global.document,style:global.getComputedStyle};const vis={isConnected:true,getClientRects:()=>[{}]},d={...vis,getAttribute:k=>k==="data-characterid"?"new":null,querySelectorAll:q=>q==="iframe"?[f]:[]};const f={...vis,getAttribute:()=> "frame",closest:()=>d,getBoundingClientRect:()=>({left:30,top:40,width:800,height:600}),offsetWidth:800,offsetHeight:600,clientWidth:800,clientHeight:600,clientLeft:0,clientTop:0};global.document={querySelectorAll:()=>[d],elementFromPoint:()=>f};global.getComputedStyle=()=>({visibility:"visible",display:"block"});try{const i={characterId:"new",frameName:"frame"};assert.equal(modeFramePointer(i,{x:140,y:70,width:785,height:600},true).reason,"mode_viewport_mismatch");assert.equal(modeFramePointer(i,{x:140,y:70,width:800,height:600},true).state,"ready")}finally{global.document=old.document;global.getComputedStyle=old.style}});

test("11G5A15 settling tolerates delayed UI, requires three consecutive exact samples, and never replays input",async()=>{
 const {nativeAdapter,chooseNpcMode,modeFramePointer}=require("../extension/npc-journal-create.js"),ctx={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},i={characterId:"new",characterName:"Final",frameName:"frame",frameId:4,sheetMode:"pc"};
 for(const scenario of ["late","unstable","obstruction","scope","hard","uncertain"]){
  let samples=0,waits=0,attaches=0,events=[];
  const api={tabs:{get:async()=>({...ctx,active:true})},windows:{get:async()=>({focused:true})},permissions:{contains:async()=>true},scripting:{executeScript:async o=>{
   let result;
   if(o.func===chooseNpcMode){
    if(o.args[2]==="sample"){
     samples++;
     result=scenario==="hard"?{state:"blocked",reason:"mancer_form_unverified"}:scenario==="late"&&samples<3?{state:"blocked",reason:"mancer_pointer_unverified"}:{state:"mancer_pointer",x:140,y:70,width:800,height:600,stable:scenario!=="unstable"&&samples!==4};
    }else result={state:"mancer_pointer",x:140,y:70,width:800,height:600};
   }else if(o.func===modeFramePointer)result=scenario==="obstruction"?{state:"blocked",reason:"mode_top_hit_mismatch"}:{state:"ready",x:170,y:110};
   return [{frameId:o.target.frameIds[0],result}];
  }},debugger:{attach:async()=>attaches++,detach:async()=>{},sendCommand:async(_t,m,p)=>{events.push(p.type);if(scenario==="uncertain")throw Error("uncertain")}}};
  const r=await nativeAdapter({chromeApi:api,reader:{scan:async()=>({resolved:{identity:i}})},identity:{targetMatches:()=>true},sleep:async ms=>{assert.equal(ms,250);waits++}}).mode(ctx,i,async()=>scenario!=="scope"||samples<2,Date.now()+30000);
  if(scenario==="late"){assert.equal(r,true);assert.equal(samples,6);assert.equal(waits,5);assert.equal(attaches,1);assert.deepEqual(events,["mousePressed","mouseReleased"])}
  else if(scenario==="uncertain"){assert.equal(r.reason,"mode_press_uncertain");assert.equal(attaches,1);assert.deepEqual(events,["mousePressed"])}
  else {assert.equal(r.reason,scenario==="hard"?"mancer_form_unverified":scenario==="scope"?"mode_settle_scope":scenario==="obstruction"?"mode_settle_timeout_mode_top_hit_mismatch":"mode_settle_timeout_mode_pointer_not_stable");assert.equal(attaches,0);assert.deepEqual(events,[])}
 }
});
