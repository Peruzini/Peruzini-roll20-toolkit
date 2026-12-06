const test = require("node:test");
const assert = require("node:assert/strict");
const {classify} = require("../extension/detector.js");
const names = ["attr_character_name","attr_strength","attr_dexterity","attr_constitution","attr_intelligence","attr_wisdom","attr_charisma","attr_ac"];
test("estrutura candidata, sem confirmar versão",()=>assert.equal(classify({names}).status,"classic-candidate"));
test("campanha Classic sem ficha aberta não basta",()=>assert.equal(classify({names:[],classicMarker:true}).status,"unknown"));
test("campo ausente impede classificação",()=>assert.equal(classify({names:names.slice(1)}).status,"unknown"));
test("marcador moderno bloqueia candidato",()=>assert.equal(classify({names,modernMarker:true}).status,"unknown"));
test("campanha com múltiplas versões permanece ambígua",()=>assert.equal(classify({names,classicMarker:true,dualMarker:true}).status,"unknown"));
test("nomes duplicados não substituem evidência",()=>assert.equal(classify({names:Array(8).fill(names[0])}).status,"unknown"));


test("10G4F diagnostic records native row topology without values or other rows",()=>{
 const {inspectRowPresentation}=require("../extension/detector.js");
 const row={},other={};
 const node=(tag,classes,parent,owner=row,attrs={},type="")=>({tagName:tag,classList:classes,parentElement:parent,type,checked:false,secret:"must never export",value:"private value",textContent:"private text",closest:()=>owner,getAttribute:k=>attrs[k]??null,hasAttribute:k=>Object.hasOwn(attrs,k)});
 const wrapper=node("DIV",["sheet-npc_action","secret-token"],row);
 const gear=node("SPAN",["sheet-options-flag","pictos"],wrapper,row,{"title":"private label",role:"button","onclick":"private code"});
 const input=node("INPUT",[],wrapper,row,{}, "checkbox");
 const foreign=node("BUTTON",["foreign-gear"],row,other);
 row.querySelectorAll=()=>[wrapper,gear,input,foreign];
 const d=inspectRowPresentation(row,e=>e!==input);
 assert.equal(d.count,3);assert.equal(d.truncated,false);
 assert.deepEqual(d.nodes[1],{i:1,parent:0,tag:"SPAN",classes:["sheet-options-flag","pictos"],visible:true,role:"button",markers:["title","onclick"]});
 assert.equal(d.nodes[2].checked,false);assert.equal(d.nodes[2].visible,false);
 assert.doesNotMatch(JSON.stringify(d),/private|secret|foreign/);
 row.querySelectorAll=()=>Array.from({length:181},()=>node("DIV",[],row));
 assert.equal(inspectRowPresentation(row,()=>true).nodes.length,180);assert.equal(inspectRowPresentation(row,()=>true).truncated,true);
});
