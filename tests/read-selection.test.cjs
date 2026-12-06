const test=require("node:test"),assert=require("node:assert/strict");
const extension=require("../extension/read-selection.js");
test("server and extension use equivalent selection validation",async()=>{
 const server=await import("../site/read-selection.mjs");
 const samples=[{section:"spell-2"},{section:"spell-cantrip",rowId:"-abc",fields:["spellname","spellprepared"]},{section:"combat",fields:["hp"]},{section:"combat",rowId:"abc"},{section:"constructor"},{section:"spell-10"},{section:"spell-2",fields:[]},{section:"spell-2",fields:["password"]},{section:"spell-2",fields:["spellname","spellname"]},{section:"spell-2",extra:true},null];
 assert.deepEqual(samples.map(server.validSelection),[true,true,true,false,false,false,false,false,false,false,false]);
 assert.deepEqual(samples.map(server.validSelection),samples.map(extension.validSelection));
});
