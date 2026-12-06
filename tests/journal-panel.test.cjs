"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"../extension/bridge-panel.js"),"utf8");
async function setup(count){
 const nodes=new Map(),calls=[];
 const make=tag=>({tag,disabled:false,checked:false,textContent:"",value:"",children:[],listeners:{},addEventListener(k,f){this.listeners[k]=f},append(...a){this.children.push(...a)},replaceChildren(){this.children=[]},async click(){if(!this.disabled)await this.listeners.click?.()},change(v){if(this.disabled)return;this.checked=v;this.listeners.change?.()}});
 for(const id of ["bridgeStatus","bridgeCode","bridgePair","bridgeRefresh","bridgeDisconnect","bridgeReadEnable","bridgeReadDisable","bridgeWriteArm","bridgeWriteCancel","bridgeJournalPreview","bridgeJournalOutput","bridgeJournalList","bridgeJournalApprove","bridgeJournalAdopt","bridgeJournalCancel","bridgeJournalRecover","bridgeJournalStatus","bridgeSite"])nodes.set(id,make("button"));
 const members=Array.from({length:count},(_,i)=>({characterId:"npc-"+i,characterName:"NPC "+i}));
 const ctx={document:{getElementById:id=>nodes.get(id),createElement:make,createTextNode:s=>s},PeruziniBridgeOrigin:"https://fixture.chatgpt.site",chrome:{runtime:{sendMessage:async m=>{calls.push(m);if(m.action==="bridge_journal_preview")return {state:"journal_preview",folderName:"Peruzini NPC",missionFolderName:"A Maldição de Porto Alvor",members};if(m.action==="bridge_journal_approve")return {state:"journal_approved",count:m.selected.length,expiresAt:Date.now()+60000};return {state:"connected"}}}},Date,confirm:()=>false};
 vm.runInNewContext(source,ctx);
 await nodes.get("bridgeJournalPreview").click();
 return {nodes,calls,members,boxes:()=>nodes.get("bridgeJournalList").children.map(l=>l.children[0]),approve:nodes.get("bridgeJournalApprove")};
}
test("10D6 selection uses direct live checkbox references, displays count and sends exactly explicit selected IDs",async()=>{
 const f=await setup(14),boxes=f.boxes();
 assert.equal(f.approve.disabled,true);assert.match(f.approve.textContent,/0\/12/);
 boxes[2].change(true);boxes[4].change(true);boxes[9].change(true);
 assert.equal(f.approve.disabled,false);assert.match(f.approve.textContent,/3\/12/);
 await f.approve.click();const msg=f.calls.find(x=>x.action==="bridge_journal_approve");
 assert.deepEqual(JSON.parse(JSON.stringify(msg.selected)),[f.members[2],f.members[4],f.members[9]]);
 assert.match(f.nodes.get("bridgeJournalOutput").textContent,/Lote autorizado: 3 fichas/);
});
test("10D6 zero and more than twelve disable approval, reinventory clears selections",async()=>{
 const f=await setup(14);for(const b of f.boxes().slice(0,13))b.change(true);
 assert.match(f.approve.textContent,/13\/12/);assert.equal(f.approve.disabled,true);
 await f.approve.click();assert.equal(f.calls.some(x=>x.action==="bridge_journal_approve"),false);
 f.boxes()[0].change(false);assert.equal(f.approve.disabled,false);assert.match(f.approve.textContent,/12\/12/);
 await f.nodes.get("bridgeJournalPreview").click();assert.equal(f.approve.disabled,true);assert.match(f.approve.textContent,/0\/12/);assert.ok(f.boxes().every(b=>!b.checked));
});


test("10G4F4 adoption button enables only for one selected NPC and sends explicit flag",async()=>{
 const f=await setup(3),b=f.nodes.get("bridgeJournalAdopt");
 assert.equal(b.disabled,true);f.boxes()[0].change(true);assert.equal(b.disabled,false);
 f.boxes()[1].change(true);assert.equal(b.disabled,true);f.boxes()[1].change(false);await b.click();
 const msg=f.calls.find(x=>x.action==="bridge_journal_approve");assert.equal(msg.adoptOpen,true);assert.deepEqual(JSON.parse(JSON.stringify(msg.selected)),[f.members[0]]);
});
