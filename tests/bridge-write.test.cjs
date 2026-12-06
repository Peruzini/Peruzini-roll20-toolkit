const {test}=require("node:test"),assert=require("node:assert/strict");
const {createWriter,validCommand,selectRow}=require("../extension/bridge-write.js");
const now=1000000,target={campaignId:"fixture-game",characterId:"fixture-character"},rowId="fixture-backpack",identity={...target,frameId:7,frameName:"sheet-frame",characterName:"Fixture"};
const cmd={version:"r20-bridge-1",requestId:"12345678-abcd-1234-abcd-123456789abc",type:"fill_backpack_weight",target,rowId,issuedAt:now,expiresAt:now+60000};
const backpack={rowId,sourceSection:"inventory",fields:{itemname:"Mochila",itemweight:""},conflicts:[]};
const snapshot=rows=>({schemaVersion:"0.3.0",identity,coverage:{status:"partial"},repeated:{equipment:{rows}}});
function setup(){
 let time=now,rows=[structuredClone(backpack)],writes=0,allowed=true,applyStatus="dom_updated";
 const db={},tab={id:10,windowId:20,url:"https://app.roll20.net/editor/"};
 const chromeApi={storage:{session:{async get(k){return {[k]:db[k]}},async set(o){Object.assign(db,o)},async remove(k){delete db[k]}}},permissions:{contains:async()=>allowed},tabs:{query:async()=>[tab],get:async()=>tab},scripting:{executeScript:async({args})=>{if(args[2]==="apply")writes++;return [{frameId:7,result:{status:args[2]==="probe"?"ready":applyStatus}}]}}};
 const reader={scan:async()=>({resolved:{identity}}),read:async()=>snapshot(rows)};
 const writer=createWriter({chromeApi,reader,identity:{targetMatches:(r,t)=>r.identity.campaignId===t.campaignId&&r.identity.characterId===t.characterId},enabled:async()=>allowed,clock:()=>time});
 return {writer,writes:()=>writes,setRows:r=>rows=r,setTime:t=>time=t,deny:()=>allowed=false,uncertain:()=>applyStatus="uncertain"};
}
test("only one conflict-free empty backpack row can be armed",()=>{
 assert.equal(selectRow(snapshot([backpack])),rowId);
 for(const rows of [[],[backpack,backpack],[{...backpack,fields:{...backpack.fields,itemweight:"1"}}],[{...backpack,conflicts:["itemweight"]}]])assert.throws(()=>selectRow(snapshot(rows)));
});
test("reject extra values, arbitrary command types and expiry",()=>{
 assert.equal(validCommand(cmd,now),true);
 for(const c of [{...cmd,value:10},{...cmd,type:"write"},{...cmd,expiresAt:now}])assert.equal(validCommand(c,now),false);
});
test("explicit local one-time grant and precise target are required",async()=>{
 const s=setup();assert.equal((await s.writer.execute(cmd)).status,"error");
 assert.equal((await s.writer.arm()).state,"write_armed");
 assert.equal((await s.writer.execute({...cmd,rowId:"other"})).status,"error");
 assert.equal(s.writes(),0);
 const r=await s.writer.execute(cmd);assert.equal(r.status,"ok");assert.equal(r.data.after,"5");assert.equal(r.data.persistenceConfirmed,false);
 assert.equal((await s.writer.execute(cmd)).status,"error");assert.equal(s.writes(),1);
});
test("changed weight and cancellation prevent mutation",async()=>{
 const s=setup();await s.writer.arm();s.setRows([{...backpack,fields:{...backpack.fields,itemweight:"2"}}]);
 assert.equal((await s.writer.execute(cmd)).status,"error");assert.equal(s.writes(),0);
 s.setRows([backpack]);await s.writer.arm();await s.writer.clear();assert.equal((await s.writer.execute(cmd)).status,"error");assert.equal(s.writes(),0);
});
test("uncertain write consumes grant, never retries",async()=>{
 const s=setup();await s.writer.arm();s.uncertain();const r=await s.writer.execute(cmd);assert.equal(r.error,"write_uncertain_read_before_retry");assert.equal((await s.writer.execute(cmd)).status,"error");assert.equal(s.writes(),1);
});
test("permission loss blocks mutation",async()=>{const s=setup();await s.writer.arm();s.deny();assert.equal((await s.writer.execute(cmd)).status,"error");assert.equal(s.writes(),0);});
