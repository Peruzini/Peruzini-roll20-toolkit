const test=require("node:test"),assert=require("node:assert/strict");
const {sheetMode,classify}=require("../extension/detector.js");
const {assemble}=require("../extension/exporter.js");
const selection=require("../extension/read-selection.js");
const contract=require("../extension/batch-contract.js");
const {resolve}=require("../extension/identity.js");
const target={campaignId:"fixture-game",characterId:"fixture-npc",characterName:"Fixture NPC"};
const resolved={status:"identified-candidate",identity:{...target,sheetMode:"npc"}};
const f=(name,value,section=null,rowId=null)=>({name:"attr_"+name,value,section,rowId,control:{tag:"INPUT",type:"text",visible:true,editable:true}});
const snapshot={characterIds:[target.characterId],characterNames:[target.characterName],sheetMode:"npc",fields:[f("npc","1"),f("npc_ac","12"),f("ac","10"),f("npc_speed","40 ft"),f("hp_max","25"),f("npc_name","Fixture NPC"),f("strength","14"),f("name","Tentacle","npcaction","row-a"),f("attack_damage","1d6+2","npcaction","row-a"),f("name","Trait","npctrait","row-b"),f("atkname","Hidden PC attack","attack","row-c")]};
test("09B explicit mode marker and ambiguity fail closed",()=>{
 const marker=(value,type="hidden",checked=false)=>({name:"attr_npc",type,value,checked});
 assert.equal(sheetMode([marker("1")]),"npc");assert.equal(sheetMode([marker("0")]),"pc");assert.equal(sheetMode([marker("1","checkbox",false)]),"pc");assert.equal(sheetMode([marker("1"),marker("0")]),"ambiguous");assert.equal(sheetMode([]),"legacy");
 const names=["attr_character_name","attr_strength","attr_dexterity","attr_constitution","attr_intelligence","attr_wisdom","attr_charisma","attr_npc_ac"];
 assert.equal(classify({names,sheetMode:"npc"}).status,"classic-candidate");assert.equal(classify({names,sheetMode:"ambiguous"}).status,"unknown");
 const reports=[{frameId:0,report:{campaignIds:[target.campaignId],classicCampaignMarker:true,candidates:[{characterIds:[target.characterId],characterNames:[target.characterName],sheetMode:"npc"}]}}];
 assert.equal(resolve(reports).identity.sheetMode,"npc");reports[0].report.candidates[0].sheetMode="ambiguous";assert.equal(resolve(reports).status,"unknown");
});
test("09B NPC export isolates hidden PC data, mode and diagnostics",()=>{
 const data=assemble(snapshot,resolved);
 assert.equal(data.coverage.sheetMode,"npc");assert.equal(data.sections.npcCombat.npc_ac,"12");assert.equal(data.sections.npcCombat.hp_max,"25");assert.equal(data.sections.npcAbilities.strength,"14");assert.equal(data.sections.combat,undefined);assert.equal(data.repeated.npcActions.rows[0].fields.name,"Tentacle");assert.equal(data.repeated.npcTraits.rows[0].fields.name,"Trait");assert.equal(data.repeated.attacks,undefined);assert.ok(!JSON.stringify(data).includes("Hidden PC attack"));
 assert.throws(()=>assemble({...snapshot,sheetMode:"pc"},resolved));
 assert.throws(()=>assemble(snapshot,resolved,{section:"combat"}));
 assert.throws(()=>assemble({...snapshot,sheetMode:"pc"},{...resolved,identity:{...target,sheetMode:"pc"}},{section:"npcCombat"}));
});
test("09B scoped NPC read and contract parity",async()=>{
 const server=await import("../site/read-selection.mjs"),batch=await import("../site/batch-contract.mjs"),edit=await import("../site/edit-contract.mjs");
 const sel={section:"npcCombat",fields:["npc_ac"]};const data=assemble(snapshot,resolved,sel);assert.deepEqual(data.sections,{npcCombat:{npc_ac:"12"}});assert.equal(data.coverage.npcControls.length,1);assert.ok(selection.validSelectedData(data,sel));assert.ok(server.validSelectedData(data,sel));
 const row={section:"npcaction",rowId:"row-a",fields:["name","attack_damage"]};const selected=assemble(snapshot,resolved,row);assert.equal(selected.repeated.npcActions.rows.length,1);assert.ok(server.validSelectedData(selected,row));
 const rows=[{section:"npcaction",fields:{name:"Tentacle",attack_damage:"1d6+2"}},{section:"npctrait",fields:{name:"Amphibious",description:"Fixture"}}];assert.ok(contract.validBatch(rows));assert.ok(batch.validBatch(rows));assert.equal(batch.validBatch([{section:"npcaction",fields:{name:"X",rollbase:"forbidden"}}]),false);
 assert.equal(edit.validEdits([{section:null,rowId:null,field:"npc",before:"0",after:"1"}]),false);
});

test("09E3D diagnostic native row IDs remain distinct from observed field records",async()=>{
 const sel={section:"npcaction",rowId:"missing-row"},native=[{section:"npcaction",visible:true,count:1,truncated:false,rows:[{rowId:"missing-row",visible:true,controls:[]}]}];
 const d=assemble({...snapshot,npcNativeRows:native},resolved,sel);
 assert.deepEqual(d.coverage.npcNativeRows,native);assert.equal(d.repeated.npcActions.status,"not-observed");
 const server=await import("../site/read-selection.mjs");assert.ok(server.validSelectedData(d,sel));
});
