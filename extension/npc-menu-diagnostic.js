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
function createDiagnostic({chromeApi,policy,sleep=ms=>new Promise(r=>setTimeout(r,ms)),nonce=()=>crypto.randomUUID()}){
 return async()=>{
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
const api={observeMenu,createDiagnostic};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniNpcMenuDiagnostic=api;
})(globalThis);
