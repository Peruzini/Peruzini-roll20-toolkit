(function(root){"use strict";
const id=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
const name=v=>typeof v==="string"&&v.length>=1&&v.length<=160&&v.trim()===v&&!/[\u0000-\u001f]/.test(v);
const validSpec=q=>!!q&&Object.keys(q).length===3&&id(q.parentFolderId)&&name(q.name)&&["folder","npc"].includes(q.kind);
const norm=v=>v.normalize("NFC").toLocaleLowerCase("pt-BR");
const direct=(p,q)=>q.kind==="folder"?p.folders.filter(x=>x.parentFolderId===q.parentFolderId).map(x=>({id:x.folderId,name:x.folderName})):p.members.filter(x=>x.folderId===q.parentFolderId).map(x=>({id:x.characterId,name:x.characterName}));
const allIds=p=>new Set([...p.folders.map(x=>x.folderId),...p.members.map(x=>x.characterId)]);
// Native UI adapter. No Roll20 model/API calls, no drag, no global Add,
// no permission/token edits. Unknown UI is a blocker, not a fallback.
async function controlCreation(a,stage){
 const fail=reason=>({state:"blocked",reason});
 try{
  if(!a||typeof a.nonce!=="string"||Date.now()>=a.deadline)return fail("deadline");
  const all=(e,s)=>Array.from(e.querySelectorAll(s));
  const visible=e=>!!(e?.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none");
  const enabled=e=>visible(e)&&!e.disabled&&e.getAttribute("aria-disabled")!=="true"&&!e.closest("[inert]");
  const text=e=>String(e.textContent??"").trim().replace(/\s+/g," ").toLowerCase();
  const click=e=>{if(!enabled(e))return false;e.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});const r=e.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);if(!hit||(hit!==e&&!e.contains(hit)))return false;e.click();return true};
  const roots=all(document,"#journalfolderroot").filter(visible);if(roots.length!==1)return fail("journal_missing");
  const folders=all(roots[0],"li.dd-folder[data-globalfolderid]");
  const rootsById=folders.filter(e=>e.getAttribute("data-globalfolderid")===a.rootId&&Array.from(e.children).some(h=>h.classList.contains("dd-content")&&text(h)==="peruzini npc"));
  const parents=folders.filter(e=>e.getAttribute("data-globalfolderid")===a.parentFolderId);
  if(rootsById.length!==1||parents.length!==1||!(rootsById[0]===parents[0]||rootsById[0].contains(parents[0])))return fail("parent_unverified");
  const parent=parents[0],dialogs=all(document,".ui-dialog").filter(visible);
  const menuSelector='[role="menu"],.context-menu-list,.context-menu,.contextmenu,.contextMenu,[data-context-menu]';
  const menus=()=>all(document,menuSelector).filter(visible).filter((e,i,arr)=>!arr.some(x=>x!==e&&x.contains(e)));
  const folderLabels=["add subfolder","create subfolder","add folder","create folder","adicionar subpasta","criar subpasta","adicionar pasta","criar pasta"];
  const characterLabels=["add character","create character","adicionar personagem","criar personagem"];
  const handoutLabels=["add handout","create handout","adicionar handout","criar handout","adicionar documento","criar documento","adicionar folheto","criar folheto"];
  const allLabels=[...folderLabels,...characterLabels,...handoutLabels];
  const actions=()=>all(document,'[role="menuitem"],button,a,li,[data-action]').filter(e=>enabled(e)&&allLabels.includes(text(e))).filter((e,i,arr)=>!arr.some(x=>x!==e&&e.contains(x)));
  // For an undocumented class, require a newly visible contextual cluster
  // with at least two distinct creation actions, outside the Journal tree,
  // positioned near the right-click. Never select a global Add button.
  const contextual=(node,owned)=>{
   if(owned.baseline.includes(node)||roots[0].contains(node))return null;
   for(let p=node.parentElement;p&&p!==document.body;p=p.parentElement){
    if(!visible(p)||roots[0].contains(p))continue;
    const r=p.getBoundingClientRect(),style=getComputedStyle(p);
    if(r.width>600||r.height>600||r.width<=0||r.height<=0)continue;
    const near=owned.x>=r.left-80&&owned.x<=r.right+80&&owned.y>=r.top-80&&owned.y<=r.bottom+80;
    if(!near)continue;
    const known=p.matches(menuSelector),positioned=["absolute","fixed"].includes(style.position);
    if(!known&&!positioned)continue;
    const list=actions().filter(x=>p.contains(x)&&!owned.baseline.includes(x));
    const groups=[folderLabels,characterLabels,handoutLabels].filter(ls=>list.some(x=>ls.includes(text(x)))).length;
    if(known&&list.length||positioned&&groups>=2)return p;
   }
   return null;
  };
  const key="__peruziniNpcCreate11D";
  if(stage==="menu"){
   if(dialogs.length||menus().length||globalThis[key])return fail("ui_busy");
   const headers=Array.from(parent.children).filter(e=>e.classList.contains("dd-content")&&enabled(e));
   if(headers.length!==1)return fail("parent_control");
   // Check names directly as well as policy inventory; archived entries
   // must not be silently duplicated. Refuse ambiguous name controls.
   const ownLists=Array.from(parent.children).filter(e=>e.tagName==="OL"&&e.classList.contains("dd-list"));
   if(ownLists.length>1||ownLists.some(e=>!visible(e)))return fail("parent_collapsed");
   const names=a.kind==="folder"?folders.filter(e=>e.parentElement===ownLists[0]).map(e=>Array.from(e.children).filter(h=>h.classList.contains("dd-content"))):all(parent,"[data-itemid]").filter(e=>e.closest("[data-globalfolderid]")===parent&&e.classList.contains("character")&&!e.classList.contains("handout")).map(e=>all(e,".name").filter(n=>n.closest("[data-itemid]")===e));
   if(names.some(n=>n.length!==1||!n[0].textContent.trim()))return fail("duplicate_check_unverified");
   if(names.some(n=>n[0].textContent.trim().normalize("NFC").toLocaleLowerCase("pt-BR")===a.name.normalize("NFC").toLocaleLowerCase("pt-BR")))return fail("name_exists");
   const h=headers[0];h.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
   const r=h.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);
   if(!hit||(hit!==h&&!h.contains(hit)))return fail("parent_obstructed");
   globalThis[key]={nonce:a.nonce,parent,chosen:false,edited:false,named:false,sheet:false,x,y,header:h,baseline:actions()};
   return {state:"menu_pointer",x,y};
  }
  const owned=globalThis[key];if(!owned||owned.nonce!==a.nonce||owned.parent!==parent)return fail("ownership");
  if(stage==="menu_pointer"){
   const h=owned.header;if(!enabled(h)||h.parentElement!==parent)return fail("parent_control");
   const r=h.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);
   if(Math.abs(x-owned.x)>1||Math.abs(y-owned.y)>1||!hit||(hit!==h&&!h.contains(hit)))return fail("parent_pointer_changed");
   return {state:"menu_pointer",x,y};
  }
  if(stage==="choose"){
   if(owned.chosen||dialogs.length)return fail("ui_busy");
   const labels=a.kind==="folder"?folderLabels:characterLabels;
   let found=false;
   // A bounded wait for the same menu, not a second Journal scan or click.
   for(let n=0;n<10&&Date.now()<a.deadline;n++){
    if(!parent.isConnected||globalThis[key]!==owned||all(document,".ui-dialog").some(visible))return fail("ui_busy");
    const candidates=actions().map(node=>({node,menu:contextual(node,owned)})).filter(v=>v.menu);
    const containers=[...new Set(candidates.map(v=>v.menu))].filter((e,i,arr)=>!arr.some(x=>x!==e&&e.contains(x)));
    if(containers.length>1)return fail("context_menu_ambiguous");
    if(containers.length===1){
     found=true;
     const nodes=candidates.filter(v=>containers[0].contains(v.node)&&labels.includes(text(v.node))).map(v=>v.node);
     if(nodes.length>1)return fail("create_control_ambiguous");
     if(nodes.length===1){
      owned.chosen=true;
      if(!click(nodes[0]))return fail("create_control_obstructed");
      return {state:"create_dispatched"};
     }
    }
    await new Promise(r=>setTimeout(r,120));
   }
   return fail(found?"create_control_unverified":"context_menu_missing");
  }
  if(!owned.chosen)return fail("creation_not_dispatched");
  const exactDialog=d=>{const ids=[d,...all(d,"[data-characterid],[data-character-id]").filter(e=>e.closest(".ui-dialog")===d)].flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);return ids.length>0&&ids.every(x=>x===a.newId)};
  if(stage==="open_new"){
   if(a.kind!=="npc"||!a.newId||dialogs.length)return fail("open_scope");
   const rows=all(parent,"[data-itemid]").filter(e=>e.closest("[data-globalfolderid]")===parent&&e.getAttribute("data-itemid")===a.newId&&e.classList.contains("character"));
   const names=rows.length===1?all(rows[0],".name").filter(e=>e.closest("[data-itemid]")===rows[0]&&enabled(e)):[];
   if(names.length!==1||!click(names[0]))return fail("new_character_control");
   return {state:"opened"};
  }
  if(stage==="name"){
   if(owned.named)return fail("name_already_attempted");
   let container;
   if(a.kind==="npc"){
    if(!a.newId||dialogs.length!==1||!exactDialog(dialogs[0]))return fail("new_dialog_unverified");container=dialogs[0];
   }else if(a.newId){
    const rows=folders.filter(e=>e.getAttribute("data-globalfolderid")===a.newId&&e.parentElement?.parentElement===parent);
    if(rows.length!==1||dialogs.length)return fail("new_folder_control");container=rows[0];
   }else{
    if(dialogs.length!==1)return fail("folder_dialog_unverified");
    const d=dialogs[0],title=all(d,".ui-dialog-title").filter(visible);
    if(title.length!==1||!["add folder","new folder","create folder","add subfolder","create subfolder","nova pasta","criar pasta","adicionar pasta","criar subpasta"].includes(text(title[0])))return fail("folder_dialog_unverified");container=d;
   }
   const scope=e=>a.kind==="folder"&&a.newId?e.closest("[data-globalfolderid]")===container:e.closest(".ui-dialog")===container;
   const inputs=all(container,'input[type="text"],input:not([type])').filter(e=>scope(e)&&enabled(e)&&!e.readOnly&&(a.kind==="folder"||["name","character_name"].includes(e.name)));
   if(inputs.length!==1)return fail("name_control_unverified");
   const saves=all(container,'button,a,input[type="submit"]').filter(e=>scope(e)&&enabled(e)&&["save","save changes","ok","create","add","salvar","salvar alterações","criar","adicionar"].includes(text(e)||String(e.value??"").toLowerCase()));
   if(saves.length!==1)return fail("save_control_unverified");
   const input=inputs[0];owned.named=true;
   input.focus();if(document.activeElement!==input)return fail("name_focus");
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,a.name);
   input.dispatchEvent(new Event("input",{bubbles:true}));input.dispatchEvent(new Event("change",{bubbles:true}));
   if(input.value!==a.name||!click(saves[0]))return fail("name_commit_uncertain");
   return {state:"name_dispatched"};
  }
  if(a.kind!=="npc"||!a.newId||dialogs.length!==1||!exactDialog(dialogs[0]))return fail("new_dialog_unverified");
  const d=dialogs[0],controls=all(d,'button,a,[role="tab"]').filter(e=>e.closest(".ui-dialog")===d&&enabled(e));
  if(stage==="edit"){
   if(owned.edited)return fail("edit_already_attempted");
   const edits=controls.filter(e=>["edit","editar"].includes(text(e)));if(edits.length!==1)return fail("edit_control_unverified");
   owned.edited=true;return click(edits[0])?{state:"edit_dispatched"}:fail("edit_obstructed");
  }
  if(stage==="sheet"){
   if(owned.sheet)return fail("sheet_already_attempted");
   const tabs=controls.filter(e=>["character sheet","ficha de personagem","ficha do personagem","ficha de personagem (classic)"].includes(text(e))).filter((e,i,arr)=>!arr.some(x=>x!==e&&e.contains(x)));
   if(tabs.length!==1)return fail("sheet_control_unverified");
   owned.sheet=true;return click(tabs[0])?{state:"sheet_dispatched"}:fail("sheet_obstructed");
  }
  if(stage==="close"){
   const b=all(d,".ui-dialog-titlebar-close").filter(e=>e.closest(".ui-dialog")===d&&enabled(e));if(b.length!==1||!click(b[0]))return fail("close_unconfirmed");return {state:"close_dispatched"};
  }
  return fail("stage");
 }catch{return fail("native_control_unverified")}
}
function chooseNpcMode(expected){
 try{
  const visible=e=>!!(e?.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none");
  const roots=Array.from(document.querySelectorAll(".charsheet")).filter(visible);
  if(roots.length!==1)return false;const r=roots[0],owner=r.closest("[data-characterid],[data-character-id]");
  const ids=[r,owner].filter(Boolean).flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);
  if(ids.length?!ids.every(x=>x===expected.characterId):!expected.frameName||window.name!==expected.frameName)return false;
  const names=[...new Set(Array.from(r.querySelectorAll('[name="attr_character_name"]')).map(e=>String(e.value??"").trim()).filter(Boolean))];
  if(names.length!==1||names[0]!==expected.characterName)return false;
  const toggles=Array.from(r.querySelectorAll('input[name="attr_npc"]')).filter(e=>visible(e)&&!e.disabled&&!e.readOnly&&!e.closest("[inert]")&&(e.type==="checkbox"&&!e.checked&&e.value==="1"||e.type==="radio"&&e.value==="1"&&!e.checked));
  if(toggles.length!==1)return false;const t=toggles[0];t.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});const b=t.getBoundingClientRect(),hit=document.elementFromPoint((b.left+b.right)/2,(b.top+b.bottom)/2);if(hit!==t)return false;t.click();return true;
 }catch{return false}
}
function createCreator({policy,adapter,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 const result=(c,data)=>({version:c.version,requestId:c.requestId,target:c.target,status:"ok",data,error:null});
 const error=(c,reason)=>({version:c.version,requestId:c.requestId,target:c.target,status:"error",data:null,error:reason});
 return async c=>{
  const q=c.createSpec;if(!validSpec(q)||c.expiresAt<=clock())return error(c,"npc_create_invalid");
  let started=false,completed=false,attempted=false;
  try{
   const session=await policy.prepareCreation(q,c.expiresAt);if(!session)return error(c,"npc_create_scope_blocked");
   const before=session.preview,prior=allIds(before),matches=direct(before,q).filter(x=>norm(x.name)===norm(q.name));
   if(matches.length)return error(c,matches.length===1?"npc_create_name_exists":"npc_create_name_ambiguous");
   if(!await policy.beginCreation(session,c.requestId,c.target))return error(c,"npc_create_scope_blocked");started=true;
   const guard=async()=>{if(clock()>=c.expiresAt)throw Error("deadline");const p=await policy.creationSnapshot(session);if(!p)throw Error("scope_changed");return p};
   const arg={nonce:c.requestId,rootId:session.rootId,parentFolderId:q.parentFolderId,kind:q.kind,name:q.name,deadline:c.expiresAt};
   const findNew=async()=>{const p=await guard(),found=direct(p,q).filter(x=>!prior.has(x.id));if(found.length>1)throw Error("multiple_new_entries");return found[0]??null};
   const assertNew=async id=>{const e=await findNew();if(!e||e.id!==id)throw Error("new_entry_changed");return e};
   const step=async(stage,newId=null)=>{if(newId)await assertNew(newId);else await guard();const r=await adapter.control(session.context,{...arg,newId},stage);if(r?.state==="blocked"||!r)throw Error(r?.reason??"native_control_unverified");return r.state};
   // Hold the durable flight from the first native UI action. A partial
   // mouse dispatch may leave a contextual menu open even without creation.
   attempted=true;if(await step("menu")!=="menu_requested")throw Error("context_menu_unverified");if(await step("choose")!=="create_dispatched")throw Error("create_control_unverified");
   let entry=null;
   for(let n=0;n<8&&!entry;n++){entry=await findNew();if(!entry)await sleep(200);}
   if(q.kind==="folder"&&!entry){await step("name");for(let n=0;n<12&&!entry;n++){entry=await findNew();if(!entry)await sleep(200);}}
   if(!entry)throw Error("new_entry_unobserved");
   const newId=entry.id;
   if(q.kind==="npc"){
    // Only the newly observed ID may be opened, renamed, or converted.
    let state=await adapter.dialog(session.context,newId);
    if(state==="none"){await step("open_new",newId);await sleep(250);state=await adapter.dialog(session.context,newId);}
    if(state!=="owned")throw Error("new_dialog_unverified");
   }
   if(entry.name!==q.name){
    if(q.kind==="npc"){
     await assertNew(newId);let named=await adapter.control(session.context,{...arg,newId},"name");
     if(named?.state==="blocked"&&named.reason==="name_control_unverified"){await step("edit",newId);await sleep(250);await step("name",newId);}
     else if(named?.state!=="name_dispatched")throw Error(named?.reason??"name_commit_uncertain");
    }else await step("name",newId);
    for(let n=0;n<12;n++){entry=await findNew();if(entry?.id===newId&&entry.name===q.name)break;await sleep(200);}
   }
   if(entry?.id!==newId||entry.name!==q.name)throw Error("name_unconfirmed");
   if(q.kind==="npc"){
    await assertNew(newId);let observed=await adapter.identity(session.context,newId,q.name);
    if(!observed){await step("sheet",newId);for(let n=0;n<12&&!observed;n++){await guard();observed=await adapter.identity(session.context,newId,q.name);if(!observed)await sleep(200);}}
    if(!observed)throw Error("new_identity_unverified");
    if(observed.sheetMode==="pc"){await assertNew(newId);const current=await adapter.identity(session.context,newId,q.name);if(!current||current.sheetMode!=="pc"||current.characterId!==newId||current.frameId!==observed.frameId||current.frameName!==observed.frameName)throw Error("new_identity_changed");if(!await adapter.mode(session.context,current))throw Error("npc_mode_control_unverified");for(let n=0;n<12;n++){await guard();observed=await adapter.identity(session.context,newId,q.name);if(observed?.sheetMode==="npc")break;await sleep(200);}}
    if(observed?.sheetMode!=="npc")throw Error("npc_mode_unconfirmed");
    await step("close",newId);for(let n=0;n<12;n++){await guard();if(await adapter.dialog(session.context,newId)==="none")break;await sleep(200);}
    if(await adapter.dialog(session.context,newId)!=="none")throw Error("close_unconfirmed");
   }
   entry=await findNew();if(entry?.id!==newId||entry.name!==q.name)throw Error("new_entry_unconfirmed");
   if(!await adapter.release(session.context,c.requestId))throw Error("release_unconfirmed");await policy.clearFlight();completed=true;
   return result(c,{stage:"native_journal_creation_observed",kind:q.kind,parentFolderId:q.parentFolderId,entryId:newId,name:q.name,npcModeConfirmed:q.kind==="npc",persistenceConfirmed:false});
  }catch(e){const reason=/^[a-z_]{1,64}$/.test(e?.message??"")?e.message:"native_creation_uncertain";return error(c,(attempted?"npc_create_uncertain:":"npc_create_blocked:")+reason);}
  finally{if(started&&!attempted&&!completed)await policy.clearFlight();}
 };
}
function nativeAdapter({chromeApi,reader,identity}){
 const inject=async(ctx,func,args,frameId=0)=>{const t=await chromeApi.tabs.get(ctx.tabId);if(!t.active||t.windowId!==ctx.windowId||t.url!==ctx.url)return null;const r=await chromeApi.scripting.executeScript({target:{tabId:ctx.tabId,frameIds:[frameId]},func,args});return r.length===1&&r[0].frameId===frameId?r[0].result:null};
 return {
  control:async(ctx,a,s)=>{
   if(s!=="menu")return inject(ctx,controlCreation,[a,s]);
   const p=await inject(ctx,controlCreation,[a,"menu"]);
   if(p?.state!=="menu_pointer")return p;
   const target={tabId:ctx.tabId};let attached=false;
   try{
    if(!await chromeApi.permissions.contains({permissions:["debugger"]}))return {state:"blocked",reason:"debugger_permission_missing"};
    await chromeApi.debugger.attach(target,"1.3");attached=true;
    const live=await chromeApi.tabs.get(ctx.tabId);
    if(!live.active||live.windowId!==ctx.windowId||live.url!==ctx.url||!await chromeApi.permissions.contains({permissions:["debugger"]}))return {state:"blocked",reason:"parent_pointer_changed"};
    const w=await chromeApi.windows.get(ctx.windowId);if(!w.focused)return {state:"blocked",reason:"window_not_focused"};
    const again=await inject(ctx,controlCreation,[a,"menu_pointer"]);
    if(again?.state!=="menu_pointer"||again.x!==p.x||again.y!==p.y||!Number.isFinite(p.x)||!Number.isFinite(p.y))return {state:"blocked",reason:"parent_pointer_changed"};
    await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mousePressed",x:p.x,y:p.y,button:"right",buttons:2,clickCount:1});
    await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mouseReleased",x:p.x,y:p.y,button:"right",buttons:0,clickCount:1});
    return {state:"menu_requested"};
   }catch{return {state:"blocked",reason:attached?"context_menu_input_failed":"debugger_attach_failed"}}
   finally{if(attached)try{await chromeApi.debugger.detach(target)}catch{}}
  },
  dialog:(ctx,id)=>inject(ctx,id=>{const ds=Array.from(document.querySelectorAll(".ui-dialog")).filter(d=>d.getClientRects().length&&getComputedStyle(d).visibility==="visible"&&getComputedStyle(d).display!=="none");if(!ds.length)return "none";if(ds.length!==1)return "foreign";const d=ds[0],ids=[d,...Array.from(d.querySelectorAll("[data-characterid],[data-character-id]")).filter(e=>e.closest(".ui-dialog")===d)].flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);return ids.length&&ids.every(x=>x===id)?"owned":"foreign"},[id]),
  identity:async(ctx,id,name)=>{const s=await reader.scan(ctx.tabId),i=s.resolved?.identity;return identity.targetMatches(s.resolved,{campaignId:"21274538",characterId:id})&&i.characterName===name?i:null},
  mode:(ctx,i)=>inject(ctx,chooseNpcMode,[i],i.frameId),
  release:(ctx,nonce)=>inject(ctx,nonce=>{if(globalThis.__peruziniNpcCreate11D?.nonce===nonce)delete globalThis.__peruziniNpcCreate11D;return true},[nonce])
 };
}
const api={validSpec,createCreator,nativeAdapter,controlCreation,chooseNpcMode};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniNpcJournalCreate=api;
})(globalThis);
