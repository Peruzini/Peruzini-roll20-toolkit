const test=require("node:test"),assert=require("node:assert/strict");
const {validEdits,validCommand,validRowAction,validRowCommand,createWriter}=require("../extension/general-write.js");
const now=1000000,target={campaignId:"fixture-game",characterId:"fixture-character"},i={...target,characterName:"Fixture",frameName:"fixture-frame",frameId:7};
const edits=[{section:null,rowId:null,field:"charisma",before:"17",after:"18"},{section:"spell-cantrip",rowId:"fixture-spell",field:"spellrange",before:"",after:"10 ft"},{section:"inventory",rowId:"fixture-item",field:"itemweight",before:"",after:"5"}];
const base={version:"r20-bridge-1",requestId:"12345678-abcd-1234-abcd-123456789abc",target,issuedAt:now,expiresAt:now+120000};
const cmd={...base,type:"edit_sheet_fields",edits};
const create={action:"create",section:"spell-cantrip",rowId:null,anchorField:null,anchorValue:null},remove={action:"remove",section:"spell-cantrip",rowId:"fixture-new",anchorField:"spellname",anchorValue:"Fixture"};
function setup({keyboard=false,focusFail=false,commitMisses=0,postMisses=0,postAmbiguous=false,loseWindow=false,background=false}={}){
 const state={},tab={id:1,windowId:2,url:"https://app.roll20.net/editor/",active:true};
 let focused=null,focusRow=null,rows=[],enabled=true,attached=false,inputs=0,windowFocused=true,activations=0,failActivation=false,mouseClicks=0,tabsSent=0,postProbes=0,commitProbes=0;const sheetIdentity=(keyboard||background)?{...i,sheetMode:"npc"}:i;
 const topDoc="11111111-1111-1111-1111-111111111111",sheetDoc="22222222-2222-2222-2222-222222222222";let liveSheetDoc=sheetDoc;const values=new Map(edits.map(e=>[e.field,e.before]));
 const chromeApi={
  storage:{session:{async get(k){return {[k]:state[k]}},async set(v){Object.assign(state,v)},async remove(k){delete state[k]}}},
  permissions:{contains:async()=>enabled},tabs:{query:async()=>[tab],get:async()=>tab,update:async(id,p)=>{assert.equal(id,1);tab.active=p.active;activations++;}},windows:{get:async()=>({focused:windowFocused}),update:async(id,p)=>{assert.equal(id,2);if(!failActivation)windowFocused=p.focused;activations++;}},
  scripting:{executeScript:async({func,args})=>{
   const [identity,wire,mode,expected]=args;
   const e=func.name==="control"?JSON.parse(wire):wire;
   if(func.name==="control"){assert.equal(typeof wire,"string");assert.deepEqual(e.section===null?[e.section,e.rowId]:[typeof e.section,typeof e.rowId],e.section===null?[null,null]:["string","string"]);}
   if(func.name==="mapFramePoint")return [{frameId:0,documentId:topDoc,result:{status:"ready",x:e.x+100,y:e.y+100}}];
   let result;
   if(func.name==="controlRow"){
    if(mode==="point")focusRow=e;
    result={status:"ready",ids:[...rows],point:{x:50,y:50,width:500,height:500}};
   }else{
    if(mode==="point"&&!keyboard){focused=e.field;focusRow=null;}
    if(mode==="keyboard_focus"&&!focusFail){focused=e.field;focusRow=null;}
    result=values.get(e.field)===expected?{status:"ready",kind:"text",optionIndex:null,point:{x:50,y:50,width:500,height:500},...(keyboard?{route:"keyboard"}:{})}:{status:"blocked",reason:"current_value_mismatch"};
    if(keyboard&&mode==="keyboard_focus"&&focusFail)result={status:"blocked",reason:"keyboard_focus_unconfirmed"};
    if(keyboard&&mode==="focused"&&focused!==e.field)result={status:"blocked",reason:"active_element_mismatch"};
    if(inputs&&mode==="focused"&&expected===e.after&&commitMisses>0)result={status:"blocked",reason:"current_value_mismatch"};
    if(inputs&&mode==="post_input_probe"){
     postProbes++;
     if(commitMisses>0){commitMisses--;commitProbes++;result={status:"blocked",reason:"current_value_mismatch"};}
     else if(postAmbiguous)result={status:"blocked",reason:"control_ambiguous"};
     else if(postMisses>0){postMisses--;result={status:"blocked",reason:"current_value_mismatch"};}
     if(loseWindow)windowFocused=false;
    }
   }
   return [{frameId:7,documentId:liveSheetDoc,result}];
  }},
  debugger:{async attach(d){assert.equal(d.tabId,1);attached=true},async sendCommand(d,method,p){
    assert.equal(d.tabId,1);assert.ok(attached);
    if(method==="Input.dispatchMouseEvent"&&p.type==="mouseReleased")mouseClicks++;
    if(method==="Input.insertText"){inputs++;values.set(focused,p.text)}
    if(method==="Input.dispatchKeyEvent"&&p.key==="Tab"&&p.type==="rawKeyDown")tabsSent++;
    if(method==="Input.dispatchMouseEvent"&&p.type==="mouseReleased"&&focusRow){inputs++;rows=focusRow.action==="create"?[...rows,"fixture-new"]:rows.filter(x=>x!==focusRow.rowId);}
   },async detach(){attached=false}}
 };
 const reader={scan:async()=>({resolved:{identity:sheetIdentity},documents:{0:topDoc,7:liveSheetDoc}})};
 const writer=createWriter({chromeApi,reader,identity:{targetMatches:(r,t)=>r.identity.campaignId===t.campaignId&&r.identity.characterId===t.characterId},enabled:async()=>enabled,clock:()=>now,sleep:async()=>{}});
 return {writer,values,backgroundOptions:{background:true,tabId:1,windowId:2,url:tab.url,topDocumentId:topDoc},replaceDocument:()=>liveSheetDoc="33333333-3333-3333-3333-333333333333",freeze:()=>tab.frozen=true,tabsSent:()=>tabsSent,postProbes:()=>postProbes,commitProbes:()=>commitProbes,mouseClicks:()=>mouseClicks,inputs:()=>inputs,attached:()=>attached,deny:()=>enabled=false,blur:()=>{tab.active=false;windowFocused=false},activations:()=>activations,failActivation:()=>{failActivation=true;windowFocused=false}};
}
test("same typed contract covers inventory, spells, attributes and other sections",async()=>{
 const server=await import("../site/edit-contract.mjs");
 for(const e of [edits,[{...edits[0],field:"session_token"}],[edits[0],edits[0]],[{...edits[0],after:17}],[{...edits[0],script:"x"}]])assert.equal(validEdits(e),server.validEdits(e));
 assert.equal(validCommand(cmd,now),true);assert.equal(validCommand({...cmd,expiresAt:now},now),false);assert.equal(validEdits(edits),true);
 assert.equal(validEdits([{...edits[0],field:"session_token"}]),false);
 assert.equal(validRowAction(create),true);assert.equal(validRowAction(remove),true);assert.equal(validRowAction({...remove,anchorValue:null}),false);
 assert.equal(server.validRowAction(remove),true);
});
test("general session authorizes multiple distinct fields, no repeated pilot grant",async()=>{
 const s=setup();assert.equal((await s.writer.execute(cmd)).status,"error");
 assert.equal((await s.writer.arm()).state,"write_enabled");
 const result=await s.writer.execute(cmd);assert.equal(result.status,"ok");assert.equal(result.data.results.length,3);assert.equal(result.data.persistenceConfirmed,false);assert.equal(s.inputs(),3);assert.equal(s.attached(),false);
 assert.equal((await s.writer.execute({...cmd,edits:[{...edits[0],before:"18",after:"19"}]})).status,"ok");
 assert.equal(s.inputs(),4);
 await s.writer.clear();assert.equal((await s.writer.execute(cmd)).status,"error");
});
test("one mismatched expected value blocks entire batch before native input",async()=>{
 const s=setup();await s.writer.arm();s.values.set("spellrange","already changed");assert.equal((await s.writer.execute(cmd)).status,"error");assert.equal(s.inputs(),0);assert.equal(s.attached(),false);
});
test("generic repeating rows can be created or removed, native row result not persistence",async()=>{
 const s=setup();await s.writer.arm();
 for(const rowAction of [create,remove]){
  const command={...base,type:"manage_sheet_row",rowAction};assert.equal(validRowCommand(command,now),true);
  const result=await s.writer.execute(command);assert.equal(result.status,"ok");assert.equal(result.data.rowId,"fixture-new");assert.equal(result.data.persistenceConfirmed,false);
 }
 assert.equal(s.inputs(),2);assert.equal(s.attached(),false);
});
test("permission loss and cancellation prevent input",async()=>{const s=setup();await s.writer.arm();s.deny();assert.equal((await s.writer.execute(cmd)).status,"error");assert.equal(s.inputs(),0);});

