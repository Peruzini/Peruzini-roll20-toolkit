(function(root){
"use strict";
// Typed field protocol. No selectors, scripts, URLs or arbitrary DevTools methods from MCP.
const VERSION="r20-bridge-1",TYPE="edit_sheet_fields";
const id=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
const field=v=>typeof v==="string"&&/^[a-z][a-z0-9_]{0,127}$/i.test(v)&&!/(?:password|credential|token|cookie|session|authorization|secret)/i.test(v);
const section=v=>typeof v==="string"&&/^[a-z][a-z0-9_-]{0,63}$/i.test(v);
const obj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v,k)=>obj(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const val=v=>typeof v==="string"&&v.length<=8192||typeof v==="boolean";
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function validEdits(edits){
 if(!Array.isArray(edits)||!edits.length||edits.length>20)return false;
 const seen=new Set();
 for(const e of edits){
  if(!exact(e,["section","rowId","field","before","after"])||!field(e.field)||!((e.section===null&&e.rowId===null)||(section(e.section)&&id(e.rowId)))||!val(e.before)||!val(e.after)||typeof e.before!==typeof e.after||same(e.before,e.after))return false;
  // Renaming character changes the identity anchor; use a separate native character-edit workflow.
  if(e.section===null&&e.field.toLowerCase()==="character_name")return false;
  const k=[e.section,e.rowId,e.field.toLowerCase()].join(":");if(seen.has(k))return false;seen.add(k);
 }
 return JSON.stringify(edits).length<=65536;
}
function validCommand(c,now){
 return exact(c,["version","requestId","type","target","edits","issuedAt","expiresAt"])&&c.version===VERSION&&c.type===TYPE&&typeof c.requestId==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.requestId)&&exact(c.target,["campaignId","characterId"])&&id(c.target.campaignId)&&id(c.target.characterId)&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=120000&&validEdits(c.edits);
}
// Runs in the exact verified sheet frame. Only locates/reads/focuses an existing control.
// Does not mutate its value; input is sent through Chrome's native keyboard protocol.
function control(identity,edit,mode,expected,deadline){
 const fail=reason=>({status:"blocked",reason});
 if(Date.now()>=deadline||window.name!==identity.frameName||!identity.characterName)return fail("context");
 const visible=e=>e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none";
 const roots=[...document.querySelectorAll(".charsheet")].filter(r=>visible(r)&&[...r.querySelectorAll('[name="attr_character_name"]')].some(e=>e.closest(".charsheet")===r&&e.value===identity.characterName));
 if(roots.length!==1)return fail("sheet_not_unique");
 const sheet=roots[0],base="attr_"+edit.field.toLowerCase();
 function belongs(e){
  const name=e.name.toLowerCase();
  if(edit.section!==null&&e.name==="attr_repeating_"+edit.section+"_"+edit.rowId+"_"+edit.field)return true;
  if(name!==base)return false;
  const row=e.closest("[data-reprowid],[data-rep-row-id],.repitem");
  const group=e.closest("[data-groupname],fieldset[class*='repeating_'],.repcontainer");
  if(edit.section===null)return !row&&!group;
  if(!row||!group||!sheet.contains(row)||!sheet.contains(group))return false;
  const rid=row.getAttribute("data-reprowid")||row.getAttribute("data-rep-row-id");
  const g=(group.getAttribute("data-groupname")||[...group.classList].find(c=>c.startsWith("repeating_"))||"").replace(/^repeating_/,"");
  return rid===edit.rowId&&g===edit.section;
 }
 const all=[...sheet.querySelectorAll("input[name],textarea[name],select[name]")].filter(e=>e.closest(".charsheet")===sheet&&belongs(e));
 const editable=all.filter(e=>visible(e)&&!e.disabled&&!e.readOnly&&(!e.multiple)&&(!e.closest("[inert]"))&&(e.tagName==="TEXTAREA"||e.tagName==="SELECT"||["text","number","checkbox","radio","search","tel","email","url"].includes(e.type)));
 let e=editable.length===1?editable[0]:null;
 if(editable.length&&editable.every(x=>x.type==="radio")&&typeof expected==="string"){
  const selected=editable.filter(x=>x.checked);
  if(selected.length!==1||selected[0].value!==expected)return fail("radio_value_mismatch");
  const desired=editable.filter(x=>x.value===edit.after);
  if(desired.length!==1)return fail("radio_option_not_unique");
  e=desired[0];
 }
 if(!e)return fail("control_not_unique_or_visible");
 const kind=e.type==="radio"?"radio":e.type==="checkbox"?"checkbox":e.tagName==="SELECT"?"select":"text";
 const read=()=>kind==="radio"?(editable.find(x=>x.checked)?.value??""):kind==="checkbox"?e.checked:e.value;
 if(read()!==expected)return fail("current_value_mismatch");
 if(kind==="checkbox"?typeof edit.after!=="boolean":typeof edit.after!=="string")return fail("type_mismatch");
 if(kind==="text"&&e.type==="number"&&(edit.after!==""&&!Number.isFinite(Number(edit.after))))return fail("invalid_number");
 if(kind==="text"&&e.tagName!=="TEXTAREA"&&/[\r\n]/.test(edit.after))return fail("multiline_not_supported");
 let optionIndex=null;
 if(kind==="select"){
  const options=[...e.options],matched=options.map((o,i)=>({o,i})).filter(x=>x.o.value===edit.after&&!x.o.disabled&&!x.o.parentElement?.disabled);
  if(matched.length!==1||options.some(o=>o.disabled||o.parentElement?.disabled))return fail("select_option_unavailable");
  optionIndex=matched[0].i;if(optionIndex>100)return fail("select_option_unavailable");
 }
 if(mode==="focus"){e.scrollIntoView({block:"nearest",inline:"nearest"});e.focus({preventScroll:true});}
 if((mode==="focus"||mode==="focused")&&(!document.hasFocus()||document.activeElement!==e))return fail("focus_lost");
 return {status:"ready",kind,optionIndex};
}
function createWriter({chromeApi,reader,identity,enabled,clock=Date.now}){
 const KEY="peruziniGeneralWriteSession",store=chromeApi.storage.session;
 let flight=Promise.resolve();const serial=fn=>{const p=flight.then(fn,fn);flight=p.catch(()=>{});return p;};
 const editor=url=>{try{const u=new URL(url);return u.origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(u.pathname)}catch{return false}};
 const match=(a,b)=>a&&b&&a.campaignId===b.campaignId&&a.characterId===b.characterId;
 async function context(deadline){
  if(clock()>=deadline||!await enabled()||!await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"]}))throw Error("access");
  const tabs=(await chromeApi.tabs.query({url:"https://app.roll20.net/*"})).filter(t=>editor(t.url));
  if(tabs.length!==1)throw Error("editor_not_unique");
  const t=tabs[0];
  if(!t.active)throw Error("editor_not_active");
  const first=await reader.scan(t.id),i=first.resolved?.identity;
  if(!i||!identity.targetMatches(first.resolved,i))throw Error("identity");
  return {t,i};
 }
 async function verify(c,deadline,g){
  if(clock()>=deadline||!await enabled()||!await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"]})||!await chromeApi.permissions.contains({permissions:["debugger"]}))throw Error("access");
  const grant=(await store.get(KEY))[KEY],t=await chromeApi.tabs.get(c.t.id);
  if(!grant||grant.sessionId!==g.sessionId||!t.active||t.url!==c.t.url||t.windowId!==c.t.windowId)throw Error("context");
  const w=await chromeApi.windows.get(t.windowId);if(!w.focused)throw Error("window_not_focused");
  const fresh=await reader.scan(t.id),i=fresh.resolved?.identity;
  if(!identity.targetMatches(fresh.resolved,c.i)||i.frameId!==c.i.frameId||i.frameName!==c.i.frameName||i.characterName!==c.i.characterName)throw Error("identity");
 }
 async function locate(c,e,mode,expected,deadline){
  const out=await chromeApi.scripting.executeScript({target:{tabId:c.t.id,frameIds:[c.i.frameId]},func:control,args:[c.i,e,mode,expected,deadline]});
  return out.length===1&&out[0].frameId===c.i.frameId?out[0].result:{status:"blocked",reason:"frame"};
 }
 async function clear(){await store.remove(KEY);}
 return {
  clear,
  arm:()=>serial(async()=>{
   await clear();
   const c=await context(clock()+60000);
   if(!await chromeApi.permissions.contains({permissions:["debugger"]}))return {state:"permission_required"};
   const grant={sessionId:crypto.randomUUID(),target:{campaignId:c.i.campaignId,characterId:c.i.characterId},tabId:c.t.id,windowId:c.t.windowId,url:c.t.url,frameName:c.i.frameName,characterName:c.i.characterName};
   await store.set({[KEY]:grant});return {state:"write_enabled",characterName:c.i.characterName};
  }),
  execute:cmd=>serial(async()=>{
   if(!validCommand(cmd,clock()))throw Error("invalid_command");
   const base={version:VERSION,requestId:cmd.requestId,target:cmd.target};
   const reject=error=>({...base,status:"error",data:null,error});
   const g=(await store.get(KEY))[KEY];if(!g||!match(g.target,cmd.target))return reject("write_session_missing");
   let dbg=null,attempted=false;const results=[];
   try{
    const c=await context(cmd.expiresAt);
    if(!match(c.i,cmd.target)||c.t.id!==g.tabId||c.t.windowId!==g.windowId||c.t.url!==g.url||c.i.frameName!==g.frameName||c.i.characterName!==g.characterName)return reject("identity_changed");
    await verify(c,cmd.expiresAt,g);
    // Validate the whole batch before any edit. Visible controls only.
    for(const e of cmd.edits){const p=await locate(c,e,"probe",e.before,cmd.expiresAt);if(p?.status!=="ready")return reject(p?.reason||"preflight_failed");}
    dbg={tabId:c.t.id};await chromeApi.debugger.attach(dbg,"1.3");
    const send=(method,params)=>chromeApi.debugger.sendCommand(dbg,method,params);
    const key=async(key,code,vk,modifiers=0)=>{
     await send("Input.dispatchKeyEvent",{type:"rawKeyDown",key,code,windowsVirtualKeyCode:vk,modifiers});
     await send("Input.dispatchKeyEvent",{type:"keyUp",key,code,windowsVirtualKeyCode:vk,modifiers});
    };
    for(const e of cmd.edits){
     await verify(c,cmd.expiresAt,g);
     const p=await locate(c,e,"focus",e.before,cmd.expiresAt);if(p?.status!=="ready")throw Error("focus_failed");
     await verify(c,cmd.expiresAt,g);
     const f=await locate(c,e,"focused",e.before,cmd.expiresAt);if(f?.status!=="ready")throw Error("focus_changed");
     attempted=true;
     if(f.kind==="text"){await key("a","KeyA",65,2);if(e.after==="")await key("Backspace","Backspace",8);else await send("Input.insertText",{text:e.after});}
     else if(f.kind==="checkbox"||f.kind==="radio")await key(" ","Space",32);
     else if(f.kind==="select"){await key("Home","Home",36);for(let n=0;n<f.optionIndex;n++)await key("ArrowDown","ArrowDown",40);await key("Enter","Enter",13);}
     await key("Tab","Tab",9);
     await verify(c,cmd.expiresAt,g);
     const check=await locate(c,e,"probe",e.after,cmd.expiresAt);
     if(check?.status!=="ready")throw Error("native_value_not_confirmed");
     results.push({...e,status:"native_input_observed"});
    }
    return {...base,status:"ok",data:{stage:"native_input_observed",persistenceConfirmed:false,results},error:null};
   }catch{return reject(attempted?"write_uncertain_read_before_retry":"precondition_failed");}
   finally{if(dbg)try{await chromeApi.debugger.detach(dbg)}catch{}}
  })
 };
}
const api={validEdits,validCommand,createWriter,control};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniGeneralWrite=api;
})(globalThis);
