const test=require("node:test");
const assert=require("node:assert/strict");
const {assemble}=require("../extension/exporter.js");
const resolved={"status":"identified-candidate","identity":{"campaignId":"game-test","characterId":"char-test","characterName":"Synthetic hero"}};
const base={"characterIds":["char-test"],"characterNames":["Synthetic hero"],"fields":[{"name":"attr_strength","value":"0"},{"name":"attr_gp","value":"13"},{"name":"attr_backstory","value":"Synthetic story"},{"section":"inventory","rowId":"row-a","name":"attr_itemname","value":"Rapier"},{"section":"inventory","rowId":"row-b","name":"attr_itemname","value":"Rapier"},{"section":"spell-cantrip","rowId":"row-c","name":"attr_spellname","value":"Test spell"}]};
test("zero preserved",()=>assert.ok((()=>assemble(base,resolved).sections.abilities.strength==="0")()));
test("missing field null",()=>assert.ok((()=>assemble(base,resolved).sections.abilities.dexterity===null)()));
test("currency mapped",()=>assert.ok((()=>assemble(base,resolved).sections.currency.gp==="13")()));
test("biography mapped",()=>assert.ok((()=>assemble(base,resolved).sections.biography.backstory==="Synthetic story")()));
test("same name different rows retained",()=>assert.ok((()=>assemble(base,resolved).repeated.equipment.rows.length===2)()));
test("spell level section retained",()=>assert.ok((()=>assemble(base,resolved).repeated.spells.rows[0].sourceSection==="spell-cantrip")()));
test("unobserved section distinguished",()=>assert.ok((()=>assemble(base,resolved).repeated.attacks.status==="not-observed")()));
test("conflict null",()=>assert.ok((()=>assemble({...base,fields:[...base.fields,{name:"attr_strength",value:"8"}]},resolved).sections.abilities.strength===null)()));
test("wrong target rejected",()=>assert.ok((()=>{try{assemble({...base,characterIds:["other"]},resolved);return false}catch{return true}})()));
test("unknown target rejected",()=>assert.ok((()=>{try{assemble(base,{status:"unknown"});return false}catch{return true}})()));

test("select one spell level, row and field without unrelated values",()=>{
 const selection={section:"spell-2",rowId:"row-d",fields:["spellname","spellprepared"]};
 const snapshot={...base,fields:[...base.fields,{section:"spell-2",rowId:"row-d",name:"attr_spellname",value:"Aid"},{section:"spell-2",rowId:"row-d",name:"attr_spelldescription",value:"excluded"},{section:"spell-2",rowId:"row-e",name:"attr_spellname",value:"Silence"},{section:"spell-1",rowId:"row-f",name:"attr_spellname",value:"Bless"},{section:"spell-2",rowId:"row-d",name:"attr_spellprepared",value:{checked:false,value:"1"}}]};
 const data=assemble(snapshot,resolved,selection);
 assert.deepEqual(Object.keys(data.sections),[]);
 assert.deepEqual(Object.keys(data.repeated),["spells"]);
 const rows=data.repeated.spells.rows;assert.equal(rows.length,1);assert.equal(rows[0].rowId,"row-d");
 assert.deepEqual(Object.keys(rows[0].fields).sort(),["spellname","spellprepared"]);
 assert.deepEqual(data.coverage.selection,selection);
 assert.equal(JSON.stringify(data).includes("excluded"),false);
 const {validSelectedData}=require("../extension/read-selection.js");assert.ok(validSelectedData(data,selection));
});
test("scalar selection preserves null and conflicts; no unrelated groups",()=>{
 const selection={section:"abilities",fields:["strength","dexterity"]};
 const data=assemble({...base,fields:[...base.fields,{name:"attr_strength",value:"8"}]},resolved,selection);
 assert.deepEqual(data.sections,{abilities:{strength:null,dexterity:null}});
 assert.deepEqual(data.coverage.scalarConflicts,["strength"]);assert.deepEqual(data.repeated,{});
 assert.deepEqual(require("../extension/exporter.js").detectorScope(selection),{scalarKeys:["strength","dexterity"]});
});
test("unobserved selected level is not represented as confirmed empty",()=>{
 const data=assemble(base,resolved,{section:"spell-2"});
 assert.deepEqual(data.repeated.spells,{status:"not-observed",rows:[]});
 assert.equal(data.coverage.status,"partial");
});