test("foreground mode never activates editor when another tab has focus",async()=>{
 const s=setup();await s.writer.arm();s.blur();
 const result=await s.writer.execute(cmd);
 assert.equal(result.error,"precondition:activation:editor_not_active");assert.equal(s.activations(),0);assert.equal(s.inputs(),0);
});
test("failure to regain focus reports exact stage and never types",async()=>{
 const s=setup();await s.writer.arm();s.failActivation();
 const result=await s.writer.execute(cmd);assert.equal(result.error,"precondition:activation:window_not_focused");assert.equal(s.inputs(),0);
});
test("preflight reports indexed exact field mismatch",async()=>{
 const s=setup();await s.writer.arm();s.values.set("spellrange","different");
 const result=await s.writer.execute(cmd);assert.equal(result.error,"preflight[1]:current_value_mismatch");assert.equal(s.inputs(),0);
});

test("10F9 verified keyboard focus uses native input without any mouse click",async()=>{const s=setup({keyboard:true});await s.writer.arm();const r=await s.writer.execute({...cmd,edits:[edits[0]]});assert.equal(r.status,"ok");assert.equal(s.inputs(),1);assert.equal(s.mouseClicks(),0);assert.equal(s.values.get("charisma"),"18");});
test("10F9 failed keyboard focus blocks data input",async()=>{const s=setup({keyboard:true,focusFail:true});await s.writer.arm();const r=await s.writer.execute({...cmd,edits:[edits[0]]});assert.equal(r.error,"precondition:field_focus:field_keyboard_focus_unconfirmed");assert.equal(s.inputs(),0);assert.equal(s.mouseClicks(),0);});

