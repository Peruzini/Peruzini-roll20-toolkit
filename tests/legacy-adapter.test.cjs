const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {control,controlRow}=require("../extension/general-write.js");
// Minimal deterministic DOM fixture: models the published Legacy sibling flags,
// repeating rows and CSS hit-test results; not a replacement for real Chrome.
function fixture({obstruction="center",hidden=false,section="inventory",field="itemweight",qualified=false,page="core",tab="core",normalizedFlag=false,adjacentControls=false,wrongControls=false,buttonTag="button",mirror=false,duplicateControls=false}={}){
 const rect={left:100,right:140,top:100,bottom:120,width:40,height:20};
 function matches(node,selector){
  return selector.split(",").some(raw=>{
   let s=raw.trim();const tag=/^[a-z]+/i.exec(s);
   if(tag&&node.tagName!==tag[0].toUpperCase())return false;
   for(const m of s.matchAll(/\.([\w-]+)/g))if(!node.classList.contains(m[1]))return false;
   for(const m of s.matchAll(/\[([\w-]+)(?:([*]?=)["']?([^"'\]]+)["']?)?\]/g)){
    const v=node.getAttribute(m[1]);
    if(v===null)return false;
    if(m[2]==="="&&v!==m[3])return false;
    if(m[2]==="*="&&!v.includes(m[3]))return false;
   }
   return true;
  });
 }
 function node(tag,classes="",attrs={},parent=null){
  const n={tagName:tag.toUpperCase(),classList:Object.assign(classes.split(" ").filter(Boolean),{contains(c){return this.includes(c)}}),children:[],parentElement:parent,isConnected:true,disabled:false,readOnly:false,multiple:false,checked:false,value:"",type:attrs.type||"text",name:attrs.name||"",attrs,
   getAttribute(k){if(k==="class")return classes||null;return Object.hasOwn(attrs,k)?attrs[k]:null},hasAttribute(k){return this.getAttribute(k)!==null},get nextElementSibling(){return this.parentElement?.children[this.parentElement.children.indexOf(this)+1]??null},get previousElementSibling(){return this.parentElement?.children[this.parentElement.children.indexOf(this)-1]??null},
   matches(sel){return matches(this,sel)},
   closest(sel){for(let p=this;p;p=p.parentElement)if(p.matches(sel))return p;return null},
   contains(e){for(let p=e;p;p=p.parentElement)if(p===this)return true;return false},
   querySelectorAll(sel){return this.children.flatMap(c=>[...(c.matches(sel)?[c]:[]),...c.querySelectorAll(sel)])},
   getClientRects(){for(let p=this;p;p=p.parentElement)if(p.hiddenWhen?.())return [];return [rect]},
   getBoundingClientRect(){return rect},scrollIntoView(){},click(){this.checked=!this.checked;this.clicks=(this.clicks||0)+1},focus(){doc.activeElement=this},blur(){doc.activeElement=null}
  };if(parent)parent.children.push(n);return n;
 }
 const root=node("div","charsheet");
 const name=node("input","",{name:"attr_character_name"},root);name.value="Fixture";
 const tabs={};
 for(const t of ["core","spells","bio","options"]){
  const x=node("input","sheet-tab-button sheet-"+t,{name:"attr_tab",type:"radio"},root);x.value=t;x.checked=t===tab;
  x.click=()=>{for(const other of Object.values(tabs))other.checked=false;x.checked=true;x.clicks=(x.clicks||0)+1};tabs[t]=x;
 }
 const pg=node("div","sheet-page sheet-"+page,{},root);pg.hiddenWhen=()=>!tabs[page].checked;
 const group=node("div","repcontainer",{"data-groupname":"repeating_"+section},pg);
 const row=node("div","repitem",{"data-reprowid":"fixture-row"},group),wrong=node("div","repitem",{"data-reprowid":"different-row"},group);
 const item=node("div",section==="inventory"?"sheet-item":"sheet-attack",{},row);
 const flagName=section==="inventory"?"inventorysubflag":"options-flag",panelClass=section==="inventory"?"sheet-subitem":"sheet-options";
 const attrFlag=normalizedFlag?flagName.replace(/-/g,"_"):flagName;
 const flag=node("input","sheet-"+flagName,{type:"checkbox",name:qualified?"attr_repeating_"+section+"_fixture-row_"+attrFlag:"attr_"+attrFlag},item);
 const panel=node("div",panelClass,{},item);panel.hiddenWhen=()=>hidden&&!flag.checked;
 const e=node("input","sheet-weight",{name:qualified?"attr_repeating_"+section+"_fixture-row_"+field:"attr_"+field},hidden?panel:item);
 if(mirror){const m=node("input","",{name:e.name},row);m.hiddenWhen=()=>true;}
 const controls=node("div","repcontrol",adjacentControls?{}:{"data-groupname":wrongControls?"repeating_other":"repeating_"+section},pg);
 const add=node(buttonTag,"repcontrol_add",{},controls);
 const otherGroup=node("div","repcontainer",{"data-groupname":"repeating_other"},pg);
 const otherControl=node("div","repcontrol",duplicateControls?{"data-groupname":"repeating_"+section}:{},pg);const otherAdd=node("button","repcontrol_add",{},otherControl);
 const unrelated=node("input","sheet-"+flagName,{name:"attr_"+flagName,type:"checkbox"},wrong);
 const adjacent=node("input","",{name:"attr_"+field},wrong);adjacent.value="99";
 const doc={querySelectorAll:s=>[...(root.matches(s)?[root]:[]),...root.querySelectorAll(s)],activeElement:null,hasFocus:()=>true,
  elementsFromPoint:(x,y)=>obstruction==="row"?[add]:obstruction==="wrongrow"?[otherAdd]:obstruction==="full"?[flag,e]:obstruction==="other"?[adjacent,e]:obstruction==="center"&&x>=115?[flag,e]:[e],
  elementFromPoint:(x,y)=>doc.elementsFromPoint(x,y)[0]};
 const scope={document:doc,window:{name:"fixture-frame",focus(){}},getComputedStyle:()=>({visibility:"visible",display:"block"}),innerWidth:500,innerHeight:400,Date,Array,Set,Number,Math};
 const run=vm.runInNewContext("("+control.toString()+")",scope),runRow=vm.runInNewContext("("+controlRow.toString()+")",scope);
 const edit={section,rowId:"fixture-row",field,before:"",after:"5"},identity={frameName:"fixture-frame",characterName:"Fixture"};
 return {probe:(mode,expected="")=>run(identity,edit,mode,expected,Date.now()+10000),rowProbe:mode=>runRow(identity,{action:"create",section,rowId:null,anchorField:null,anchorValue:null},mode,Date.now()+10000),flag,unrelated,tabs,e,adjacent,add,otherAdd};
}
test("center overlay is bypassed by verified interior point, never neighboring control",()=>{
 const f=fixture();const result=f.probe("point");
 assert.equal(result.status,"ready");assert.ok(result.point.x<115);
 assert.ok(result.diagnostic.hits.includes("inventorysubflag"));assert.ok(result.diagnostic.accessibleSamples>0);
 assert.equal(f.flag.checked,false);assert.equal(f.adjacent.value,"99");assert.equal(f.e.value,"");
});
test("full overlay identifies inventory flag rather than clicking it",()=>{
 const f=fixture({obstruction:"full"});const r=f.probe("point");
 assert.equal(r.status,"blocked");assert.equal(r.reason,"pointer_inventorysubflag");assert.equal(f.flag.checked,false);
});
test("unrelated row is never treated as accessible target",()=>{
 const f=fixture({obstruction:"other"});assert.equal(f.probe("point").reason,"pointer_other_control");assert.equal(f.adjacent.value,"99");
});
test("opens only the target row inventory details, even with qualified attribute names",()=>{
 for(const qualified of [false,true]){
  const f=fixture({hidden:true,qualified,obstruction:"none"});assert.equal(f.probe("probe").status,"blocked");
  assert.equal(f.probe("prepare").status,"ready");assert.equal(f.flag.checked,true);assert.equal(f.flag.clicks,1);assert.equal(f.unrelated.checked,false);
  assert.equal(f.probe("prepare").status,"ready");assert.equal(f.flag.clicks,1);
 }
});
test("derives page from real owner, opens attack options, preserves unrelated row",()=>{
 const f=fixture({hidden:true,section:"attack",field:"saveeffect",page:"core",tab:"spells",obstruction:"none"});
 assert.equal(f.probe("prepare").status,"ready");assert.equal(f.tabs.core.checked,true);assert.equal(f.tabs.spells.checked,false);assert.equal(f.flag.checked,true);assert.equal(f.unrelated.checked,false);
});
test("mismatched expected value blocks before hit-test",()=>{
 const f=fixture();assert.equal(f.probe("point","unexpected").reason,"current_value_mismatch");assert.equal(f.e.value,"");
});

