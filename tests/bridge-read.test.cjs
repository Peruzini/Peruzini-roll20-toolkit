const {test}=require("node:test"),assert=require("node:assert/strict");
const {createReader,validCommand}=require("../extension/bridge-read.js");
const now=1000000,target={campaignId:"fixture-game",characterId:"fixture-character"},command={version:"r20-bridge-1",requestId:"12345678-abcd-1234-abcd-123456789abc",type:"read_open_sheet",target,issuedAt:now,expiresAt:now+60000};
const snapshot={schemaVersion:"0.3.0",identity:target,coverage:{status:"partial"},sections:{},repeated:{}};
function setup({enabled=true,count=1,match=true,changed=false}={}){
 let reads=0;const tab={id:1,windowId:2,url:"https://app.roll20.net/editor/"};
 const chromeApi={permissions:{contains:async()=>true},tabs:{query:async()=>Array.from({length:count},()=>tab),get:async()=>changed?{...tab,url:"https://app.roll20.net/"}:tab}};
 const reader={scan:async()=>({resolved:{candidateCount:1}}),read:async()=>{reads++;return snapshot}};
 return {read:createReader({chromeApi,reader,identity:{targetMatches:()=>match},clock:()=>now,enabled:async()=>enabled}),reads:()=>reads};
}
test("remote reader requires explicit enable and exact identity",async()=>{
 for(const args of [{enabled:false},{count:0},{count:2},{match:false},{changed:true}]){
  const s=setup(args);assert.notEqual((await s.read(command)).status,"ok");assert.equal(s.reads(),0);
 }
 const s=setup();assert.deepEqual((await s.read(command)).data,snapshot);
});
test("rejects writes, extra keys and expired commands before access",async()=>{
 const s=setup();for(const c of [{...command,type:"write"},{...command,script:"x"},{...command,expiresAt:now}]){assert.equal(validCommand(c,now),false);await assert.rejects(()=>s.read(c));}assert.equal(s.reads(),0);
});
test("expiry preserves terminal metadata, while device revocation removes stale queue data",async()=>{
 const {pruneCommand}=await import("../site/command-channel.mjs");
 const state={device:{id:"a",expiresAt:now+120000},command:{deviceId:"a",phase:"queued",command}};
 assert.equal(pruneCommand(state,now).commands[0],state.command);
 assert.equal(pruneCommand(state,now+60000).commands[0].phase,"expired_unclaimed");
 assert.deepEqual(pruneCommand({...state,device:{id:"b",expiresAt:now+120000}},now).commands,[]);
 const complete={...state,command:{...state.command,phase:"completed",retainUntil:now+1000,result:{data:snapshot}}};
 assert.deepEqual(pruneCommand(complete,now+1000).commands,[]);
});

test("reader forwards selection and rejects a reader that ignores it",async()=>{
 const selection={section:"spell-2",fields:["spellname"]};
 const tab={id:1,windowId:2,url:"https://app.roll20.net/editor/"};
 const chromeApi={permissions:{contains:async()=>true},tabs:{query:async()=>[tab],get:async()=>tab}};
 let scope;
 const data={...snapshot,coverage:{status:"partial",selection,scalarConflicts:[],rowConflicts:[]},sections:{},repeated:{spells:{status:"not-observed",rows:[]}}};
 const build=returned=>createReader({chromeApi,reader:{scan:async()=>({resolved:{candidateCount:1}}),read:async(_id,_first,_check,s)=>{scope=s;return returned}},identity:{targetMatches:()=>true},clock:()=>now,enabled:async()=>true});
 assert.equal(validCommand({...command,selection},now),true);
 assert.equal((await build(data)({...command,selection})).status,"ok");
 assert.deepEqual(scope,selection);
 assert.equal((await build(snapshot)({...command,selection})).status,"error");
 assert.equal(validCommand({...command,selection:{section:"abilities",rowId:"x"}},now),false);
 assert.equal(validCommand({...command,selection:{section:"spell-2",fields:["session_token"]}},now),false);
});
