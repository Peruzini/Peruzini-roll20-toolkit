const test=require("node:test"),assert=require("node:assert/strict");
const {createCreator,validSpec}=require("../extension/npc-journal-create.js");
const target={campaignId:"21274538",characterId:"npc-journal-create"},spec={kind:"npc",parentFolderId:"mission",name:"Capitão"};
const cmd={version:"r20-bridge-1",requestId:"operation",target,expiresAt:2000,createSpec:spec};
function fixture(opts={}){
 const p={folders:[{folderId:"root",folderName:"Peruzini NPC",parentFolderId:null},{folderId:"mission",folderName:"Missão",parentFolderId:"root"}],members:[{characterId:"old",characterName:"Antigo",folderId:"mission"}]},calls=[];
 if(opts.duplicate)p.members[0].characterName="CAPITÃO";
 const context={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"};
 let flight=false,revoked=false,mode=opts.alreadyNpc?"npc":"pc",dialog="none",newId="new",name="Placeholder";
 const snap=()=>JSON.parse(JSON.stringify(p));
 const policy={prepareCreation:async()=>opts.noGrant?null:{preview:snap(),rootId:"root",context},beginCreation:async()=>{if(flight)return false;flight=true;return true},creationSnapshot:async()=>revoked?null:snap(),clearFlight:async()=>{flight=false}};
 const add=(kind,n)=>{if(kind==="folder")p.folders.push({folderId:newId,folderName:n,parentFolderId:"mission"});else{p.members.push({characterId:newId,characterName:n,folderId:"mission"});dialog="owned"}};
 const adapter={control:async(ctx,a,s)=>{
  calls.push(s);assert.equal(a.parentFolderId,"mission");assert.equal(ctx,context);
  if(s==="menu")return {state:"menu_requested"};
  if(s==="choose"){
   if(opts.blockCreate)return {state:"blocked",reason:"create_control_unverified"};
   if(a.kind==="npc"||!opts.folderDialog)add(a.kind,opts.correctName?a.name:name);
   if(opts.multiple)p.members.push({characterId:"foreign",characterName:"Other",folderId:"mission"});
   if(opts.revoke)revoked=true;
   return {state:"create_dispatched"};
  }
  if(s==="name"){if(a.newId===null){assert.equal(a.kind,"folder");add("folder",a.name);}else{assert.equal(a.newId,newId);const e=a.kind==="folder"?p.folders.find(x=>x.folderId===newId):p.members.find(x=>x.characterId===newId);e[a.kind==="folder"?"folderName":"characterName"]=a.name;}name=a.name;return {state:"name_dispatched"};}
  if(s==="close"){assert.equal(a.newId,newId);dialog="none";return {state:"close_dispatched"};}
  if(s==="sheet")return {state:"sheet_dispatched"};
  throw Error("unexpected_step");
 },dialog:async()=>dialog,identity:async(_c,id,n)=>{assert.equal(id,newId);return name===n?{characterId:id,characterName:n,sheetMode:mode,frameId:4,frameName:"new-frame"}:null},mode:async(_c,i)=>{calls.push("mode");assert.equal(i.characterId,newId);if(opts.modeBlocked)return false;mode="npc";return true},release:async()=>true};
 return {run:createCreator({policy,adapter,clock:()=>1000,sleep:async()=>{}}),calls,flight:()=>flight,p};
}
test("11D validates kind, exact parent and bounded name",()=>{assert.ok(validSpec(spec));for(const q of [{...spec,kind:"pc"},{...spec,name:" x "},{...spec,parentFolderId:"../other"},{...spec,extra:true}])assert.equal(validSpec(q),false);});
test("11D creation uses fresh ID only and verifies NPC mode before successful close",async()=>{const f=fixture(),r=await f.run(cmd);assert.equal(r.status,"ok");assert.deepEqual(r.data,{stage:"native_journal_creation_observed",kind:"npc",parentFolderId:"mission",entryId:"new",name:"Capitão",npcModeConfirmed:true,persistenceConfirmed:false});assert.deepEqual(f.calls,["menu","choose","name","mode","close"]);assert.equal(f.p.members[0].characterName,"Antigo");assert.equal(f.flight(),false);});
test("11D folder creation supports explicit name dialog and freshly observed ID",async()=>{for(const folderDialog of [true,false]){const f=fixture({folderDialog}),r=await f.run({...cmd,createSpec:{...spec,kind:"folder",name:"Nova missão"}});assert.equal(r.status,"ok");assert.equal(r.data.kind,"folder");assert.equal(r.data.npcModeConfirmed,false);assert.equal(r.data.entryId,"new");assert.equal(f.flight(),false);}});
test("11D missing grant or duplicate name never clicks or creates",async()=>{for(const opts of [{noGrant:true},{duplicate:true}]){const f=fixture(opts),r=await f.run(cmd);assert.equal(r.status,"error");assert.deepEqual(f.calls,[]);assert.equal(f.flight(),false);}});
test("11D revocation, unknown creation control, multiple new IDs and unverified NPC mode never report success or retry",async()=>{for(const opts of [{revoke:true},{blockCreate:true},{multiple:true},{modeBlocked:true}]){const f=fixture(opts),r=await f.run(cmd);assert.equal(r.status,"error");assert.match(r.error,/^npc_create_uncertain:/);assert.equal(f.calls.filter(x=>x==="choose").length,1);assert.ok(!f.calls.includes("close"));assert.equal(f.flight(),true);}});