test("proficiency normalized flag opens exact panel despite hidden mirror",()=>{
 const f=fixture({hidden:true,section:"proficiencies",field:"name",normalizedFlag:true,qualified:true,mirror:true,obstruction:"none"});
 assert.equal(f.probe("prepare").status,"ready");assert.equal(f.flag.checked,true);assert.equal(f.unrelated.checked,false);
});
test("native add control may be unlabelled next sibling or labelled anchor",()=>{
 for(const opts of [{adjacentControls:true},{buttonTag:"a"}]){
  const f=fixture({...opts,section:"spell-cantrip",page:"spells",tab:"core",obstruction:"row"});
  assert.equal(f.rowProbe("prepare").status,"ready");assert.equal(f.tabs.spells.checked,true);
  assert.equal(f.rowProbe("point").status,"ready");assert.equal(f.add.clicks,undefined);
 }
});
test("repeating add never targets adjacent different group or foreign hit",()=>{
 const f=fixture({wrongControls:true,obstruction:"row"});assert.equal(f.rowProbe("prepare").reason,"row_controls_not_found");
 const g=fixture({adjacentControls:true,obstruction:"wrongrow"});assert.equal(g.rowProbe("point").reason,"row_pointer_obstructed");assert.equal(g.otherAdd.clicks,undefined);
});

test("live adjacent repeating control wins over duplicated same-group labels elsewhere",()=>{
 const f=fixture({adjacentControls:true,duplicateControls:true,obstruction:"row",section:"proficiencies",field:"name"});
 assert.equal(f.rowProbe("prepare").status,"ready");assert.equal(f.rowProbe("point").status,"ready");assert.equal(f.otherAdd.clicks,undefined);
});