test("10G5A delayed commit and post-input recover without retyping",async()=>{const s=setup({keyboard:true,commitMisses:2,postMisses:1});await s.writer.arm();const r=await s.writer.execute({...cmd,edits:[edits[0]]});assert.equal(r.status,"ok");assert.equal(s.inputs(),1);assert.equal(s.tabsSent(),1);assert.equal(s.commitProbes(),2);assert.ok(s.postProbes()>=5);});
test("10G5A persistent mismatch stops before next field",async()=>{const s=setup({keyboard:true,commitMisses:99});await s.writer.arm();const r=await s.writer.execute(cmd);assert.equal(r.error,"write_uncertain_read_before_retry:commit_input:native_value_not_confirmed");assert.equal(s.inputs(),1);assert.equal(s.tabsSent(),0);assert.equal(s.commitProbes(),5);});
test("10G5A ambiguous readback stops immediately",async()=>{const s=setup({keyboard:true,postAmbiguous:true});await s.writer.arm();const r=await s.writer.execute(cmd);assert.equal(r.error,"write_uncertain_read_before_retry:post_input:native_value_not_confirmed");assert.equal(s.inputs(),1);assert.equal(s.postProbes(),1);assert.equal(s.writer.diagnostic().reason,"control_ambiguous");});
test("10G5A focus loss prevents further input",async()=>{const s=setup({keyboard:true,postMisses:1,loseWindow:true});await s.writer.arm();const r=await s.writer.execute(cmd);assert.equal(r.error,"write_uncertain_read_before_retry:post_input:window_not_focused");assert.equal(s.inputs(),1);assert.equal(s.postProbes(),1);});

test("11G7C background existing NPC writes without tab or window activation",async()=>{const s=setup({background:true});s.blur();assert.equal((await s.writer.arm(s.backgroundOptions)).state,"write_enabled");const r=await s.writer.execute({...cmd,edits:[edits[0]]});assert.equal(r.status,"ok");assert.equal(s.inputs(),1);assert.equal(s.activations(),0);assert.equal(s.attached(),false);});
test("11G7C replaced document or frozen tab fails without native input",async()=>{for(const change of [s=>s.replaceDocument(),s=>s.freeze()]){const s=setup({background:true});await s.writer.arm(s.backgroundOptions);change(s);const r=await s.writer.execute({...cmd,edits:[edits[0]]});assert.equal(r.status,"error");assert.equal(s.inputs(),0);assert.equal(s.activations(),0);}});
