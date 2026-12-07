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
  // Stable folder identity: exact ancestry of unique IDs and header names
  // within the authorized root. Never adopt another folder or document.
  const lineage=e=>{
   const path=[];let current=e;
   for(let depth=0;current&&depth<=20;depth++){
    const fid=current.getAttribute("data-globalfolderid"),headers=Array.from(current.children).filter(h=>h.classList.contains("dd-content"));
    if(!fid||folders.filter(f=>f.getAttribute("data-globalfolderid")===fid).length!==1||headers.length!==1||!headers[0].textContent.trim())return null;
    path.push([fid,headers[0].textContent.trim()]);
    if(current===rootsById[0])return JSON.stringify(path);
    const list=current.parentElement,up=list?.parentElement;
    if(list?.tagName!=="OL"||!list.classList.contains("dd-list")||!folders.includes(up))return null;
    current=up;
   }return null;
  };
  const path=lineage(parent);if(!path)return fail("parent_lineage_unverified");
  const swalSelector=".swal2-popup.swal2-modal[role=\"dialog\"]",swals=()=>all(document,swalSelector).filter(visible);
  // Structure captured on the real Roll20 Journal, 2026-12-06:
  // div#journalmenu.d20contextmenu > ul > li.
  const menuSelector="div#journalmenu.d20contextmenu";
  const menus=()=>all(document,menuSelector).filter(visible);
  const folderLabels=["add subfolder","adicionar subpasta","criar subpasta"];
  const characterLabels=["add character","adicionar personagem","criar personagem"];
  const handoutLabels=["add handout","adicionar handout","adicionar documento","adicionar folheto"];
  const menuItems=m=>Array.from(m.children).filter(e=>e.tagName==="UL").flatMap(u=>Array.from(u.children).filter(e=>e.tagName==="LI"&&enabled(e)));
  const key="__peruziniNpcCreate11D";
  if(stage==="resume"){
   if(a.kind!=="npc"||!a.newId||!a.observedName||dialogs.length||swals().length||menus().length||globalThis[key])return fail("resume_ui_busy");
   const rows=all(parent,"[data-itemid]").filter(e=>e.closest("[data-globalfolderid]")===parent&&e.getAttribute("data-itemid")===a.newId&&e.classList.contains("character")&&!e.classList.contains("handout")&&visible(e));
   const names=rows.length===1?all(rows[0],".name").filter(e=>e.closest("[data-itemid]")===rows[0]&&visible(e)):[];
   if(names.length!==1||names[0].textContent.trim()!==a.observedName)return fail("resume_identity_unverified");
   const headers=Array.from(parent.children).filter(e=>e.classList.contains("dd-content")&&enabled(e));if(headers.length!==1)return fail("resume_parent_unverified");
   globalThis[key]={nonce:a.nonce,rootId:a.rootId,parentId:a.parentFolderId,path,kind:a.kind,name:a.name,parent,header:headers[0],chosen:true,recovery:true,recoveryId:a.newId,edited:false,named:false,sheet:false,rebinds:0};
   return {state:"resume_bound"};
  }
  if(stage==="menu"){
   if(dialogs.length||swals().length||menus().length||globalThis[key])return fail("ui_busy");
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
   const marker={nonce:a.nonce,rootId:a.rootId,parentId:a.parentFolderId,path,kind:a.kind,name:a.name,parent,chosen:false,edited:false,named:false,sheet:false,x,y,header:h,baseline:menus(),trustedContext:false,foreignContext:false,rebinds:0};
   marker.contextListener=e=>{
    if(globalThis[key]!==marker||!e.isTrusted)return;
    const target=e.target;
    if(e.button===2&&marker.header.isConnected&&(target===marker.header||marker.header.contains(target))&&!marker.trustedContext)marker.trustedContext=true;
    else marker.foreignContext=true;
   };
   document.addEventListener("contextmenu",marker.contextListener,true);
   globalThis[key]=marker;
   return {state:"menu_pointer",x,y};
  }
  const owned=globalThis[key];
  if(!owned)return fail("ownership_marker_missing");
  if(owned.nonce!==a.nonce||owned.rootId!==a.rootId||owned.parentId!==a.parentFolderId||owned.kind!==a.kind||owned.name!==a.name)return fail("ownership_mismatch");
  if(owned.path!==path)return fail("ownership_lineage_changed");
  if(owned.foreignContext)return fail("ownership_foreign_context");
  if(owned.recovery&&(a.newId!==owned.recoveryId||["menu_pointer","choose","choose_pointer"].includes(stage)))return fail("resume_target_changed");
  if(owned.parent!==parent){
   // Rebind only when the old object is detached and the exact same stable
   // folder lineage is present. Before menu selection, require provenance
   // from the trusted right-click (unless it has not yet been sent).
   if(owned.parent.isConnected)return fail("ownership_parent_ambiguous");
   if(stage!=="menu_pointer"&&!owned.trustedContext&&!owned.recovery)return fail("ownership_context_unverified");
   const headers=Array.from(parent.children).filter(e=>e.classList.contains("dd-content")&&enabled(e));
   if(headers.length!==1)return fail("ownership_header_unverified");
   owned.parent=parent;owned.header=headers[0];owned.rebinds++;
  }
  if(stage==="menu_pointer"&&owned.header.parentElement!==parent){
   if(owned.header.isConnected)return fail("ownership_header_ambiguous");
   const headers=Array.from(parent.children).filter(e=>e.classList.contains("dd-content")&&enabled(e));
   if(headers.length!==1)return fail("ownership_header_unverified");
   owned.header=headers[0];owned.rebinds++;
  }
  if(stage==="menu_pointer"){
   const h=owned.header;if(!enabled(h)||h.parentElement!==parent)return fail("parent_control");
   const r=h.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);
   if(Math.abs(x-owned.x)>1||Math.abs(y-owned.y)>1||!hit||(hit!==h&&!h.contains(hit)))return fail("parent_pointer_changed");
   return {state:"menu_pointer",x,y};
  }
  if(stage==="choose"||stage==="choose_pointer"){
   if(owned.chosen||dialogs.length||swals().length||(stage==="choose"&&owned.selection)||(stage==="choose_pointer"&&!owned.selection))return fail("ui_busy");
   const labels=a.kind==="folder"?folderLabels:characterLabels;
   let found=false;
   for(let n=0;n<10&&Date.now()<a.deadline;n++){
    if(!parent.isConnected||globalThis[key]!==owned||owned.foreignContext||all(document,".ui-dialog").some(visible)||swals().length)return fail("ui_busy");
    const visibleMenus=menus();
    if(visibleMenus.length>1)return fail("context_menu_ambiguous");
    const menu=visibleMenus[0];
    if(menu&&!owned.baseline.includes(menu)){
     found=true;
     // The genuine journal menu can live inside the right sidebar;
     // its coordinates need not coincide with the folder header.
     const lists=Array.from(menu.children).filter(e=>e.tagName==="UL");
     if(lists.length!==1)return fail("context_menu_structure");
     const items=menuItems(menu),nodes=items.filter(e=>labels.includes(text(e)));
     const groups=[folderLabels,characterLabels,handoutLabels].map(ls=>items.filter(e=>ls.includes(text(e))).length);
     if(groups.some(n=>n>1)||nodes.length>1)return fail("create_control_ambiguous");
     if(groups.every(n=>n===1)&&nodes.length===1){
      const node=nodes[0],r=node.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);
      if(!Number.isFinite(x)||!Number.isFinite(y)||r.right<=r.left||r.bottom<=r.top||!hit||(hit!==node&&!node.contains(hit)))return fail("create_control_obstructed");
      if(stage==="choose"){
       owned.selection={menu,node,x,y,kind:a.kind};return {state:"choose_pointer",x,y};
      }
      const selected=owned.selection;
      if(selected.menu!==menu||selected.node!==node||selected.kind!==a.kind||selected.x!==x||selected.y!==y)return fail("create_pointer_changed");
      // Reserve before dispatch; never select twice even if CDP fails.
      owned.chosen=true;
      return {state:"choose_pointer",x,y};
     }
    }
    if(stage==="choose_pointer")return fail("create_pointer_changed");
    await new Promise(r=>setTimeout(r,120));
   }
   return fail(found?"create_control_unverified":"context_menu_missing");
  }
  if(!owned.chosen)return fail("creation_not_dispatched");
  const exactDialog=d=>{const ids=[d,...all(d,"[data-characterid],[data-character-id]").filter(e=>e.closest(".ui-dialog")===d)].flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);return ids.length>0&&ids.every(x=>x===a.newId)};
  if(stage==="npc_dialog_ready"){
   if(a.kind!=="npc"||!a.newId||swals().length)return fail("new_dialog_unverified");
   if(dialogs.length===0){owned.readySamples=0;return {state:"waiting"};}
   if(dialogs.length!==1||!exactDialog(dialogs[0]))return fail("foreign_dialog");
   const d=dialogs[0];
   if(owned.dialog&&owned.dialog!==d){
    if(visible(owned.dialog)||!owned.transition)return fail("dialog_replaced");
    owned.readySamples=0;
   }
   owned.dialog=d;owned.readySamples=(owned.readySamples??0)+1;
   if(owned.readySamples>=3){owned.transition=false;return {state:"ready"};}
   return {state:"waiting"};
  }
  if(stage==="open_new"){
   if(a.kind!=="npc"||!a.newId||dialogs.length)return fail("open_scope");
   const rows=all(parent,"[data-itemid]").filter(e=>e.closest("[data-globalfolderid]")===parent&&e.getAttribute("data-itemid")===a.newId&&e.classList.contains("character"));
   const names=rows.length===1?all(rows[0],".name").filter(e=>e.closest("[data-itemid]")===rows[0]&&enabled(e)):[];
   if(names.length!==1||!click(names[0]))return fail("new_character_control");
   return {state:"opened"};
  }
  // SweetAlert2 controls observed on the real Journal (11G4S).
  // Only a fresh modal after this operation's verified Add Subfolder action.
  if((stage==="name"||stage==="swal_name_pointer"||stage==="swal_name_commit")&&a.kind==="folder"&&!a.newId&&(swals().length||stage!=="name")){
   if(owned.named||owned.selection?.kind!=="folder"||dialogs.length)return fail("folder_dialog_unverified");
   const popups=swals();if(popups.length!==1)return fail("folder_dialog_unverified");
   const popup=popups[0];
   if(all(document,'[role="dialog"],.ui-dialog,dialog').filter(visible).some(d=>d!==popup&&!popup.contains(d)))return fail("folder_dialog_unverified");
   const inputs=all(popup,'input.swal2-input[type="text"]').filter(e=>enabled(e)&&!e.readOnly&&e.closest(swalSelector)===popup);
   const confirms=all(popup,'button.swal2-confirm').filter(e=>enabled(e)&&e.closest(swalSelector)===popup);
   if(inputs.length!==1||confirms.length!==1)return fail("folder_dialog_controls_unverified");
   const input=inputs[0],confirm=confirms[0];
   if(stage==="name"){
    if(owned.swal)return fail("name_already_attempted");
    owned.swal={popup,input,confirm};input.focus();input.select();
    if(document.activeElement!==input||input.selectionStart!==0||input.selectionEnd!==input.value.length)return fail("name_focus");
    return {state:"swal_name_ready"};
   }
   const bound=owned.swal;if(!bound||bound.popup!==popup||bound.input!==input||bound.confirm!==confirm||input.value!==a.name)return fail("folder_name_unverified");
   const r=confirm.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);
   if(!Number.isFinite(x)||!Number.isFinite(y)||r.right<=r.left||r.bottom<=r.top||!hit||(hit!==confirm&&!confirm.contains(hit)))return fail("save_control_unverified");
   if(stage==="swal_name_pointer"){bound.x=x;bound.y=y;return {state:"swal_name_pointer",x,y};}
   if(bound.x!==x||bound.y!==y)return fail("save_pointer_changed");
   owned.named=true;return {state:"swal_name_pointer",x,y};
  }
  // 11G5A5: confirmed native character editor controls only.
  if(a.kind==="npc"&&["name","npc_name_focus","npc_name_pointer","npc_name_commit"].includes(stage)){
   if(owned.named)return fail("name_already_attempted");
   if(!a.newId||!a.observedName||dialogs.length!==1||!exactDialog(dialogs[0])||owned.dialog!==dialogs[0]||owned.readySamples<3||swals().length||menus().length)return fail("new_dialog_unverified");
   const d=dialogs[0],inside=e=>e.closest(".ui-dialog")===d;
   const inputs=all(d,'input.name[type="text"]').filter(e=>inside(e)&&enabled(e)&&!e.readOnly);
   if(inputs.length!==1)return fail(inputs.length?"name_control_ambiguous":"name_control_unverified");
   const saves=all(d,'button.save-button').filter(e=>inside(e)&&enabled(e)&&["save changes","salvar alterações"].includes(text(e)));
   if(saves.length!==1)return fail("save_control_unverified");
   const input=inputs[0],save=saves[0];
   if(stage==="name"){
    if(owned.npcName||input.value!==a.observedName)return fail("name_before_mismatch");
    owned.npcName={dialog:d,input,save,before:a.observedName};
    return {state:"npc_name_bound"};
   }
   const b=owned.npcName;
   if(!b||b.dialog!==d||b.input!==input||b.save!==save||b.before!==a.observedName)return fail("name_binding_changed");
   if(stage==="npc_name_focus"){
    if(b.focused||input.value!==b.before)return fail("name_before_mismatch");
    input.focus();input.select();
    if(document.activeElement!==input||input.selectionStart!==0||input.selectionEnd!==input.value.length)return fail("name_focus");
    b.focused=true;return {state:"npc_name_ready"};
   }
   if(!b.focused||input.value!==a.name||document.activeElement!==input)return fail("name_value_unverified");
   save.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
   const r=save.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);
   if(!Number.isFinite(x)||!Number.isFinite(y)||r.right<=r.left||r.bottom<=r.top||!hit||(hit!==save&&!save.contains(hit)))return fail("save_control_unverified");
   if(stage==="npc_name_pointer"){b.x=x;b.y=y;return {state:"npc_name_pointer",x,y};}
   if(b.x!==x||b.y!==y)return fail("save_pointer_changed");
   owned.named=true;owned.transition=true;owned.readySamples=0;
   return {state:"npc_name_pointer",x,y};
  }
  if(stage==="name"){
   if(owned.named)return fail("name_already_attempted");
   let container;
   if(a.kind!=="folder")return fail("name_kind_unverified");
   if(a.newId){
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
  if(a.kind!=="npc"||!a.newId||dialogs.length!==1||!exactDialog(dialogs[0])||owned.dialog!==dialogs[0]||owned.readySamples<3)return fail("new_dialog_unverified");
  const d=dialogs[0],controls=all(d,'button,a,[role="tab"]').filter(e=>e.closest(".ui-dialog")===d&&enabled(e));
  if(stage==="edit"){
   if(owned.edited)return fail("edit_already_attempted");
   const edits=controls.filter(e=>e.tagName==="BUTTON"&&e.classList.contains("editcharacter")&&["edit","editar"].includes(text(e)));if(edits.length!==1)return fail("edit_control_unverified");
   owned.edited=true;owned.transition=true;owned.readySamples=0;return click(edits[0])?{state:"edit_dispatched"}:fail("edit_obstructed");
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
function chooseNpcMode(expected,diagnostic=false,phase=null){
 const fail=reason=>diagnostic?{state:"npc_mode_diagnostic_blocked",reason}:false;
 try{
  const visible=e=>!!(e?.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none");
  const roots=Array.from(document.querySelectorAll(".charsheet")).filter(visible);
  if(roots.length!==1)return fail("sheet_root_unverified");const r=roots[0],owner=r.closest("[data-characterid],[data-character-id]");
  const ids=[r,owner].filter(Boolean).flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);
  if(ids.length?!ids.every(x=>x===expected.characterId):!expected.frameName||window.name!==expected.frameName)return fail("sheet_identity_changed");
  const names=[...new Set(Array.from(r.querySelectorAll('[name="attr_character_name"]')).map(e=>String(e.value??"").trim()).filter(Boolean))];
  if(names.length!==1||names[0]!==expected.characterName)return fail("sheet_name_changed");
  const clean=(v,n=120)=>String(v??"").trim().replace(/\s+/g," ").slice(0,n);
  const label=e=>clean(e.tagName==="INPUT"?e.getAttribute("value"):e.innerText||e.textContent||e.getAttribute("aria-label")).toLowerCase();
  const labels=new Set(["create an npc","use the charactermancer","edit sheet directly"]);
  // Observed live accessibility ancestry: text -> group -> group -> .mancer_confirm -> .sheetform.
  // Labels may be non-semantic elements and span lines; use rendered text rather than textContent alone.
  const prompts=Array.from(document.querySelectorAll(".mancer_confirm")).filter(visible);
  if(prompts.length){
   const stop=reason=>diagnostic?{state:"npc_mode_diagnostic_blocked",reason}:phase?{state:"blocked",reason}:false;
   if(prompts.length!==1)return stop("mancer_prompt_ambiguous");
   const p=prompts[0],form=p.closest(".sheetform");
   if(!form||!form.contains(r)||p.closest(".charsheet")&&p.closest(".charsheet")!==r)return stop("mancer_form_unverified");
   if(!clean(p.innerText||p.textContent,1000).toLowerCase().includes("how do you want to create this character?"))return stop("mancer_question_unverified");
   const nodes=Array.from(p.querySelectorAll("*")).filter(visible);
   const choices=[...labels].map(l=>{
    const matches=nodes.filter(e=>label(e)===l);
    // Retain the outermost exact-label element; nested copies are the same choice.
    return matches.filter(e=>!matches.some(a=>a!==e&&a.contains(e)));
   });
   if(choices.some(a=>a.length!==1))return stop("mancer_choices_unverified");
   const b=choices[0][0],peers=choices.slice(1).map(a=>a[0]);
   if(peers.some(e=>e===b||e.contains(b)||b.contains(e)))return stop("mancer_choices_overlap");
   const enabled=!b.disabled&&b.getAttribute("aria-disabled")!=="true"&&!b.closest("[inert]");
   const rect=b.getBoundingClientRect(),x=(rect.left+rect.right)/2,y=(rect.top+rect.bottom)/2,hit=document.elementFromPoint(x,y);
   const hitOk=!!hit&&(hit===b||b.contains(hit));
   if(diagnostic)return {state:"npc_mode_diagnostic_observed",identityMatched:true,frameId:expected.frameId,frameNameMatched:!!expected.frameName&&window.name===expected.frameName,sheetMode:expected.sheetMode,route:"mancer_confirm",initializationState:"uninitialized",pointer:{x,y,width:window.innerWidth,height:window.innerHeight},controls:choices.map(([e])=>({label:label(e),tag:clean(e.tagName,24),id:clean(e.id),classes:clean(typeof e.className==="string"?e.className:"",160)})),hitVerified:hitOk,enabled};
   if(!enabled||!hitOk||!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>=window.innerWidth||y>=window.innerHeight)return stop("mancer_pointer_unverified");
   // No synthetic fallback for this observed launcher. Bind the exact nodes for one CDP dispatch.
   const key="__peruziniMancerMode11G5A11",prior=globalThis[key];
   if(phase==="pointer"||phase==="sample"){
    const stable=!!prior&&prior.p===p&&prior.b===b&&prior.form===form&&prior.r===r&&prior.hit===hit&&prior.x===x&&prior.y===y&&prior.characterId===expected.characterId&&prior.width===window.innerWidth&&prior.height===window.innerHeight;
    globalThis[key]={p,b,form,r,x,y,hit,characterId:expected.characterId,width:window.innerWidth,height:window.innerHeight};
    return {state:"mancer_pointer",x,y,width:window.innerWidth,height:window.innerHeight,...(phase==="sample"?{stable}:{})};
   }
   if(phase==="commit"){
    if(!prior||prior.p!==p||prior.b!==b||prior.form!==form||prior.r!==r||prior.hit!==hit||prior.x!==x||prior.y!==y||prior.characterId!==expected.characterId)return stop("mancer_pointer_changed");
    delete globalThis[key];return {state:"mancer_pointer",x,y,width:window.innerWidth,height:window.innerHeight};
   }
   return false;
  }
  if(phase)return {state:"mancer_absent"};
  const selector='button,input[type="button"],input[type="submit"],[role="button"]';
  const controls=[...new Set([...Array.from(r.querySelectorAll("button")),...Array.from(r.querySelectorAll(selector)),...Array.from(document.querySelectorAll(selector))])].filter(e=>visible(e)&&labels.has(label(e)));
  const launcher=controls.filter(e=>label(e)==="create an npc");
  const inside=e=>e.closest(".charsheet")===r;
  const group=e=>{
   for(let p=e.parentElement,n=0;p&&n<6&&p!==document.body&&p!==document.documentElement;p=p.parentElement,n++){
    if(clean(p.textContent,501).length>500)continue;
    if(!clean(p.textContent,501).toLowerCase().includes("how do you want to create this character?"))continue;
    if([...labels].every(l=>controls.filter(c=>label(c)===l&&p.contains(c)).length===1))return p;
   }return null;
  };
  const enabled=e=>!e.disabled&&e.getAttribute("aria-disabled")!=="true"&&!e.closest("[inert]");
  const hitFor=e=>{const b=e.getBoundingClientRect(),x=(b.left+b.right)/2,y=(b.top+b.bottom)/2;return document.elementFromPoint(x,y)};
  const describe=e=>({label:label(e),tag:clean(e.tagName,24),id:clean(e.id),classes:clean(typeof e.className==="string"?e.className:"",160),type:clean(e.getAttribute("type"),40),name:clean(e.getAttribute("name"),80),role:clean(e.getAttribute("role"),40),insideSheet:inside(e),initialChoiceGroup:!!group(e),enabled:enabled(e),hitVerified:(()=>{const h=hitFor(e);return h===e||!!h&&e.contains(h)})(),ancestors:(()=>{const a=[];for(let p=e.parentElement;p&&a.length<5&&p!==document.body;p=p.parentElement)a.push({tag:clean(p.tagName,24),id:clean(p.id),classes:clean(typeof p.className==="string"?p.className:"",160)});return a})()});
  const markers=Array.from(r.querySelectorAll('input[name="attr_npc"]'));
  if(diagnostic)return {state:"npc_mode_diagnostic_observed",identityMatched:true,frameId:expected.frameId,frameNameMatched:!!expected.frameName&&window.name===expected.frameName,sheetMode:expected.sheetMode,initializationState:launcher.length?"uninitialized":expected.sheetMode==="npc"?"npc":expected.sheetMode==="pc"?"pc":"unknown",controls:controls.slice(0,12).map(describe),npcMarkers:markers.slice(0,8).map(e=>({type:clean(e.type,30),visible:visible(e),checked:!!e.checked,disabled:!!e.disabled,classes:clean(typeof e.className==="string"?e.className:"",160)}))};
  if(launcher.length){
   if(launcher.length!==1)return false;const b=launcher[0],sheet=b.closest(".charsheet");
   // Outside the root, require the exact three-choice initial prompt in the same verified iframe.
   if(!enabled(b)||(!inside(b)&&(sheet||!group(b))))return false;
   b.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
   const hit=hitFor(b);if(hit!==b&&(!hit||!b.contains(hit)))return false;
   b.click();return true;
  }
  const toggles=markers.filter(e=>visible(e)&&!e.disabled&&!e.readOnly&&!e.closest("[inert]")&&(e.type==="checkbox"&&!e.checked&&e.value==="1"||e.type==="radio"&&e.value==="1"&&!e.checked));
  if(toggles.length!==1)return false;const t=toggles[0];t.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});if(hitFor(t)!==t)return false;t.click();return true;
 }catch{return fail("mode_inspection_failed")}
}
// Translate iframe-local pointer only through the single visible, explicitly bound top-level sheet iframe.
function modeFramePointer(expected,p,diagnostic=false){
 const fail=(reason,geometry=null)=>diagnostic?{state:"blocked",reason,...(geometry?{geometry}:{})}:null;
 try{
  const vis=e=>!!(e?.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none");
  const ds=Array.from(document.querySelectorAll(".ui-dialog")).filter(vis);
  if(ds.length!==1)return fail("mode_dialog_count");const d=ds[0];
  const ids=[d,...Array.from(d.querySelectorAll("[data-characterid],[data-character-id]"))].flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);
  if(!ids.length||ids.some(x=>x!==expected.characterId))return fail("mode_dialog_identity");
  const frames=Array.from(d.querySelectorAll("iframe")).filter(vis);
  if(frames.length!==1)return fail("mode_frame_count");const f=frames[0];
  if(!expected.frameName||f.getAttribute("name")!==expected.frameName||f.closest(".ui-dialog")!==d)return fail("mode_frame_binding");
  const b=f.getBoundingClientRect();
  if(![p.x,p.y,p.width,p.height,b.left,b.top,b.width,b.height].every(Number.isFinite)||p.x<0||p.y<0||p.x>=p.width||p.y>=p.height)return fail("mode_pointer_bounds");
  // Refuse transformed/scaled frames or viewport mismatch instead of guessing coordinates.
  const geometry={frameWidth:b.width,frameHeight:b.height,offsetWidth:f.offsetWidth,offsetHeight:f.offsetHeight,clientWidth:f.clientWidth,clientHeight:f.clientHeight,viewportWidth:p.width,viewportHeight:p.height};
  if(Math.abs(b.width-f.offsetWidth)>1||Math.abs(b.height-f.offsetHeight)>1)return fail("mode_frame_scaled",geometry);
  if(Math.abs(f.clientWidth-p.width)>2||Math.abs(f.clientHeight-p.height)>2)return fail("mode_viewport_mismatch",geometry);
  const x=b.left+f.clientLeft+p.x,y=b.top+f.clientTop+p.y;
  if(document.elementFromPoint(x,y)!==f)return fail("mode_top_hit_mismatch",geometry);
  return diagnostic?{state:"ready",x,y,geometry}:{x,y};
 }catch{return fail("mode_frame_inspection_failed")}
}
function createCreator({policy,adapter,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 const result=(c,data)=>({version:c.version,requestId:c.requestId,target:c.target,status:"ok",data,error:null});
 const error=(c,reason)=>({version:c.version,requestId:c.requestId,target:c.target,status:"error",data:null,error:reason});
 return async c=>{
  const q=c.createSpec;if(!validSpec(q)||c.expiresAt<=clock())return error(c,"npc_create_invalid");
  let started=false,completed=false,attempted=false,session=null,arg=null,lastStage="prepare",evidenceSummary=null;
  const capture=async(stage,reason=null)=>{
   if(!session||!arg||!policy.recordCreationEvidence||!adapter.evidence)return null;
   try{const report=await adapter.evidence(session.context,arg);const safe={stage:lastStage,reason,observation:report??{state:"capture_unavailable"}};if(!await policy.recordCreationEvidence(session,c.requestId,stage,safe))return null;return safe.observation.state==="naming_diagnostic_observed"?"captured":safe.observation.state==="capture_timeout"?"timeout":"unavailable";}catch{return null}
  };
  try{
   session=await policy.prepareCreation(q,c.expiresAt);if(!session)return error(c,"npc_create_scope_blocked:"+(policy.scopeReason?.()??"policy_unavailable"));
   const before=session.preview,prior=allIds(before),matches=direct(before,q).filter(x=>norm(x.name)===norm(q.name));
   const partial=await policy.partial(),resuming=!!partial;
   let existing=null;
   if(resuming){
    existing=await policy.resumePartial(session,q,partial);
    if(!existing)return error(c,"npc_partial_unresolved");
    if(matches.some(x=>x.id!==existing.id))return error(c,"npc_create_name_ambiguous");
   }else if(matches.length)return error(c,matches.length===1?"npc_create_name_exists":"npc_create_name_ambiguous");
   if(!await policy.beginCreation(session,c.requestId,c.target))return error(c,"npc_create_scope_blocked:"+(policy.scopeReason?.()??"policy_unavailable"));started=true;
   const guard=async()=>{if(clock()>=c.expiresAt)throw Error("deadline");const p=await policy.creationSnapshot(session);if(!p)throw Error(policy.scopeReason?.()??"scope_changed");return p};
   arg={nonce:c.requestId,rootId:session.rootId,parentFolderId:q.parentFolderId,kind:q.kind,name:q.name,deadline:c.expiresAt};
   const findNew=async()=>{const p=await guard(),entries=direct(p,q);
    if(resuming){
     if(!await policy.partialCurrent(partial))throw Error("partial_checkpoint_changed");
     const found=entries.filter(x=>x.id===existing.id&&[partial.observedName,q.name].includes(x.name));
     if(found.length!==1||entries.some(x=>x.id!==existing.id&&norm(x.name)===norm(q.name)))throw Error("partial_identity_changed");
     return found[0];
    }
    const found=entries.filter(x=>!prior.has(x.id));if(found.length>1)throw Error("multiple_new_entries");return found[0]??null};
   const assertNew=async id=>{const e=await findNew();if(!e||e.id!==id)throw Error("new_entry_changed");return e};
   const step=async(stage,newId=null)=>{lastStage=stage;if(newId)await assertNew(newId);else await guard();const r=await adapter.control(session.context,{...arg,newId},stage,(stage==="choose"||stage==="name")?async()=>{if(stage==="name"&&q.kind==="npc"){const e=await assertNew(newId);return e.name===arg.observedName;}await guard();return true}:undefined);if(r?.state==="blocked"||!r)throw Error(r?.reason??"native_control_unverified");return r.state};
   // Hold the durable flight from the first native UI action. A partial
   // mouse dispatch may leave a contextual menu open even without creation.
   await guard();
   let entry=null;
   if(resuming){
    lastStage="resume";
    const bound=await adapter.control(session.context,{...arg,newId:existing.id,observedName:existing.name},"resume");
    if(bound?.state!=="resume_bound"){if(!await adapter.release(session.context,c.requestId))throw Error("release_unconfirmed");throw Error(bound?.reason??"resume_unverified");}
    if(!await policy.markCreationInput(session,c.requestId)){if(!await adapter.release(session.context,c.requestId))throw Error("release_unconfirmed");throw Error("input_checkpoint_failed");}
    attempted=true;entry=await assertNew(existing.id);
   }else{
   attempted=true;lastStage="menu";
   const menu=await adapter.control(session.context,{...arg,newId:null},"menu",()=>policy.markCreationInput?policy.markCreationInput(session,c.requestId):true);
   if(menu?.state==="blocked"&&menu.preInput===true){
    // The adapter positively attests that no native mouse command was sent.
    // Release only this operation's marker; never clear an uncertain flight.
    if(!await adapter.release(session.context,c.requestId))throw Error("release_unconfirmed");
    attempted=false;
    throw Error(menu.reason??"native_control_unverified");
   }
   if(menu?.state!=="menu_requested")throw Error(menu?.reason??"context_menu_unverified");
   if(q.kind==="npc"&&!await policy.beginPartial(session,c.requestId,q))throw Error("partial_intent_failed");
   if(await step("choose")!=="create_dispatched")throw Error("create_control_unverified");
   // Observe naming immediately, without extra clicks or journal traversal.
   await capture("after_choose");
   lastStage="observe_new_entry";
   for(let n=0;n<8&&!entry;n++){entry=await findNew();if(!entry)await sleep(200);}
   if(q.kind==="folder"&&!entry){await step("name");for(let n=0;n<12&&!entry;n++){entry=await findNew();if(!entry)await sleep(200);}}
   if(!entry)throw Error("new_entry_unobserved");
   if(q.kind==="npc"&&!await policy.checkpointPartial(session,c.requestId,q,entry))throw Error("partial_checkpoint_failed");
   }
   const newId=entry.id;
   const waitDialog=async stage=>{
    lastStage=stage;
    for(let n=0;n<24&&clock()<c.expiresAt;n++){
     await assertNew(newId);
     const r=await adapter.control(session.context,{...arg,newId},"npc_dialog_ready");
     if(r?.state==="ready")return;
     if(r?.state!=="waiting")throw Error(r?.reason??"new_dialog_unverified");
     await sleep(250);
    }throw Error("npc_dialog_timeout");
   };
   if(q.kind==="npc"){
    arg.newId=newId;arg.observedName=entry.name;
    lastStage="open";
    await assertNew(newId);
    const state=await adapter.dialog(session.context,newId);
    if(state==="none"){
     // Reuse the same exact row opener and claim/settle protocol as the
     // homologated Journal navigator. Never reopen on timeout.
     const r=await adapter.openJournal(session.context,{...arg,observedName:entry.name},()=>assertNew(newId));
     if(r?.state!=="ready")throw Error(r?.reason??"new_dialog_unverified");
    }else if(state!=="owned")throw Error("foreign_dialog");
    await waitDialog("open_settle");
    await capture("after_open");
   }
   if(entry.name!==q.name){
    if(q.kind==="npc"){
     await waitDialog("before_name");lastStage="name";await assertNew(newId);let named=await adapter.control(session.context,{...arg,newId},"name",async()=>{const e=await assertNew(newId);return e.name===arg.observedName});
     if(named?.state==="blocked"&&named.reason==="name_control_unverified"){
      await step("edit",newId);lastStage="after_edit";await capture("after_edit");
      await waitDialog("edit_settle");await capture("edit_ready");
      await step("name",newId);
     }
     else if(named?.state!=="name_dispatched")throw Error(named?.reason??"name_commit_uncertain");
    }else await step("name",newId);
    for(let n=0;n<12;n++){entry=await findNew();if(entry?.id===newId&&entry.name===q.name)break;await sleep(200);}
   }
   if(entry?.id!==newId||entry.name!==q.name)throw Error("name_unconfirmed");
   if(q.kind==="npc"){
    await waitDialog("after_name");lastStage="identity";await assertNew(newId);let observed=await adapter.identity(session.context,newId,q.name);
    if(!observed){await step("sheet",newId);for(let n=0;n<12&&!observed;n++){await guard();observed=await adapter.identity(session.context,newId,q.name);if(!observed)await sleep(200);}}
    if(!observed)throw Error("new_identity_unverified");
    if(observed.sheetMode==="pc"){lastStage="mode";await assertNew(newId);const current=await adapter.identity(session.context,newId,q.name);if(!current||current.sheetMode!=="pc"||current.characterId!==newId||current.frameId!==observed.frameId||current.frameName!==observed.frameName)throw Error("new_identity_changed");const conversion=await adapter.mode(session.context,current,async()=>{const e=await assertNew(newId);return e.name===q.name},c.expiresAt);if(conversion!==true)throw Error(conversion?.reason??"npc_mode_control_unverified");for(let n=0;n<12;n++){await guard();observed=await adapter.identity(session.context,newId,q.name);if(observed?.sheetMode==="npc")break;await sleep(200);}}
    if(observed?.sheetMode!=="npc")throw Error("npc_mode_unconfirmed");
    await waitDialog("before_close");await step("close",newId);for(let n=0;n<12;n++){await guard();if(await adapter.dialog(session.context,newId)==="none")break;await sleep(200);}
    if(await adapter.dialog(session.context,newId)!=="none")throw Error("close_unconfirmed");
   }
   entry=await findNew();if(entry?.id!==newId||entry.name!==q.name)throw Error("new_entry_unconfirmed");
   if(!await adapter.release(session.context,c.requestId))throw Error("release_unconfirmed");if(q.kind==="npc"&&!await policy.finishPartial(session,q,newId))throw Error("partial_clear_unconfirmed");if(await policy.clearFlight(c.requestId)===false)throw Error("flight_clear_unconfirmed");completed=true;
   return result(c,{stage:"native_journal_creation_observed",kind:q.kind,parentFolderId:q.parentFolderId,entryId:newId,name:q.name,npcModeConfirmed:q.kind==="npc",persistenceConfirmed:false});
  }catch(e){const reason=/^[a-z_]{1,64}$/.test(e?.message??"")?e.message:"native_creation_uncertain";if(attempted)evidenceSummary=await capture("failure",reason);return error(c,(attempted?"npc_create_uncertain:":"npc_create_blocked:")+reason+(evidenceSummary?":evidence_"+evidenceSummary:""));}
  finally{if(started&&!attempted&&!completed)await policy.clearFlight(c.requestId);}
 };
}
function nativeAdapter({chromeApi,reader,identity,observeNaming=null,journalControl=null,evidenceTimeoutMs=1800,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 const inject=async(ctx,func,args,frameId=0)=>{const t=await chromeApi.tabs.get(ctx.tabId);if(!t.active||t.windowId!==ctx.windowId||t.url!==ctx.url)return null;const r=await chromeApi.scripting.executeScript({target:{tabId:ctx.tabId,frameIds:[frameId]},func,args});return r.length===1&&r[0].frameId===frameId?r[0].result:null};
 return {
  control:async(ctx,a,s,beforeInput=async()=>true)=>{
   if(s==="choose"){
    const target={tabId:ctx.tabId};let attached=false,inputStarted=false;
    const blocked=reason=>({state:"blocked",reason});
    const current=async()=>{const t=await chromeApi.tabs.get(ctx.tabId);return t.active&&t.windowId===ctx.windowId&&t.url===ctx.url&&await chromeApi.permissions.contains({permissions:["debugger"]})&&(await chromeApi.windows.get(ctx.windowId)).focused};
    try{
     // Do not refocus or move the cursor while the contextual menu is open.
     if(!await current())return blocked("create_context_changed");
     const p=await inject(ctx,controlCreation,[a,"choose"]);if(p?.state!=="choose_pointer"||!Number.isFinite(p.x)||!Number.isFinite(p.y))return blocked(p?.reason??"create_control_unverified");
     await chromeApi.debugger.attach(target,"1.3");attached=true;
     if(!await beforeInput()||!await current()||Date.now()>=a.deadline)return blocked("create_context_changed");
     const again=await inject(ctx,controlCreation,[a,"choose_pointer"]);if(again?.state!=="choose_pointer"||again.x!==p.x||again.y!==p.y)return blocked(again?.reason??"create_pointer_changed");
     if(!await current()||Date.now()>=a.deadline)return blocked("create_context_changed");
     inputStarted=true;
     await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mousePressed",x:p.x,y:p.y,button:"left",buttons:1,clickCount:1});
     await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mouseReleased",x:p.x,y:p.y,button:"left",buttons:0,clickCount:1});
     return {state:"create_dispatched"};
    }catch{return blocked(inputStarted?"create_input_uncertain":"create_preflight_failed")}
    finally{if(attached)try{await chromeApi.debugger.detach(target)}catch{}}
   }
   if(s==="name"&&a.kind==="npc"){
    const target={tabId:ctx.tabId};let attached=false,started=false;
    const blocked=reason=>({state:"blocked",reason});
    const current=async()=>{const t=await chromeApi.tabs.get(ctx.tabId);return t.active&&t.windowId===ctx.windowId&&t.url===ctx.url&&Date.now()<a.deadline&&await chromeApi.permissions.contains({permissions:["debugger"]})&&(await chromeApi.windows.get(ctx.windowId)).focused};
    try{
     // Check authorization before focusing only the exact, already active editor.
     const sameTab=async()=>{const t=await chromeApi.tabs.get(ctx.tabId);return t.active&&t.windowId===ctx.windowId&&t.url===ctx.url&&Date.now()<a.deadline};
     if(!await sameTab())return blocked("name_tab_changed");
     if(!await chromeApi.permissions.contains({permissions:["debugger"]}))return blocked("name_debugger_permission_missing");
     if(!await beforeInput())return blocked("name_scope_changed");
     if(!(await chromeApi.windows.get(ctx.windowId)).focused){
      if(!await sameTab())return blocked("name_tab_changed");
      await chromeApi.windows.update(ctx.windowId,{focused:true});
      if(!(await chromeApi.windows.get(ctx.windowId)).focused)return blocked("name_window_not_focused");
      if(!await beforeInput())return blocked("name_scope_changed");
     }
     if(!await current())return blocked("name_context_changed");
     const bound=await inject(ctx,controlCreation,[a,"name"]);
     if(bound?.state!=="npc_name_bound")return bound??blocked("name_control_unverified");
     await chromeApi.debugger.attach(target,"1.3");attached=true;
     if(!await beforeInput()||!await current())return blocked("name_context_changed");
     const ready=await inject(ctx,controlCreation,[a,"npc_name_focus"]);if(ready?.state!=="npc_name_ready")return blocked(ready?.reason??"name_focus");
     if(!await current())return blocked("name_context_changed");
     started=true;
     await chromeApi.debugger.sendCommand(target,"Input.insertText",{text:a.name});
     const p=await inject(ctx,controlCreation,[a,"npc_name_pointer"]);if(p?.state!=="npc_name_pointer"||!Number.isFinite(p.x)||!Number.isFinite(p.y))return blocked(p?.reason??"name_value_unverified");
     if(!await beforeInput()||!await current())return blocked("name_context_changed");
     const again=await inject(ctx,controlCreation,[a,"npc_name_commit"]);if(again?.state!=="npc_name_pointer"||again.x!==p.x||again.y!==p.y)return blocked(again?.reason??"save_pointer_changed");
     if(!await current())return blocked("name_context_changed");
     await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mousePressed",x:p.x,y:p.y,button:"left",buttons:1,clickCount:1});
     await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mouseReleased",x:p.x,y:p.y,button:"left",buttons:0,clickCount:1});
     return {state:"name_dispatched"};
    }catch{return blocked(started?"name_input_uncertain":"name_preflight_failed")}
    finally{if(attached)try{await chromeApi.debugger.detach(target)}catch{}}
   }
   if(s==="name"&&a.kind==="folder"&&!a.newId){
    const target={tabId:ctx.tabId};let attached=false,started=false;
    const blocked=reason=>({state:"blocked",reason});
    const current=async()=>{const t=await chromeApi.tabs.get(ctx.tabId);return t.active&&t.windowId===ctx.windowId&&t.url===ctx.url&&Date.now()<a.deadline&&await chromeApi.permissions.contains({permissions:["debugger"]})&&(await chromeApi.windows.get(ctx.windowId)).focused};
    try{
     if(!await current()||!await beforeInput())return blocked("name_context_changed");
     await chromeApi.debugger.attach(target,"1.3");attached=true;
     if(!await current())return blocked("name_context_changed");
     const ready=await inject(ctx,controlCreation,[a,"name"]);
     if(ready?.state!=="swal_name_ready")return ready;
     if(!await current())return blocked("name_context_changed");
     started=true;
     await chromeApi.debugger.sendCommand(target,"Input.insertText",{text:a.name});
     const p=await inject(ctx,controlCreation,[a,"swal_name_pointer"]);if(p?.state!=="swal_name_pointer"||!Number.isFinite(p.x)||!Number.isFinite(p.y))return blocked(p?.reason??"folder_name_unverified");
     if(!await beforeInput()||!await current())return blocked("name_context_changed");
     const again=await inject(ctx,controlCreation,[a,"swal_name_commit"]);if(again?.state!=="swal_name_pointer"||again.x!==p.x||again.y!==p.y)return blocked(again?.reason??"save_pointer_changed");
     if(!await current())return blocked("name_context_changed");
     await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mousePressed",x:p.x,y:p.y,button:"left",buttons:1,clickCount:1});
     await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mouseReleased",x:p.x,y:p.y,button:"left",buttons:0,clickCount:1});
     return {state:"name_dispatched"};
    }catch{return blocked(started?"name_input_uncertain":"name_preflight_failed")}
    finally{if(attached)try{await chromeApi.debugger.detach(target)}catch{}}
   }
   if(s!=="menu")return inject(ctx,controlCreation,[a,s]);
   const target={tabId:ctx.tabId};let attached=false,inputStarted=false;
   const blocked=reason=>({state:"blocked",reason,...(!inputStarted?{preInput:true}:{})});
   const sameTab=async()=>{const t=await chromeApi.tabs.get(ctx.tabId);return t.active&&t.windowId===ctx.windowId&&t.url===ctx.url};
   try{
    if(!await sameTab()||!await chromeApi.permissions.contains({permissions:["debugger"]}))return blocked("parent_pointer_changed");
    // Focus only the already authorized, active editor window. Never switch
    // tabs or open another window. Measure the header after bringing it forward.
    let w=await chromeApi.windows.get(ctx.windowId);
    if(!w.focused){
     if(!await sameTab())return blocked("parent_pointer_changed");
     await chromeApi.windows.update(ctx.windowId,{focused:true});
     w=await chromeApi.windows.get(ctx.windowId);
    }
    if(!w.focused)return blocked("window_not_focused");
    if(!await sameTab())return blocked("parent_pointer_changed");
    const p=await inject(ctx,controlCreation,[a,"menu"]);
    if(p?.state!=="menu_pointer")return blocked(p?.reason??"native_control_unverified");
    await chromeApi.debugger.attach(target,"1.3");attached=true;
    if(!await sameTab()||!await chromeApi.permissions.contains({permissions:["debugger"]}))return blocked("parent_pointer_changed");
    if(!(await chromeApi.windows.get(ctx.windowId)).focused)return blocked("window_not_focused");
    const again=await inject(ctx,controlCreation,[a,"menu_pointer"]);
    if(again?.state!=="menu_pointer"||again.x!==p.x||again.y!==p.y||!Number.isFinite(p.x)||!Number.isFinite(p.y))return blocked("parent_pointer_changed");
    // Once dispatch begins, a failed or interrupted CDP request may have
    // reached the page. Never assert preInput or replay after this point.
    if(!await beforeInput())return blocked("input_checkpoint_failed");
    inputStarted=true;
    await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mousePressed",x:p.x,y:p.y,button:"right",buttons:2,clickCount:1});
    await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mouseReleased",x:p.x,y:p.y,button:"right",buttons:0,clickCount:1});
    return {state:"menu_requested"};
   }catch{return blocked(inputStarted?"context_menu_input_failed":attached?"context_menu_preflight_failed":"native_preflight_failed")}
   finally{if(attached)try{await chromeApi.debugger.detach(target)}catch{}}

  },
  openJournal:async(ctx,a,guard)=>{
   if(!journalControl||!a.newId||!a.observedName)return {state:"blocked",reason:"journal_opener_missing"};
   const raw=JSON.stringify({folderId:a.parentFolderId,characterId:a.newId,characterName:a.observedName,nonce:a.nonce,deadline:a.deadline});
   const call=async mode=>{if(Date.now()>=a.deadline||!await guard())return {state:"blocked",reason:"scope_changed"};return await inject(ctx,journalControl,[raw,mode])??{state:"blocked",reason:"journal_frame_unverified"}};
   try{
    let r=await call("idle");if(r.state!=="ready")return r;
    r=await call("open");if(r.state!=="dispatched")return r;
    for(const [mode,expected] of [["claim","claimed"],["settle","ready"]]){
     let ok=false;
     for(let n=0;n<24&&Date.now()<a.deadline;n++){
      r=await call(mode);if(r.state===expected){ok=true;break}if(r.state!=="waiting")return r;await sleep(250);
     }
     if(!ok)return {state:"blocked",reason:"journal_"+mode+"_timeout"};
    }
    return await call("verify");
   }catch{return {state:"blocked",reason:"journal_open_uncertain"}}
  },
  evidence:async(ctx,a)=>{
   if(!observeNaming)return null;let timer;
   try{const t=await chromeApi.tabs.get(ctx.tabId);if(!t.active||t.windowId!==ctx.windowId||t.url!==ctx.url)return {state:"capture_context_changed"};
    const read=chromeApi.scripting.executeScript({target:{tabId:ctx.tabId,frameIds:[0]},world:"MAIN",func:observeNaming,args:[{rootId:a.rootId,parentFolderId:a.parentFolderId,requestId:a.nonce,newId:a.newId??null}]}).then(r=>r.length===1&&r[0].frameId===0?r[0].result:{state:"capture_unavailable"},()=>({state:"capture_unavailable"}));
    return await Promise.race([read,new Promise(resolve=>{timer=setTimeout(()=>resolve({state:"capture_timeout"}),evidenceTimeoutMs)})]);
   }catch{return {state:"capture_unavailable"}}finally{clearTimeout(timer)}
  },
  dialog:(ctx,id)=>inject(ctx,id=>{const ds=Array.from(document.querySelectorAll(".ui-dialog")).filter(d=>d.getClientRects().length&&getComputedStyle(d).visibility==="visible"&&getComputedStyle(d).display!=="none");if(!ds.length)return "none";if(ds.length!==1)return "foreign";const d=ds[0],ids=[d,...Array.from(d.querySelectorAll("[data-characterid],[data-character-id]")).filter(e=>e.closest(".ui-dialog")===d)].flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);return ids.length&&ids.every(x=>x===id)?"owned":"foreign"},[id]),
  identity:async(ctx,id,name)=>{const s=await reader.scan(ctx.tabId),i=s.resolved?.identity;return identity.targetMatches(s.resolved,{campaignId:"21274538",characterId:id})&&i.characterName===name?i:null},
  mode:async(ctx,i,guard=async()=>false,deadline=0)=>{
   const target={tabId:ctx.tabId};let attached=false,stage="mode_scope_preflight";
   const blocked=reason=>({state:"blocked",reason});
   const sameTab=async()=>{const t=await chromeApi.tabs.get(ctx.tabId);return Date.now()<deadline&&t.active&&t.windowId===ctx.windowId&&t.url===ctx.url};
   const current=async()=>{if(!await sameTab())return "mode_tab_changed";if(!await chromeApi.permissions.contains({permissions:["debugger"]}))return "mode_debugger_permission";if(!(await chromeApi.windows.get(ctx.windowId)).focused)return "mode_window_not_focused";return null};
   const sameIdentity=async()=>{const s=await reader.scan(ctx.tabId),v=s.resolved?.identity;return identity.targetMatches(s.resolved,{campaignId:"21274538",characterId:i.characterId})&&v.characterName===i.characterName&&v.frameId===i.frameId&&v.frameName===i.frameName&&v.sheetMode==="pc"};
   try{
    if(!await guard())return blocked("mode_scope_preflight");
    if(!await sameIdentity())return blocked("mode_identity_preflight");
    if(!await sameTab())return blocked("mode_tab_changed");
    if(!await chromeApi.permissions.contains({permissions:["debugger"]}))return blocked("mode_debugger_permission");
    // Focus only the same active authorized window, as in the homologated name path.
    stage="mode_focus_failed";
    if(!(await chromeApi.windows.get(ctx.windowId)).focused){
     if(!await sameTab()||!await guard())return blocked("mode_scope_before_focus");
     await chromeApi.windows.update(ctx.windowId,{focused:true});
    }
    let reason=await current();if(reason)return blocked(reason);
    // Startup may expose the default PC markers before the launcher is interactable.
    // Poll only read/bind preflight, never dispatch during settling; exact identity and scope on every sample.
    let p=null,point=null,previous=null,stable=0,absent=0,seenLauncher=false,lastReason="mode_pointer_unavailable";
    const transientPointer=new Set(["mancer_pointer_unverified","mancer_choices_unverified","mancer_question_unverified"]);
    const transientMapping=new Set(["mode_top_hit_mismatch","mode_viewport_mismatch","mode_frame_scaled"]);
    for(let n=0;n<16;n++){
     stage="mode_settle_scope";if(!await guard())return blocked(stage);
     if(!await sameIdentity())return blocked("mode_settle_identity");
     reason=await current();if(reason)return blocked(reason);
     stage="mode_pointer_failed";
     const sample=await inject(ctx,chooseNpcMode,[i,false,"sample"],i.frameId);
     if(sample?.state==="mancer_absent"){
      previous=null;stable=0;absent++;lastReason="mode_launcher_absent";
      // Only after the full observation window may a genuinely initialized PC use the existing control.
      if(n===15&&!seenLauncher&&absent===16){
       if(!await guard()||!await sameIdentity()||await current())return blocked("mode_pc_scope_changed");
       return await inject(ctx,chooseNpcMode,[i],i.frameId)===true?true:blocked("mode_pc_control_unverified");
      }
     }else if(sample?.state==="mancer_pointer"){
      seenLauncher=true;absent=0;
      if(i.frameId===0)return blocked("mode_frame_not_child");
      stage="mode_frame_mapping_failed";
      const mapped=await inject(ctx,modeFramePointer,[i,sample,true]);
      if(mapped?.state==="ready"){
       const same=!!previous&&sample.stable===true&&["x","y","width","height"].every(k=>sample[k]===previous.sample[k])&&mapped.x===previous.mapped.x&&mapped.y===previous.mapped.y;
       stable=same?stable+1:1;
       previous={sample,mapped};lastReason="mode_pointer_not_stable";
       if(stable>=3){p=sample;point=mapped;break}
      }else{
       lastReason=mapped?.reason??"mode_frame_mapping_failed";
       if(!transientMapping.has(lastReason))return blocked(lastReason);
       previous=null;stable=0;
      }
     }else{
      seenLauncher=true;absent=0;previous=null;stable=0;lastReason=sample?.reason??"mode_pointer_unavailable";
      if(!transientPointer.has(lastReason))return blocked(lastReason);
     }
     if(n<15){if(Date.now()+250>=deadline)return blocked("mode_settle_deadline");await sleep(250)}
    }
    if(!p||!point)return blocked("mode_settle_timeout_"+lastReason);
    stage="mode_attach_failed";await chromeApi.debugger.attach(target,"1.3");attached=true;
    stage="mode_scope_after_attach";if(!await guard())return blocked(stage);
    if(!await sameIdentity())return blocked("mode_identity_after_attach");
    reason=await current();if(reason)return blocked(reason);
    stage="mode_pointer_commit_failed";
    const again=await inject(ctx,chooseNpcMode,[i,false,"commit"],i.frameId);
    if(again?.state!=="mancer_pointer")return blocked(again?.reason??stage);
    if(["x","y","width","height"].some(k=>again[k]!==p[k]))return blocked("mode_pointer_changed");
    stage="mode_frame_commit_failed";const verified=await inject(ctx,modeFramePointer,[i,again,true]);
    if(verified?.state!=="ready")return blocked(verified?.reason??stage);
    if(verified.x!==point.x||verified.y!==point.y)return blocked("mode_top_pointer_changed");
    reason=await current();if(reason)return blocked(reason);
    stage="mode_press_uncertain";
    await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mousePressed",x:point.x,y:point.y,button:"left",buttons:1,clickCount:1});
    stage="mode_release_uncertain";
    await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mouseReleased",x:point.x,y:point.y,button:"left",buttons:0,clickCount:1});
    return true;
   }catch{return blocked(stage)}finally{if(attached)try{await chromeApi.debugger.detach(target)}catch{}}
  },
  release:(ctx,nonce)=>inject(ctx,nonce=>{const m=globalThis.__peruziniNpcCreate11D;const j=globalThis.__peruziniJournalNavigator10B;if(m&&m.nonce!==nonce||j&&j.nonce!==nonce)return false;if(m){if(m.contextListener)document.removeEventListener("contextmenu",m.contextListener,true);delete globalThis.__peruziniNpcCreate11D;}if(j)delete globalThis.__peruziniJournalNavigator10B;return true},[nonce])
 };
}
const api={validSpec,createCreator,nativeAdapter,controlCreation,chooseNpcMode,modeFramePointer};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniNpcJournalCreate=api;
})(globalThis);
