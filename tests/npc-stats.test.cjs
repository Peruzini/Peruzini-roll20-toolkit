const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {control,createWriter}=require("../extension/general-write.js");
const {assemble}=require("../extension/exporter.js");
const target={campaignId:"fixture-porto-alvor",characterId:"fixture-polvo"};
const identity={...target,characterName:"Polvo gigante",frameName:"fixture-npc",frameId:7,sheetMode:"npc"};
const scores={strength:14,dexterity:12,constitution:12,intelligence:3,wisdom:12,charisma:5};
const mods=Object.fromEntries(Object.entries(scores).map(([k,v])=>[k,Math.floor((v-10)/2)]));
const skills={acrobatics:"dexterity",animal_handling:"wisdom",arcana:"intelligence",athletics:"strength",deception:"charisma",history:"intelligence",insight:"wisdom",intimidation:"charisma",investigation:"intelligence",medicine:"wisdom",nature:"intelligence",perception:"wisdom",performance:"charisma",persuasion:"charisma",religion:"intelligence",sleight_of_hand:"dexterity",stealth:"dexterity",survival:"wisdom"};
const desired={npc_type:"Besta Grande, sem alinhamento",npc_ac:"12",hp:"25",hp_max:"25",npc_speed:"5 pés, natação 40 pés",...Object.fromEntries(Object.entries(scores).map(([k,v])=>[k+"_base",String(v)])),...Object.fromEntries(Object.entries(skills).map(([k,v])=>["npc_"+k+"_base",String(mods[v])])),...Object.fromEntries(Object.entries(mods).map(([k,v])=>["npc_"+k.slice(0,3)+"_save_base",String(v)]))};
const edit=(field,before,after)=>({section:null,rowId:null,field,before,after});
function fixture(){
 const rect={left:20,right:80,top:20,bottom:40,width:60,height:20};
 const controls=[];let hit=null,obstruct=false,clicks=0;
 const sheet={isConnected:true,tagName:"DIV",getClientRects:()=>[rect],querySelectorAll(sel){if(sel==='[name="attr_character_name"]')return controls.filter(e=>e.name==="attr_character_name");return controls},contains:e=>controls.includes(e)};
 const doc={querySelectorAll:sel=>sel===".charsheet"?[sheet]:[],activeElement:null,hasFocus:()=>true,elementsFromPoint:()=>obstruct?[{tagName:"DIV",classList:{contains:()=>false},matches:()=>false}]:hit?[hit]:[]};
 function add(field,value,opts={}){
  const el={name:"attr_"+field,value:String(value),tagName:"INPUT",type:"text",checked:false,disabled:false,readOnly:false,multiple:false,isConnected:true,hidden:false,parentElement:sheet,classList:{contains:()=>false},closest(sel){return sel===".charsheet"?sheet:null},getClientRects(){return this.hidden?[]:[rect]},getBoundingClientRect:()=>rect,scrollIntoView(){hit=this},focus(){doc.activeElement=this},blur(){doc.activeElement=null},matches:()=>true,click(){clicks++},...opts};
  controls.push(el);return el;
 }
 add("character_name","Polvo gigante",{type:"hidden",hidden:true});const marker=add("npc","1",{type:"hidden",hidden:true});
 const fields=new Map(Object.entries(desired).map(([k,v])=>[k,add(k,k==="npc_ac"?"11":k==="hp"||k==="npc_speed"||k==="npc_type"?"":k.endsWith("_base")?k in Object.fromEntries(Object.keys(scores).map(x=>[x+"_base",true]))?"10":"0":v,{type:k==="npc_type"||k==="npc_speed"?"text":"number"})]));
 // Add hidden PC mirror: its value must remain untouched.
 const pc=add("ac","11",{hidden:true});const scope={document:doc,window:{name:identity.frameName,focus(){}},getComputedStyle:e=>({visibility:e.hidden?"hidden":"visible",display:e.hidden?"none":"block"}),innerWidth:500,innerHeight:400,Date,Array,Set,Number,Math};
 const run=vm.runInNewContext("("+control.toString()+")",scope);
 const locate=(e,mode="point",expected=e.before,id=identity,deadline=Date.now()+10000)=>run(id,e,mode,expected,deadline);
 const current=k=>fields.get(k).value;
 return {fields,controls,marker,pc,add,locate,current,doc,clicks:()=>clicks,obstruct:()=>obstruct=true,hit:()=>hit};
}
test("09C Polvo: actual injected control locates all 35 candidate native fields",()=>{
 const f=fixture();let count=0;
 for(const [field,after] of Object.entries(desired)){
  const e=edit(field,f.current(field),after);
  assert.equal(f.locate(e,"prepare").status,"ready",field);assert.equal(f.locate(e).status,"ready",field);assert.equal(f.hit(),f.fields.get(field));assert.equal(f.locate(e,"focus").status,"ready",field);assert.equal(f.locate(e,"focused").status,"ready",field);count++;
 }
 assert.equal(count,35);assert.equal(f.pc.value,"11");assert.equal(f.clicks(),0);
});
test("09C blocks missing, hidden, duplicate, readonly, stale and obstructed NPC controls",()=>{
 const e=edit("npc_ac","11","12");
 const f=fixture();f.fields.get("npc_ac").hidden=true;assert.equal(f.locate(e,"prepare").reason,"npc_open_edit_panel");assert.equal(f.clicks(),0);
 f.fields.get("npc_ac").hidden=false;f.fields.get("npc_ac").readOnly=true;assert.equal(f.locate(e).reason,"control_readonly");
 f.fields.get("npc_ac").readOnly=false;assert.equal(f.locate({...e,before:"99"}).reason,"current_value_mismatch");
 f.obstruct();assert.equal(f.locate(e).reason,"pointer_overlay");assert.equal(f.locate(edit("npc_actype","","natural")).reason,"field_not_found");
 f.add("npc_ac","11");assert.equal(f.locate(e).reason,"control_ambiguous");assert.equal(f.pc.value,"11");
});
test("09C rejects PC/NPC cross-mode, identity drift, expired commands and computed input",()=>{
 const f=fixture();const e=edit("npc_ac","11","12");
 assert.equal(f.locate(edit("ac","11","12")).reason,"npc_scalar_field_not_allowed:ac");
 assert.equal(f.locate(edit("strength_mod","0","2")).reason,"npc_scalar_field_not_allowed:strength_mod");
 assert.equal(f.locate(e,"point",e.before,{...identity,characterName:"Other"}).reason,"sheet_not_unique");
 assert.equal(f.locate(e,"point",e.before,identity,Date.now()-1).reason,"context");
 f.marker.value="0";assert.equal(f.locate(e).reason,"sheet_mode_changed");
 assert.equal(f.locate(e,"point",e.before,{...identity,sheetMode:"pc"}).reason,"npc_mode_required");
 f.add("npc","1",{type:"hidden"});assert.equal(f.locate(e).reason,"sheet_mode_changed");
});
test("09C full native writer flow for CA, HP, movement, six abilities, skills and saves (simulated Chrome input)",async()=>{
 const f=fixture(),state={},tab={id:1,windowId:2,url:"https://app.roll20.net/editor/",active:true};
 let attached=false,inputs=0,scannedMode="npc";
 const chromeApi={storage:{session:{async get(k){return {[k]:state[k]}},async set(v){Object.assign(state,v)},async remove(k){delete state[k]}}},permissions:{contains:async()=>true},tabs:{query:async()=>[tab],get:async()=>tab},windows:{get:async()=>({focused:true})},scripting:{executeScript:async({func,args})=>{
  if(func.name==="mapFramePoint")return [{frameId:0,result:{status:"ready",x:50,y:50}}];
  const [id,e,mode,expected,deadline]=args;assert.equal(typeof e,"string");assert.equal(JSON.parse(e).section,null);assert.equal(JSON.parse(e).rowId,null);
  return [{frameId:7,result:f.locate(e,mode,expected,id,deadline)}];
 }},debugger:{async attach(){attached=true},async sendCommand(_d,method,params){assert.ok(attached);if(method==="Input.dispatchMouseEvent"&&params.type==="mouseReleased"){assert.equal(params.x,50);assert.equal(params.y,50);assert.ok(f.hit());f.hit().focus()}if(method==="Input.insertText"){const el=f.doc.activeElement;assert.ok(el);assert.equal(el,f.hit());el.value=params.text;inputs++}if(method==="Input.dispatchKeyEvent"&&params.type==="keyUp"&&params.key==="Tab")f.doc.activeElement?.blur()},async detach(){attached=false}}};
 const writer=createWriter({chromeApi,reader:{scan:async()=>({resolved:{identity:{...identity,sheetMode:scannedMode}}})},identity:{targetMatches:(r,t)=>r.identity.campaignId===t.campaignId&&r.identity.characterId===t.characterId},enabled:async()=>true});
 assert.equal((await writer.arm()).state,"write_enabled");
 const edits=Object.entries(desired).filter(([k,v])=>f.current(k)!==v).map(([k,v])=>edit(k,f.current(k),v));
 for(let i=0;i<edits.length;i+=20){const now=Date.now();const r=await writer.execute({version:"r20-bridge-1",requestId:"12345678-abcd-1234-abcd-"+String(i).padStart(12,"0"),target,type:"edit_sheet_fields",edits:edits.slice(i,i+20),issuedAt:now,expiresAt:now+120000});assert.equal(r.status,"ok",r.error);assert.equal(r.data.persistenceConfirmed,false);}
 assert.equal(inputs,edits.length);assert.equal(attached,false);assert.equal(f.pc.value,"11");
 for(const [k,v] of Object.entries(desired))assert.equal(f.current(k),v,k);
 const snapshot={characterIds:[target.characterId],characterNames:[identity.characterName],sheetMode:"npc",fields:f.controls.map(e=>({name:e.name,value:e.value,control:{tag:e.tagName,type:e.type,visible:!e.hidden,editable:!e.readOnly&&e.type!=="hidden"}}))};
 const data=assemble(snapshot,{status:"identified-candidate",identity});assert.equal(data.sections.npcCombat.npc_ac,"12");assert.equal(data.sections.npcCombat.hp,"25");assert.equal(data.sections.npcCombat.hp_max,"25");assert.equal(data.sections.npcSkills.npc_perception_base,"1");assert.equal(data.sections.npcSaves.npc_int_save_base,"-4");assert.equal(data.sections.combat,undefined);
 const now=Date.now();scannedMode="pc";const denied=await writer.execute({version:"r20-bridge-1",requestId:"12345678-abcd-1234-abcd-123456789999",target,type:"edit_sheet_fields",edits:[edit("npc_ac","12","13")],issuedAt:now,expiresAt:now+120000});assert.equal(denied.error,"identity_changed");assert.equal(inputs,edits.length);
});
