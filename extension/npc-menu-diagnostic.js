(function(root){"use strict";
// Observes only the authorized folder header and UI changes near it.
// Does not select a menu item, create an entry, or inspect sheet data.
function observeMenu(a,stage){
 const bad=reason=>({state:"blocked",reason});
 try{
  const key="__peruziniNpcMenuDiagnostic11G4C",all=(r,s)=>Array.from(r.querySelectorAll(s)),vis=e=>!!(e?.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none");
  const roots=all(document,"#journalfolderroot").filter(vis);if(roots.length!==1)return bad("journal_missing");
  const matches=all(roots[0],"li.dd-folder[data-globalfolderid]").filter(e=>e.getAttribute("data-globalfolderid")===a.rootId);
  if(matches.length!==1)return bad("root_unverified");
  const parent=matches[0],heads=Array.from(parent.children).filter(e=>e.classList.contains("dd-content")&&vis(e));
  if(heads.length!==1||heads[0].textContent.trim().toLowerCase()!=="peruzini npc")return bad("header_unverified");
  const h=heads[0],desc=e=>({tag:e.tagName.toLowerCase(),id:String(e.id||"").slice(0,100),classes:String(typeof e.className==="string"?e.className:"").slice(0,180),role:String(e.getAttribute("role")||"").slice(0,60),action:String(e.getAttribute("data-action")||"").slice(0,80),title:String(e.getAttribute("title")||"").slice(0,100)});
  if(stage==="stop"){const old=globalThis[key];if(old?.nonce===a.nonce){document.removeEventListener("contextmenu",old.listener,true);delete globalThis[key]}return {state:"stopped"}}
  if(all(document,".ui-dialog").some(vis))return bad("dialog_open");
  const bounds=e=>{const r=e.getBoundingClientRect();return {x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)}};
  if(stage==="start"){
   if(globalThis[key])return bad("diagnostic_busy");
   h.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
   const r=h.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);
   if(!hit||!(hit===h||h.contains(hit)))return bad("header_obstructed");
   const nearby=e=>{if(!vis(e)||roots[0].contains(e)||e.closest("input,textarea,[contenteditable=true],.charsheet,.ui-dialog"))return false;const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&b.width<=650&&b.height<=650&&x>=b.left-100&&x<=b.right+100&&y>=b.top-100&&y<=b.bottom+100};
   const selectors='[role="menu"],[role="menuitem"],button,a,li,[data-action],ul,div,span';
   const visible=()=>all(document,selectors).filter(nearby);
   const before=new Set(visible()),events=[];
   const listener=e=>{if(events.length>=4)return;const target=e.target;if(!(target instanceof Element)||!(target===h||h.contains(target)))return;const info={trusted:e.isTrusted,button:e.button,target:desc(target),defaultPrevented:false};events.push(info);queueMicrotask(()=>{info.defaultPrevented=e.defaultPrevented})};
   document.addEventListener("contextmenu",listener,true);
   globalThis[key]={nonce:a.nonce,parent,h,x,y,hit:desc(hit),header:desc(h),headerBounds:bounds(h),before,visible,events,listener};
   return {state:"ready",x,y};
  }
  const d=globalThis[key];if(!d||d.nonce!==a.nonce||d.parent!==parent)return bad("diagnostic_scope");
  if(stage==="pointer"){
   const r=h.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);
   if(x!==d.x||y!==d.y||!hit||!(hit===h||h.contains(hit)))return bad("pointer_changed");
   return {state:"ready",x,y};
  }
  if(stage==="collect"){
   // Report only newly visible elements near the authorized header; no
   // form values, HTML, links, credentials or character-sheet contents.
   const nodes=d.visible().filter(e=>!d.before.has(e));
   const sample=nodes.filter(e=>!nodes.some(n=>n!==e&&e.contains(n))||e.matches('[role="menu"],[role="menuitem"],button,a,li,[data-action],ul')).slice(0,30).map(e=>({...desc(e),bounds:bounds(e),text:String(e.innerText??e.textContent??"").trim().replace(/\s+/g," ").slice(0,120),parent:e.parentElement?desc(e.parentElement):null}));
   return {state:"observed",header:d.header,headerBounds:d.headerBounds,hit:d.hit,events:d.events,newVisibleCount:nodes.length,controls:sample};
  }
  return bad("unknown_stage");
 }catch{return bad("diagnostic_exception")}
}
// Passive inspection of the interrupted creation. No click, focus, typing,
// scroll, dialog acceptance, or changes to the journal/flight.
function observeNaming(a){
 const blocked=reason=>({state:"naming_diagnostic_blocked",reason});
 try{
  const all=(r,q)=>Array.from(r.querySelectorAll(q));
  const vis=e=>!!(e?.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none");
  if(String(globalThis.campaign_id??"")!=="21274538")return blocked("campaign_mismatch");
  const roots=all(document,"#journalfolderroot").filter(vis);if(roots.length!==1)return blocked("journal_missing");
  const rows=all(roots[0],"li.dd-folder[data-globalfolderid]").filter(e=>e.getAttribute("data-globalfolderid")===a.rootId);
  if(rows.length!==1)return blocked("root_unverified");
  const root=rows[0],heads=Array.from(root.children).filter(e=>e.classList.contains("dd-content"));
  if(heads.length!==1||heads[0].textContent.trim()!=="Peruzini NPC")return blocked("root_unverified");
  const clean=(v,n=100)=>String(v??"").trim().replace(/\s+/g," ").slice(0,n);
  const desc=e=>({tag:e.tagName.toLowerCase(),id:clean(e.id),classes:clean(typeof e.className==="string"?e.className:"",160),role:clean(e.getAttribute("role")),type:clean(e.getAttribute("type")),name:clean(e.getAttribute("name"))});
  const target=a.parentFolderId?all(root,"li.dd-folder[data-globalfolderid]").concat([root]).filter(e=>e.getAttribute("data-globalfolderid")===a.parentFolderId):[root];
  if(target.length!==1)return blocked("parent_unverified");const parent=target[0];
  const lists=Array.from(parent.children).filter(e=>e.tagName==="OL"&&e.classList.contains("dd-list"));
  const folders=lists.length===1?Array.from(lists[0].children).filter(e=>e.classList.contains("dd-folder")).map(e=>({id:clean(e.getAttribute("data-globalfolderid")),name:clean(Array.from(e.children).find(h=>h.classList.contains("dd-content"))?.textContent,160)})).slice(0,100):[];
  // Exclude character-sheet dialogs entirely; never return input values,
  // GM notes, page text, HTML, character attributes or credentials.
  const ds=all(document,'.ui-dialog,[role="dialog"],dialog,.modal').filter(vis);
  const unique=ds.filter(e=>!ds.some(x=>x!==e&&x.contains(e)));
  const dialogs=unique.slice(0,12).map(d=>{
   if(d.matches('[data-characterid],[data-character-id]')||d.querySelector('[data-characterid],[data-character-id],.charsheet,iframe,[contenteditable="true"]')){
    const ids=[d,...all(d,'[data-characterid],[data-character-id]')].flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);
    if(!a.newId||!ids.length||ids.some(x=>x!==a.newId)||!all(parent,"[data-itemid]").some(e=>e.getAttribute("data-itemid")===a.newId&&e.closest("[data-globalfolderid]")===parent&&e.classList.contains("character")))return {excluded:true};
    const controls=all(d,'button,a,input[type="submit"],[role="tab"]').filter(vis);
    const captions=new Set(["edit","editar","save","save changes","salvar","salvar alterações","character sheet","ficha de personagem","cancel","cancelar","close","fechar"]);
    const label=e=>{const v=clean(e.textContent||e.getAttribute("value")||e.getAttribute("aria-label"),60);return captions.has(v.toLowerCase())?v:""};
    return {targetMatched:true,classes:clean(d.className,160),inputs:all(d,'input[type="text"],input:not([type])').filter(vis).slice(0,12).map(desc),buttons:controls.filter(e=>label(e)).slice(0,16).map(e=>({...desc(e),label:label(e)})),visibleFrames:all(d,"iframe").filter(vis).length};
   }
   const fields=all(d,'input[type="text"],input:not([type])').filter(vis);
   const titles=all(d,'.ui-dialog-title,.modal-title,.swal2-title,[data-dialog-title]').filter(vis);
   const title=titles.length===1?clean(titles[0].textContent):"";
   // Only folder/naming-like dialog labels; unknown dialogs get structural
   // metadata, without arbitrary body/title text or form values.
   const folderLike=/folder|subfolder|pasta|subpasta/i.test(title)||/folder|subfolder/i.test(d.id+" "+d.className)||fields.some(e=>/folder/i.test(e.name+" "+e.id));
   const buttons=all(d,'button,input[type="submit"],input[type="button"],[role="button"]').filter(vis).slice(0,12).map(e=>({...desc(e),label:folderLike?clean(e.tagName==="INPUT"?e.getAttribute("value"):e.textContent,60):""}));
   return {...desc(d),title:folderLike?title:"",folderLike,inputs:fields.slice(0,8).map(desc),buttons};
  });
  const inline=all(parent,'input[type="text"],input:not([type])').filter(vis).filter(e=>!e.closest('[data-itemid]')).slice(0,12).map(e=>({...desc(e),folderId:clean(e.closest('[data-globalfolderid]')?.getAttribute('data-globalfolderid'))}));
  const directCharacters=all(parent,"[data-itemid]").filter(e=>e.closest("[data-globalfolderid]")===parent&&e.classList.contains("character")&&!e.classList.contains("handout")&&vis(e)).slice(0,100).map(e=>({id:clean(e.getAttribute("data-itemid")),name:clean(all(e,".name").find(n=>n.closest("[data-itemid]")===e)?.textContent,160)}));
  return {state:"naming_diagnostic_observed",requestId:a.requestId,rootId:a.rootId,parentFolderId:a.parentFolderId??a.rootId,directFolders:folders,directCharacters,visibleDialogs:dialogs,inlineInputs:inline,menuVisible:all(document,'#journalmenu.d20contextmenu').some(vis)};
 }catch{return blocked("inspection_failed")}
}
function createDiagnostic({chromeApi,policy,reader=null,identity=null,modeInspector=null,frameInspector=null,sleep=ms=>new Promise(r=>setTimeout(r,ms)),nonce=()=>crypto.randomUUID()}){
 return async()=>{
  const pending=await policy.flight?.();
  if(pending){
   const blocked=reason=>({state:"naming_diagnostic_blocked",reason});
   if(pending.kind!=="journal_creation"||pending.phase!=="input_possible")return blocked("pending_not_creation_input");
   try{
    const stored=await policy.readCreationEvidence?.();
    if(stored){
     // The previous mode failure has a durable checkpoint. Inspect only that exact sheet's current frame.
     if(stored.evidence?.failure?.report?.stage!=="mode"||!reader||!identity||!modeInspector)return stored;
     const blockedMode=reason=>({...stored,modeDiagnostic:{state:"npc_mode_diagnostic_blocked",reason}});
     try{
      const a=await policy.pendingNamingContext(),p=await policy.partialStatus?.();
      if(!a||p?.state!=="npc_partial_ready"||!p.entryId||!await policy.pendingNamingCurrent(a))return blockedMode("partial_scope_unverified");
      const tabCurrent=async()=>{const t=await chromeApi.tabs.get(a.context.tabId);return t.active&&t.url===a.context.url&&t.windowId===a.context.windowId};
      if(!await tabCurrent())return blockedMode("editor_context_changed");
      const first=await reader.scan(a.context.tabId),i=first.resolved?.identity;
      if(!identity.targetMatches(first.resolved,{campaignId:"21274538",characterId:p.entryId})||i.characterName!==p.name||i.frameId===0||!i.frameName)return blockedMode("sheet_identity_unverified");
      if(!await policy.pendingNamingCurrent(a)||!await tabCurrent())return blockedMode("pending_scope_changed");
      const result=await chromeApi.scripting.executeScript({target:{tabId:a.context.tabId,frameIds:[i.frameId]},func:modeInspector,args:[i,true]});
      // Passive preflight only: no focusing, binding or input dispatch.
      let dispatchDiagnostic=null;
      if(frameInspector&&result.length===1&&result[0].frameId===i.frameId&&result[0].result?.pointer){
       const focus=await chromeApi.windows.get(a.context.windowId);
       const permission=await chromeApi.permissions.contains({permissions:["debugger"]});
       const mapping=await chromeApi.scripting.executeScript({target:{tabId:a.context.tabId,frameIds:[0]},func:frameInspector,args:[i,result[0].result.pointer,true]});
       dispatchDiagnostic={windowFocused:!!focus.focused,debuggerPermission:!!permission,frameMapping:mapping.length===1&&mapping[0].frameId===0?mapping[0].result:{state:"blocked",reason:"mode_frame_inspection_unavailable"}};
      }
      const second=await reader.scan(a.context.tabId),j=second.resolved?.identity;
      if(!identity.targetMatches(second.resolved,{campaignId:"21274538",characterId:p.entryId})||j.characterName!==i.characterName||j.frameId!==i.frameId||j.frameName!==i.frameName||j.sheetMode!==i.sheetMode||!await policy.pendingNamingCurrent(a)||!await tabCurrent())return blockedMode("sheet_identity_changed");
      if(result.length!==1||result[0].frameId!==i.frameId||!result[0].result)return blockedMode("frame_inspection_unavailable");
      return {...stored,modeDiagnostic:{...result[0].result,...(dispatchDiagnostic?{dispatchDiagnostic}:{})}};
     }catch{return blockedMode("mode_inspection_failed")}
    }
    const a=await policy.pendingNamingContext();if(!a)return blocked("pending_scope_unverified");
    const t=await chromeApi.tabs.get(a.context.tabId);if(!t.active||t.url!==a.context.url||t.windowId!==a.context.windowId)return blocked("editor_context_changed");
    const r=await chromeApi.scripting.executeScript({target:{tabId:a.context.tabId,frameIds:[0]},world:"MAIN",func:observeNaming,args:[{rootId:a.rootId,requestId:a.requestId}]});
    if(!await policy.pendingNamingCurrent(a))return blocked("pending_scope_changed");
    return r.length===1&&r[0].frameId===0?r[0].result:blocked("inspection_unavailable");
   }catch{return blocked("inspection_failed")}
  }
  const blocked=reason=>({state:"menu_diagnostic_blocked",reason});
  const ctx=await policy.diagnosticContext();if(!ctx)return blocked("authorized_journal_unavailable");
  const target={tabId:ctx.context.tabId},a={rootId:ctx.rootId,nonce:nonce()};let attached=false,started=false;
  const inject=async stage=>{const t=await chromeApi.tabs.get(target.tabId);if(!t.active||t.windowId!==ctx.context.windowId||t.url!==ctx.context.url)return null;const r=await chromeApi.scripting.executeScript({target:{tabId:target.tabId,frameIds:[0]},func:observeMenu,args:[a,stage]});return r.length===1&&r[0].frameId===0?r[0].result:null};
  try{
   if(!await policy.diagnosticCurrent(ctx))return blocked("authorization_changed");
   const p=await inject("start");if(p?.state!=="ready")return blocked(p?.reason??"diagnostic_start_failed");started=true;
   await chromeApi.debugger.attach(target,"1.3");attached=true;
   const w=await chromeApi.windows.get(ctx.context.windowId);if(!w.focused)return blocked("window_not_focused");
   const again=await inject("pointer");if(again?.state!=="ready"||again.x!==p.x||again.y!==p.y||!await policy.diagnosticCurrent(ctx))return blocked("pointer_changed");
   await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mousePressed",x:p.x,y:p.y,button:"right",buttons:2,clickCount:1});
   await chromeApi.debugger.sendCommand(target,"Input.dispatchMouseEvent",{type:"mouseReleased",x:p.x,y:p.y,button:"right",buttons:0,clickCount:1});
   await sleep(800);
   const result=await inject("collect");
   if(result?.state!=="observed"||!await policy.diagnosticCurrent(ctx))return blocked(result?.reason??"diagnostic_unavailable");
   return {state:"menu_diagnostic_observed",diagnostic:result};
  }catch{return blocked("native_diagnostic_failed")}
  finally{if(started)try{await inject("stop")}catch{}if(attached)try{await chromeApi.debugger.detach(target)}catch{}}
 };
}
const api={observeMenu,observeNaming,createDiagnostic};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniNpcMenuDiagnostic=api;
})(globalThis);
