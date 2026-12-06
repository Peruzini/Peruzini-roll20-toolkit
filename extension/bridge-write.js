(function(root){
"use strict";
const VERSION="r20-bridge-1",TYPE="fill_backpack_weight",NAME="Mochila",VALUE="5";
const id=x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x);
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const norm=x=>typeof x==="string"?x.normalize("NFKC").trim().toLowerCase():"";
const match=(a,b)=>a&&b&&a.campaignId===b.campaignId&&a.characterId===b.characterId;
function validCommand(c,now){
 return exact(c,["version","requestId","type","target","rowId","issuedAt","expiresAt"])&&c.version===VERSION&&c.type===TYPE&&typeof c.requestId==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.requestId)&&exact(c.target,["campaignId","characterId"])&&id(c.target.campaignId)&&id(c.target.characterId)&&id(c.rowId)&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=60000;
}
function selectRow(snapshot){
 if(snapshot?.schemaVersion!=="0.3.0"||snapshot.coverage?.status!=="partial")throw Error("snapshot_invalid");
 const rows=snapshot.repeated?.equipment?.rows;
 if(!Array.isArray(rows))throw Error("inventory_unavailable");
 const backpacks=rows.filter(r=>r.sourceSection==="inventory"&&norm(r.fields?.itemname)==="mochila");
 if(backpacks.length!==1)throw Error("backpack_not_unique");
 const row=backpacks[0];
 if(!id(row.rowId)||row.fields.itemweight!==""||row.conflicts?.some(k=>["itemname","itemweight"].includes(k)))throw Error("weight_not_eligible");
 return row.rowId;
}
// Executed only in the identified sheet frame; no arbitrary selectors, script or values from the server.
function editDom(identity,rowId,mode,expiresAt){
 const doc=document,norm=x=>typeof x==="string"?x.normalize("NFKC").trim().toLowerCase():"";
 const fail=reason=>({status:"blocked",reason});
 if(!["probe","apply"].includes(mode)||Date.now()>=expiresAt||!identity?.frameName||window.name!==identity.frameName||!/^[-A-Za-z0-9_]{1,128}$/.test(rowId))return fail("context");
 const visible=e=>e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none";
 const roots=[...doc.querySelectorAll(".charsheet")].filter(r=>[...r.querySelectorAll('input[name="attr_character_name"]')].some(e=>e.closest(".charsheet")===r&&visible(e)&&e.value===identity.characterName));
 if(roots.length!==1)return fail("sheet_not_unique");
 const sheet=roots[0];
 // Select the control, not duplicate wrapper nodes bearing the same repeating-row ID.
 function belongs(e,field){
  const qualified="attr_repeating_inventory_"+rowId+"_"+field;
  if(e.name===qualified)return true;
  if(e.name!=="attr_"+field)return false;
  const row=e.closest("[data-reprowid],[data-rep-row-id],.repitem");
  if(!row||!sheet.contains(row)||(row.getAttribute("data-reprowid")||row.getAttribute("data-rep-row-id"))!==rowId)return false;
  const group=row.closest("[data-groupname],fieldset[class*='repeating_'],.repcontainer");
  if(!group||!sheet.contains(group))return false;
  return (group.getAttribute("data-groupname")||[...group.classList].find(c=>c==="repeating_inventory")||"").replace(/^repeating_/,"")==="inventory";
 }
 const controls=[...sheet.querySelectorAll("input[name],textarea[name]")].filter(e=>e.closest(".charsheet")===sheet);
 const names=controls.filter(e=>belongs(e,"itemname")),weights=controls.filter(e=>belongs(e,"itemweight"));
 if(!names.length||names.some(e=>norm(e.value)!=="mochila"))return fail("name_mismatch");
 if(weights.length!==1)return fail("weight_control_not_unique");
 const e=weights[0];
 if(!(e instanceof HTMLInputElement)||!["text","number"].includes(e.type)||!visible(e)||e.disabled||e.readOnly||e.value!=="")return fail("weight_not_empty_or_visible");
 if(mode==="probe")return {status:"ready"};
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set;
 if(!setter)return fail("setter_unavailable");
 e.focus();
 if(Date.now()>=expiresAt||!e.isConnected||!belongs(e,"itemweight")||e.value!==""||e.disabled||e.readOnly||!visible(e)||names.some(n=>!n.isConnected||norm(n.value)!=="mochila"))return fail("context_changed");
 try{
  setter.call(e,"5");e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));e.blur();
  return {status:e.value==="5"?"dom_updated":"uncertain"};
 }catch{return {status:"uncertain"};}
}
function createWriter({chromeApi,reader,identity,enabled,clock=Date.now}){
 const KEY="peruziniWriteGrant05";
 const storage=chromeApi.storage.session;
 let flight=Promise.resolve();
 const serial=fn=>{const p=flight.then(fn,fn);flight=p.catch(()=>{});return p;};
 const editor=url=>{try{const u=new URL(url);return u.origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(u.pathname)}catch{return false}};
 async function context(expiresAt){
  if(clock()>=expiresAt||!await enabled()||!await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"]}))throw Error("permission_or_expiry");
  const tabs=(await chromeApi.tabs.query({url:"https://app.roll20.net/*"})).filter(t=>editor(t.url));
  if(tabs.length!==1)throw Error("editor_not_unique");
  const t=tabs[0],check=async()=>{const live=await chromeApi.tabs.get(t.id);if(clock()>=expiresAt||!await enabled()||!await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"]})||live.id!==t.id||live.windowId!==t.windowId||live.url!==t.url||!editor(live.url))throw Error("context_changed");};
  await check();const first=await reader.scan(t.id),i=first.resolved?.identity;
  if(!i||!identity.targetMatches(first.resolved,i))throw Error("identity_unavailable");
  const snapshot=await reader.read(t.id,first,check);await check();
  if(!match(snapshot.identity,i)||snapshot.identity.characterName!==i.characterName)throw Error("identity_changed");
  return {t,i,snapshot,check};
 }
 async function inject(c,rowId,mode,expiresAt){
  await c.check();
  const last=await reader.scan(c.t.id),i=last.resolved?.identity;
  if(!identity.targetMatches(last.resolved,c.i)||i.frameId!==c.i.frameId||i.frameName!==c.i.frameName||i.characterName!==c.i.characterName)throw Error("identity_changed");
  await c.check();
  const out=await chromeApi.scripting.executeScript({target:{tabId:c.t.id,frameIds:[c.i.frameId]},func:editDom,args:[c.i,rowId,mode,expiresAt]});
  if(out.length!==1||out[0].frameId!==c.i.frameId||!out[0].result)throw Error("response_unavailable");
  return out[0].result;
 }
 async function clear(){await storage.remove(KEY);}
 return {
  clear:()=>serial(clear),
  arm:()=>serial(async()=>{
   await clear();
   const expiresAt=clock()+300000,c=await context(expiresAt),rowId=selectRow(c.snapshot);
   const probe=await inject(c,rowId,"probe",expiresAt);
   if(probe.status!=="ready")return {state:"write_blocked",reason:probe.reason||"probe_failed"};
   const grant={target:{campaignId:c.i.campaignId,characterId:c.i.characterId},rowId,tabId:c.t.id,windowId:c.t.windowId,url:c.t.url,frameId:c.i.frameId,frameName:c.i.frameName,characterName:c.i.characterName,expiresAt};
   await storage.set({[KEY]:grant});
   return {state:"write_armed",characterName:c.i.characterName,expiresAt};
  }),
  execute:cmd=>serial(async()=>{
   if(!validCommand(cmd,clock()))throw Error("invalid_write_command");
   const base={version:VERSION,requestId:cmd.requestId,target:cmd.target};
   const reject=error=>({...base,status:"error",data:null,error});
   const g=(await storage.get(KEY))[KEY];
   if(!g||g.expiresAt<=clock()||!match(g.target,cmd.target)||g.rowId!==cmd.rowId)return reject("grant_missing_or_mismatch");
   // Consume before mutation, including if any subsequent step fails. Never retry.
   await clear();
   const expiresAt=Math.min(g.expiresAt,cmd.expiresAt);
   let attempted=false;
   try{
    const c=await context(expiresAt);
    if(!match(c.i,cmd.target)||c.i.characterName!==g.characterName||c.i.frameId!==g.frameId||c.i.frameName!==g.frameName||c.t.id!==g.tabId||c.t.windowId!==g.windowId||c.t.url!==g.url||selectRow(c.snapshot)!==cmd.rowId)return reject("identity_or_weight_changed");
    const probe=await inject(c,cmd.rowId,"probe",expiresAt);
    if(probe.status!=="ready")return reject(probe.reason||"probe_failed");
    attempted=true;const out=await inject(c,cmd.rowId,"apply",expiresAt);
    if(out.status==="blocked")return reject(out.reason||"blocked");
    if(out.status!=="dom_updated")return reject("write_uncertain_read_before_retry");
    // DOM value is not evidence of storage persistence.
    return {...base,status:"ok",data:{rowId:cmd.rowId,itemName:NAME,before:"",after:VALUE,unit:"lb",stage:"dom_updated",persistenceConfirmed:false},error:null};
   }catch{return reject(attempted?"write_uncertain_read_before_retry":"precondition_failed");}
  })
 };
}
const api={createWriter,validCommand,selectRow,editDom};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniBridgeWrite=api;
})(globalThis);
