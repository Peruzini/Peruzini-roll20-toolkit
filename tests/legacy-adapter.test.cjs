const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {control,controlRow}=require("../extension/general-write.js");
// Minimal deterministic DOM fixture: models the published Legacy sibling flags,
// repeating rows and CSS hit-test results; not a replacement for real Chrome.
function fixture({obstruction="center",hidden=false,section="inventory",field="itemweight",qualified=false,page="core",tab="core",normalizedFlag=false,adjacentControls=false,wrongControls=false,buttonTag="button",mirror=false,duplicateControls=false,npc=false,sectionHidden=false,npcMain=false,npcFlagHidden=false,wrongNpcFlag=false,npcRowGear=false,wrappedGear=false,unnamedGear=false,duplicateGear=false,wrongGearName=false,nativeGear=false,nativeGearHidden=false,nativeGearDisabled=false,nativeGearWrongClass=false,nativeGearNoOpen=false,nativeGearWrongPanel=false,nativeGearForeign=false,nativeContainerWrong=false,nativeGearWrapped=false}={}){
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
 const marker=npc?node("input","",{name:"attr_npc",type:"hidden"},root):null;if(marker)marker.value="1";
 const tabs={};
 for(const t of ["core","spells","bio","options"]){
  const x=node("input","sheet-tab-button sheet-"+t,{name:"attr_tab",type:"radio"},root);x.value=t;x.checked=t===tab;
  x.click=()=>{for(const other of Object.values(tabs))other.checked=false;x.checked=true;x.clicks=(x.clicks||0)+1};tabs[t]=x;
 }
 const npcRoot=npcMain?node("div","sheet-npc",{},root):root;
 const mainFlag=npcMain?node("input",wrongNpcFlag?"sheet-other":"sheet-npc_options-flag",{name:"attr_npc_options-flag",type:"checkbox"},npcRoot):null;
 if(mainFlag&&npcFlagHidden)mainFlag.hiddenWhen=()=>true;
 const mainPanel=npcMain?node("div","sheet-npc_options",{},npcRoot):null;
 if(mainPanel)mainPanel.hiddenWhen=()=>!mainFlag.checked;
 const mainField=npcMain?node("input","",{name:"attr_npc_senses"},mainPanel):null;
 const pg=node("div","sheet-page sheet-"+page,{},root);pg.hiddenWhen=()=>!tabs[page].checked;
 const group=node("div","repcontainer",{"data-groupname":"repeating_"+section},pg);if(sectionHidden)group.hiddenWhen=()=>true;
 const row=node("div","repitem",{"data-reprowid":"fixture-row"},group),wrong=node("div","repitem",{"data-reprowid":"different-row"},group);
 const nativeClass="toggle_repeating_"+(nativeGearForeign?(section==="npctrait"?"npcaction":"npctrait"):section)+"_edit"+(nativeGearWrongClass?"":" npc_options-flag");
 const nativeButton=nativeGear?node("button",nativeClass,{type:"submit"},nativeGearWrapped?node("div","wrapper",{},row):row):null;
 if(nativeButton){nativeButton.disabled=nativeGearDisabled;if(nativeGearHidden)nativeButton.hiddenWhen=()=>true;}
 if(nativeGear&&duplicateGear)node("button",nativeClass,{type:"submit"},row);
 const item=node("div",nativeGear?(nativeContainerWrong?"other":section==="npctrait"?"trait":"action"):section==="inventory"?"sheet-item":"sheet-attack",{},row);
 const flagName=npcRowGear?"npc_options-flag":section==="inventory"?"inventorysubflag":"options-flag",panelClass=npcRowGear?"sheet-npc_options":section==="inventory"?"sheet-subitem":"sheet-options";
 const attrFlag=normalizedFlag?flagName.replace(/-/g,"_"):flagName;
 const flagParent=wrappedGear?node("label","sheet-gear",{},item):item;
 const flag=nativeGear?nativeButton:node("input","sheet-"+flagName,{type:"checkbox",name:unnamedGear?"":wrongGearName?"attr_attack_flag":qualified?"attr_repeating_"+section+"_fixture-row_"+attrFlag:"attr_"+attrFlag},flagParent);
 if(!nativeGear&&duplicateGear)node("input","sheet-"+flagName,{type:"checkbox",name:""},flagParent);
 const panel=node("div",nativeGear?(nativeGearWrongPanel?"other":"npc_options"):panelClass,{},item);panel.hiddenWhen=()=>hidden&&(!flag.checked||nativeGearNoOpen);
 const display=nativeGear?node("div","display",{},item):null;
 const roll=display?node("button","pick btn",{type:"submit"},display):null;
 if(display)display.hiddenWhen=()=>flag.checked&&!nativeGearNoOpen;
 const e=node(section==="npctrait"&&field==="description"?"textarea":"input","sheet-weight",{name:qualified?"attr_repeating_"+section+"_fixture-row_"+field:"attr_"+field},hidden?panel:item);
 if(mirror){const m=node("input","",{name:e.name},row);m.hiddenWhen=()=>true;}
 const controls=node("div","repcontrol",adjacentControls?{}:{"data-groupname":wrongControls?"repeating_other":"repeating_"+section},pg);
 const add=node(buttonTag,"repcontrol_add",{},controls);
 const del=node("button","repcontrol_del",{},row);
 const otherGroup=node("div","repcontainer",{"data-groupname":"repeating_other"},pg);
 const otherControl=node("div","repcontrol",duplicateControls?{"data-groupname":"repeating_"+section}:{},pg);const otherAdd=node("button","repcontrol_add",{},otherControl);
 const unrelated=nativeGear?node("button","toggle_repeating_"+section+"_edit npc_options-flag",{type:"submit"},wrong):node("input","sheet-"+flagName,{name:"attr_"+flagName,type:"checkbox"},wrong);
 const adjacent=node("input","",{name:"attr_"+field},wrong);adjacent.value="99";
 let alignment="center";if(mainField)mainField.scrollIntoView=o=>{alignment=o.block};
 const passiveOverlay=node("div","sheet-structural-overlay",{},root),foreignOverlay=node("div","external-overlay"),modalOverlay=node("div","modal",{"role":"dialog"},root);
 const doc={querySelectorAll:s=>[...(root.matches(s)?[root]:[]),...root.querySelectorAll(s)],activeElement:null,hasFocus:()=>true,
  elementsFromPoint:(x,y)=>obstruction==="main-scroll"?(alignment==="start"?[mainField]:[passiveOverlay,mainField]):obstruction==="main-overlay"?[passiveOverlay,mainField]:obstruction==="main-foreign"?[foreignOverlay,mainField]:obstruction==="main-modal"?[modalOverlay,mainField]:obstruction==="main-clipped"?[passiveOverlay]:obstruction==="main"?[mainField]:obstruction==="row"?[add]:obstruction==="remove"?[del]:obstruction==="wrongrow"?[otherAdd]:obstruction==="full"?[flag,e]:obstruction==="other"?[adjacent,e]:obstruction==="center"&&x>=115?[flag,e]:[e],
  elementFromPoint:(x,y)=>doc.elementsFromPoint(x,y)[0]};
 const scope={document:doc,window:{name:"fixture-frame",focus(){}},getComputedStyle:()=>({visibility:"visible",display:"block"}),innerWidth:500,innerHeight:400,Date,Array,Set,Number,Math};
 const run=vm.runInNewContext("("+control.toString()+")",scope),runRow=vm.runInNewContext("("+controlRow.toString()+")",scope);
 const edit={section,rowId:"fixture-row",field,before:"",after:"5"},identity={frameName:"fixture-frame",characterName:"Fixture",...(npc?{sheetMode:"npc"}:{})};
 return {probe:(mode,expected="")=>run(identity,edit,mode,expected,Date.now()+10000),rowProbe:(mode,action={action:"create",section,rowId:null,anchorField:null,anchorValue:null},id=identity)=>runRow(id,action,mode,Date.now()+10000),fieldProbe:(mode,patch={},expected="")=>run(identity,{...edit,...patch},mode,expected,Date.now()+10000),wireProbe:(wire,mode="prepare",expected="")=>run(identity,wire,mode,expected,Date.now()+10000),flag,unrelated,tabs,e,adjacent,add,otherAdd,del,marker,mainFlag,mainField,roll};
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

const npcSections=["npctrait","npcaction","npcbonusaction","npcreaction","npcaction-l","npcaction-m"];
test("09D real injected row locator finds native add button and existing IDs in six NPC sections",()=>{
 for(const section of npcSections){
  const f=fixture({npc:true,section,field:"name",obstruction:"row",adjacentControls:true});
  assert.equal(f.rowProbe("prepare").status,"ready",section);
  const p=f.rowProbe("point");assert.equal(p.status,"ready",section);
  assert.deepEqual(Array.from(p.ids),["different-row","fixture-row"]);
  assert.deepEqual(Array.from(f.rowProbe("inspect").ids),["different-row","fixture-row"]);
  assert.equal(f.add.clicks,undefined);assert.equal(f.otherAdd.clicks,undefined);
 }
});
test("09D NPC row fields use exact section and row for qualified and unqualified names",()=>{
 for(const section of npcSections)for(const qualified of [false,true]){
  const f=fixture({npc:true,section,field:"name",qualified,obstruction:"none"});
  assert.equal(f.probe("prepare").status,"ready",section);assert.equal(f.probe("point").status,"ready",section);
  assert.equal(f.fieldProbe("focus").status,"ready");assert.equal(f.fieldProbe("focused").status,"ready");
  assert.equal(f.fieldProbe("point",{rowId:"different-row"},"99").reason,"pointer_other_control");
  assert.equal(f.fieldProbe("point",{rowId:"missing-row"}).reason,"field_not_found");
  assert.equal(f.fieldProbe("point",{section:"attack"}).reason,"npc_row_section_not_allowed");
  assert.equal(f.fieldProbe("point",{field:"rollbase"}).reason,"npc_row_field_not_allowed:rollbase");
  assert.equal(f.adjacent.value,"99");
 }
});
test("09D NPC native row controls fail closed for wrong group, hidden controls, wrong mode or obstruction",()=>{
 const opts={npc:true,section:"npcaction",field:"name"};
 assert.equal(fixture({...opts,wrongControls:true,obstruction:"row"}).rowProbe("prepare").reason,"row_controls_not_found");
 assert.equal(fixture({...opts,sectionHidden:true,obstruction:"row"}).rowProbe("prepare").reason,"repeating_section_not_unique");
 const f=fixture({...opts,obstruction:"wrongrow"});assert.equal(f.rowProbe("point").reason,"row_pointer_obstructed");
 assert.equal(f.rowProbe("point",{action:"create",section:"attack",rowId:null,anchorField:null,anchorValue:null}).reason,"sheet_mode_section_mismatch");
 f.marker.value="0";assert.equal(f.rowProbe("point").reason,"sheet_mode_changed");
 const hidden=fixture({...opts,hidden:true,obstruction:"none"});
 assert.equal(hidden.probe("prepare").status,"ready");assert.equal(hidden.flag.checked,true);assert.equal(hidden.unrelated.checked,false);
});
test("09D NPC removal locator demands exact row and anchor, never deletes by itself",()=>{
 const f=fixture({npc:true,section:"npcaction",field:"name",obstruction:"remove",qualified:true});
 f.e.value="Tentáculo";const action={action:"remove",section:"npcaction",rowId:"fixture-row",anchorField:"name",anchorValue:"Tentáculo"};
 assert.equal(f.rowProbe("prepare",action).status,"ready");assert.equal(f.rowProbe("point",action).status,"ready");
 assert.equal(f.rowProbe("point",{...action,anchorValue:"Other"}).reason,"anchor_mismatch");
 assert.equal(f.rowProbe("point",{...action,rowId:"absent"}).reason,"row_absent");assert.equal(f.del.clicks,undefined);
});

test("09E3A NPC main gear opens only structurally associated panel for permitted scalar",()=>{
 const f=fixture({npc:true,npcMain:true,section:"npcaction",obstruction:"main"});
 const patch={section:null,rowId:null,field:"npc_senses",before:"",after:"Percepção passiva 11"};
 assert.equal(f.fieldProbe("probe",patch).reason,"npc_open_edit_panel");
 assert.equal(f.fieldProbe("prepare",patch).status,"ready");assert.equal(f.mainFlag.checked,true);
 assert.equal(f.fieldProbe("point",patch).status,"ready");assert.equal(f.flag.checked,false);assert.equal(f.unrelated.checked,false);
 assert.equal(f.fieldProbe("prepare",patch).status,"ready");assert.equal(f.mainFlag.clicks,1);
});
test("09E3A rejects hidden or unrelated gear and distinguishes scalar rejection from row rejection",()=>{
 const patch={section:null,rowId:null,field:"npc_senses",after:"Percepção passiva 11"};
 const f=fixture({npc:true,npcMain:true,npcFlagHidden:true,section:"npcaction",obstruction:"main"});
 assert.equal(f.fieldProbe("prepare",patch).reason,"npc_presentation_toggle_hidden");assert.equal(f.mainFlag.checked,false);
 const g=fixture({npc:true,npcMain:true,wrongNpcFlag:true,section:"npcaction",obstruction:"main"});
 assert.equal(g.fieldProbe("prepare",patch).reason,"npc_open_edit_panel");assert.equal(g.mainFlag.checked,false);
 assert.equal(g.fieldProbe("prepare",{...patch,field:"npc_unsupported"}).reason,"npc_scalar_field_not_allowed:npc_unsupported");
 assert.equal(g.fieldProbe("prepare",{...patch,rowId:"bad"}).reason,"field_scope_invalid");
});

test("09E3B preserves explicit null scalar scope across JSON string injection and refuses corrupted scope",()=>{
 const f=fixture({npc:true,npcMain:true,section:"npcaction",obstruction:"main"});
 const edit={section:null,rowId:null,field:"npc_senses",before:"",after:"Percepção passiva 11"};
 assert.equal(f.wireProbe(JSON.stringify({...edit,section:undefined,rowId:undefined})).reason,"field_scope_invalid");
 assert.equal(f.wireProbe("{broken").reason,"field_payload_invalid");
 assert.equal(f.mainFlag.checked,false);
 assert.equal(f.wireProbe(JSON.stringify(edit)).status,"ready");assert.equal(f.mainFlag.checked,true);
 assert.equal(f.wireProbe(JSON.stringify(edit),"point").status,"ready");
});

test("09E3D native NPC row gear opens exact row, not main or adjacent gear",()=>{
 for(const qualified of [false,true]){
  const f=fixture({npc:true,npcMain:true,npcRowGear:true,section:"npcaction",field:"name",hidden:true,qualified,obstruction:"none"});
  assert.equal(f.probe("probe").reason,"npc_open_edit_panel");
  assert.equal(f.probe("prepare").status,"ready");assert.equal(f.flag.checked,true);assert.equal(f.flag.clicks,1);
  assert.equal(f.mainFlag.checked,false);assert.equal(f.unrelated.checked,false);assert.equal(f.probe("point").status,"ready");
 }
});

test("10F9 NPC text can reach an exact pointer after alternate scroll placement",()=>{const f=fixture({npc:true,npcMain:true,obstruction:"main-scroll"}),e={section:null,rowId:null,field:"npc_senses",after:"Percepção passiva 11"};assert.equal(f.fieldProbe("prepare",e).status,"ready");const r=f.fieldProbe("point",e);assert.equal(r.route,"pointer");assert.equal(r.diagnostic.alignment,"start");assert.equal(f.mainField.value,"");});
test("10F9 NPC text keyboard route requires exact visible target behind passive same-sheet overlay",()=>{const f=fixture({npc:true,npcMain:true,obstruction:"main-overlay"}),e={section:null,rowId:null,field:"npc_senses",after:"Percepção passiva 11"};assert.equal(f.fieldProbe("prepare",e).status,"ready");const r=f.fieldProbe("point",e);assert.equal(r.route,"keyboard");assert.equal(r.diagnostic.underlaySamples,11);assert.equal(f.fieldProbe("keyboard_focus",e).status,"ready");assert.equal(f.fieldProbe("focused",e).status,"ready");assert.equal(f.mainField.value,"");assert.equal(f.mainField.clicks,undefined);});
test("10F9 foreign, modal or clipped overlays never authorize keyboard input",()=>{for(const obstruction of ["main-foreign","main-modal","main-clipped"]){const f=fixture({npc:true,npcMain:true,obstruction}),e={section:null,rowId:null,field:"npc_senses",after:"Percepção passiva 11"};assert.equal(f.fieldProbe("prepare",e).status,"ready");assert.equal(f.fieldProbe("point",e).reason,"pointer_overlay");assert.equal(f.fieldProbe("keyboard_focus",e).reason,"keyboard_route_changed");assert.equal(f.fieldProbe("focused",e).reason,"active_element_mismatch");}});


test("10G4D post-input observation is distinct from ordinary probe and never opens gear",()=>{
 const f=fixture({npc:true,npcMain:true,section:"npcaction",obstruction:"main"});
 const patch={section:null,rowId:null,field:"npc_senses",before:"",after:"Percepção passiva 11"};
 f.mainField.value=patch.after;
 assert.equal(f.fieldProbe("probe",patch,patch.after).reason,"npc_open_edit_panel");
 assert.equal(f.fieldProbe("post_input_probe",patch,patch.after).status,"ready");
 assert.equal(f.fieldProbe("post_input_probe",patch,"outro").status,"blocked");
 assert.equal(f.mainFlag.checked,false);assert.equal(f.mainFlag.clicks,undefined);
 assert.equal(f.fieldProbe("point",patch,patch.after).status,"blocked");
});


test("10G4E exact row gear can be wrapped or unnamed, including normalized names",()=>{
 for(const opts of [{wrappedGear:true},{unnamedGear:true},{wrappedGear:true,unnamedGear:true},{normalizedFlag:true,qualified:true}]){
  const f=fixture({npc:true,npcMain:true,npcRowGear:true,section:"npcaction",field:"name",hidden:true,obstruction:"none",...opts});
  assert.equal(f.probe("prepare").status,"ready");assert.equal(f.flag.clicks,1);
  assert.equal(f.mainFlag.checked,false);assert.equal(f.unrelated.checked,false);
 }
});
test("10G4E ambiguous or nonpresentation row checkbox never receives a click",()=>{
 for(const opts of [{duplicateGear:true},{wrongGearName:true}]){
  const f=fixture({npc:true,npcMain:true,npcRowGear:true,section:"npcaction",field:"name",hidden:true,obstruction:"none",wrappedGear:true,...opts});
  assert.equal(f.probe("prepare").status,"blocked");assert.equal(f.flag.checked,false);
  assert.equal(f.mainFlag.checked,false);assert.equal(f.unrelated.checked,false);
 }
});


test("10G4F2 native button opens exact action panel without clicking roll, delete or adjacent gear",()=>{
 for(const qualified of [false,true]){
  const f=fixture({npc:true,npcMain:true,nativeGear:true,section:"npcaction",field:"name",hidden:true,qualified,obstruction:"none"});
  assert.equal(f.probe("probe").reason,"npc_open_edit_panel");assert.equal(f.flag.clicks,undefined);
  assert.equal(f.probe("prepare").status,"ready");assert.equal(f.probe("point").status,"ready");assert.equal(f.probe("prepare").status,"ready");
  assert.equal(f.flag.clicks,1);assert.equal(f.e.value,"");
  for(const b of [f.mainFlag,f.unrelated,f.roll,f.del])assert.equal(b.clicks,undefined);
 }
});
test("10G4F2 native gear ambiguity, hidden or disabled button, unexpected panel and stale before fail closed",()=>{
 for(const opts of [{duplicateGear:true},{nativeGearHidden:true},{nativeGearDisabled:true},{nativeGearWrongClass:true},{nativeGearWrongPanel:true}]){
  const f=fixture({npc:true,nativeGear:true,section:"npcaction",field:"name",hidden:true,obstruction:"none",...opts});
  assert.equal(f.probe("prepare").status,"blocked");assert.equal(f.flag.clicks,undefined);
 }
 const f=fixture({npc:true,nativeGear:true,section:"npcaction",field:"name",hidden:true,obstruction:"none"});
 assert.equal(f.probe("prepare","stale").status,"blocked");assert.equal(f.flag.clicks,undefined);
});
test("10G4F2 pending panel receives one click and read-only probes",()=>{
 const f=fixture({npc:true,nativeGear:true,nativeGearNoOpen:true,section:"npcaction",field:"name",hidden:true,obstruction:"none"});
 assert.equal(f.probe("prepare").status,"opening");
 for(let i=0;i<3;i++)assert.equal(f.probe("probe").reason,"npc_open_edit_panel");
 assert.equal(f.flag.clicks,1);assert.equal(f.roll.clicks,undefined);assert.equal(f.e.value,"");
});

test("11G7G2A real trait gear opens only exact trait panel and preserves name/description until input",()=>{
 for(const field of ["name","description"])for(const qualified of [false,true]){
  const f=fixture({npc:true,npcMain:true,nativeGear:true,section:"npctrait",field,hidden:true,qualified,obstruction:"none"});
  f.e.value="original";
  assert.equal(f.probe("probe","original").reason,"npc_open_edit_panel");
  assert.equal(f.probe("prepare","original").status,"ready");
  assert.equal(f.probe("point","original").status,"ready");
  assert.equal(f.probe("prepare","original").status,"ready");
  assert.equal(f.flag.clicks,1);assert.equal(f.e.value,"original");
  for(const b of [f.mainFlag,f.unrelated,f.roll,f.del])assert.equal(b.clicks,undefined);
 }
});
test("11G7G2A trait gear fails closed for wrong section, container, wrapping, visibility, duplicate, stale or missing row",()=>{
 for(const opts of [{nativeGearForeign:true},{nativeContainerWrong:true},{nativeGearWrapped:true},{nativeGearHidden:true},{nativeGearDisabled:true},{nativeGearWrongClass:true},{nativeGearWrongPanel:true},{duplicateGear:true}]){
  const f=fixture({npc:true,nativeGear:true,section:"npctrait",field:"description",hidden:true,obstruction:"none",...opts});
  assert.equal(f.probe("prepare").status,"blocked",JSON.stringify(opts));assert.equal(f.flag.clicks,undefined);assert.equal(f.unrelated.clicks,undefined);
 }
 const f=fixture({npc:true,nativeGear:true,section:"npctrait",field:"description",hidden:true,obstruction:"none"});
 assert.equal(f.probe("prepare","stale").status,"blocked");assert.equal(f.fieldProbe("prepare",{rowId:"missing-row"}).status,"blocked");assert.equal(f.flag.clicks,undefined);
});
test("11G7G2A delayed trait panel opens once, then only read-only probes",()=>{
 const f=fixture({npc:true,nativeGear:true,nativeGearNoOpen:true,section:"npctrait",field:"description",hidden:true,obstruction:"none"});
 assert.equal(f.probe("prepare").status,"opening");
 for(let i=0;i<3;i++)assert.equal(f.probe("probe").reason,"npc_open_edit_panel");
 assert.equal(f.flag.clicks,1);assert.equal(f.roll.clicks,undefined);assert.equal(f.e.value,"");
});
test("11G7G2A no native gear inferred for unobserved NPC repeating groups",()=>{
 const f=fixture({npc:true,nativeGear:true,section:"npcbonusaction",field:"name",hidden:true,obstruction:"none"});
 assert.equal(f.probe("prepare").status,"blocked");assert.equal(f.flag.clicks,undefined);
});
