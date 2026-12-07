(function(root){"use strict";
const scope=typeof module!=="undefined"&&module.exports?require("./journal-scope.js"):root.PeruziniJournalScope;
const validId=x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x);
// Isolated world, fixed selectors only. Ownership is an in-memory reference to
// the exact dialog created during this navigation, not a mutable DOM attribute.
function controlJournal(raw,mode){
 const fail=reason=>({state:"blocked",reason});
 let a;try{a=JSON.parse(raw)}catch{return fail("payload")}
 const valid=x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x);
 if(!a||!valid(a.folderId)||!valid(a.characterId)||!valid(a.nonce)||typeof a.characterName!=="string"||a.characterName.length>160||!Number.isSafeInteger(a.deadline)||Date.now()>=a.deadline)return fail("scope");
 const visible=e=>!!(e?.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none");
 const all=(el,s)=>Array.from(el.querySelectorAll(s));
 const dialogs=all(document,".ui-dialog").filter(visible);
 const key="__peruziniJournalNavigator10B";
 const owned=globalThis[key];
 function matchesDialog(d){
  const markers=all(d,"[data-characterid],[data-character-id]").filter(e=>e.closest(".ui-dialog")===d);
  const ids=[d,...markers].flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);
  return ids.length>0&&ids.every(x=>x===a.characterId);
 }
 function click(e,{center=false}={}){
  if(!visible(e)||e.disabled||e.getAttribute("aria-disabled")==="true"||e.closest("[inert]"))return false;
  // Center journal entries in the actual scroll container, then sample each
  // rendered client rect. Never dispatch to a neighboring row or overlay.
  e.scrollIntoView({block:center?"center":"nearest",inline:"nearest",behavior:"instant"});
  const rects=Array.from(e.getClientRects()).slice(0,12);
  let samples=0,matched=0;
  const hits={target:0,ancestor:0,other:0,none:0};
  for(const r of rects){
   const left=Math.max(0,r.left),top=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);
   if(!(right>left&&bottom>top))continue;
   for(const [x,y] of [[.5,.5],[.2,.5],[.8,.5],[.5,.2],[.5,.8],[.2,.2],[.8,.8]]){
    const hit=document.elementFromPoint(left+(right-left)*x,top+(bottom-top)*y);samples++;
    if(hit===e||e.contains(hit)){hits.target++;matched++;break}
    if(!hit)hits.none++;else if(hit.contains(e))hits.ancestor++;else hits.other++;
   }
   if(matched)break;
  }
  if(!matched)return {blocked:true,diagnostic:{rects:rects.length,samples,hits}};
  e.click();return true;
 }
 if(mode==="idle")return dialogs.length?fail("dialog_already_open"):{state:"ready"};
 if(mode==="open"){
  if(dialogs.length||owned)return fail("dialog_already_open");
  const roots=all(document,"#journalfolderroot").filter(visible);if(roots.length!==1)return fail("journal_not_visible");
  const folders=all(roots[0],"[data-globalfolderid]").filter(e=>e.getAttribute("data-globalfolderid")===a.folderId);
  if(folders.length!==1)return fail("folder_dom_not_unique");
  const rows=all(folders[0],"[data-itemid]").filter(e=>e.getAttribute("data-itemid")===a.characterId&&e.classList.contains("character")&&!e.classList.contains("handout")&&e.closest("[data-globalfolderid]")===folders[0]&&!e.classList.contains("archived")&&!e.classList.contains("is-archived")&&!["1","true"].includes(e.getAttribute("data-archived")));
  if(rows.length!==1)return fail("item_dom_not_unique");
  const names=all(rows[0],".name").filter(e=>e.closest("[data-itemid]")===rows[0]&&e.textContent.trim()===a.characterName&&visible(e));
  if(names.length!==1)return fail("item_control_not_unique_or_hidden");
  // Record pending ownership before dispatch. Never issue a second open on timeout.
  globalThis[key]={nonce:a.nonce,characterId:a.characterId,dialog:null,closedSamples:0,readySamples:0,sheetDispatched:false};
  const clicked=click(names[0],{center:true});
  if(clicked!==true){delete globalThis[key];return {...fail("item_obstructed"),...(clicked?.diagnostic?{diagnostic:clicked.diagnostic}:{})}}
  return {state:"dispatched"};
 }
 // Adoption is reachable only from the local, single-NPC read-only grant.
 if(mode==="adopt"){
  if(owned||dialogs.length!==1||!matchesDialog(dialogs[0]))return fail("adopt_dialog_unverified");
  globalThis[key]={nonce:a.nonce,characterId:a.characterId,dialog:dialogs[0],closedSamples:0,readySamples:0,sheetDispatched:false};
  return {state:"claimed"};
 }
 if(!owned||owned.nonce!==a.nonce||owned.characterId!==a.characterId)return fail("ownership");
 // Bounded structural evidence only. No sheet values, text, URLs, HTML,
 // arbitrary attribute values, other characters' details or credentials.
 function structure(){
  const d=owned.dialog,connected=!!d?.isConnected,matched=connected&&matchesDialog(d);
  const base={visibleDialogs:Math.min(50,dialogs.length),allDialogs:Math.min(50,all(document,".ui-dialog").length),ownedConnected:connected,ownedVisible:connected&&visible(d),ownedIdentityMatched:matched};
  if(!matched)return base;
  const safeClasses=e=>String(e.getAttribute("class")??"").split(/\s+/).filter(x=>/^(?:ui-|characterviewer|character-|charsheet|sheet-|tab|dialog|bio|active|selected|hidden|minimiz|popout|window|iframe)[a-zA-Z0-9_-]{0,48}$/.test(x)).slice(0,8);
  const tag=e=>["A","BUTTON","LI","UL","DIV","SPAN","IFRAME","SECTION","NAV"].includes(e.tagName)?e.tagName:"OTHER";
  const marker=e=>{
   const v=["data-tab","data-target","aria-controls","href"].map(k=>String(e.getAttribute(k)??"").trim().toLowerCase().replace(/^#/,""));
   const keys=["charsheet","character-sheet","character_sheet","charactersheet","bio","bioinfo","attributes","attributesabilities","attributes-and-abilities"];
   return keys.filter(k=>v.includes(k));
  };
  const shape=e=>({tag:tag(e),classes:safeClasses(e),visible:visible(e),tabRole:e.getAttribute("role")==="tab",selected:e.getAttribute("aria-selected")==="true",markers:marker(e),hasTabMarker:["data-tab","data-target","aria-controls"].some(k=>e.getAttribute(k)!==null)});
  const scoped=s=>all(d,s).filter(e=>e.closest(".ui-dialog")===d);
  const controls=scoped('a,button,[role="tab"]');
  const tabLike=scoped('[data-tab],[data-target],[role="tab"],[role="tablist"],.characterviewer,.ui-tabs,.ui-tabs-nav,.tabs,.ui-dialog-titlebar');
  const frames=scoped("iframe");
  const style=getComputedStyle(d);
  return {...base,dialog:shape(d),display:style.display==="none"?"none":"rendered",visibility:style.visibility==="visible"?"visible":"not_visible",controls:Math.min(200,controls.length),visibleControls:Math.min(200,controls.filter(visible).length),tabLike:Math.min(200,tabLike.length),frames:Math.min(50,frames.length),visibleFrames:Math.min(50,frames.filter(visible).length),tabShapes:tabLike.slice(0,16).map(shape),controlShapes:controls.slice(0,20).map(shape),frameShapes:frames.slice(0,4).map(shape)};
 }
 const report=state=>({state,structure:structure()});
 if(mode==="wait_closed"){
  if(!owned.closing)return fail("close_not_dispatched");
  if(dialogs.some(d=>d!==owned.dialog))return fail("foreign_dialog");
  if(dialogs.length===0&&(!owned.dialog||!visible(owned.dialog))){
   owned.closedSamples=(owned.closedSamples||0)+1;
   if(owned.closedSamples>=3){delete globalThis[key];return {state:"closed"}}
  }else owned.closedSamples=0;
  return {state:"waiting"};
 }
 if(dialogs.length===0){
  if(mode==="claim"||mode==="settle"||mode==="sheet"){
   owned.readySamples=0;return report("waiting");
  }
  return fail("dialog_missing");
 }
 if(dialogs.length!==1||!matchesDialog(dialogs[0]))return fail("foreign_dialog");
 const d=dialogs[0];
 if(mode==="claim"){
  if(owned.dialog&&owned.dialog!==d)return fail("dialog_replaced");
  owned.dialog=d;owned.readySamples=0;return {state:"claimed"};
 }
 if(owned.dialog!==d||owned.closing)return fail("dialog_replaced");
 if(mode==="settle"){
  owned.readySamples=(owned.readySamples||0)+1;
  return report(owned.readySamples>=3?"ready":"waiting");
 }
 if(mode==="verify")return {state:"ready"};
 if(mode==="sheet"){
  // Native tab variants: the marker may live on the button itself or
  // on an enclosing tab element. Never match arbitrary page text.
  const known=new Set(["charsheet","character-sheet","character_sheet","charactersheet"]);
  const captions=new Set(["character sheet","ficha de personagem","ficha do personagem","ficha de personagem (classic)"]);
  const clean=v=>String(v??"").trim().toLowerCase().replace(/^#/,"").replace(/\s+/g," ");
  const controls=all(d,'a,button,[role="tab"]').filter(e=>e.closest(".ui-dialog")===d&&visible(e)&&!e.disabled&&e.getAttribute("aria-disabled")!=="true"&&!e.closest("[inert]"));
  const explicit=e=>["data-tab","data-target","aria-controls","href"].some(k=>known.has(clean(e.getAttribute(k))));
  const candidates=controls.filter(e=>{
   if(explicit(e))return true;
   const p=e.parentElement;
   if(p&&p.closest(".ui-dialog")===d&&explicit(p)&&p.getAttribute("role")==="tab")return true;
   return captions.has(clean(e.textContent))||captions.has(clean(e.getAttribute("aria-label")));
  });
  // A role=tab wrapper and its single matching button are one control.
  const tabs=candidates.filter(e=>!candidates.some(c=>c!==e&&e.contains(c)));
  if(tabs.length===0)return report("waiting");
  if(tabs.length!==1)return fail("sheet_tab_ambiguous");
  if(tabs[0].getAttribute("aria-selected")==="true"||tabs[0].parentElement?.getAttribute("aria-selected")==="true")return report("active");
  if(owned.sheetDispatched)return report("dispatched");
  if(click(tabs[0])!==true)return fail("sheet_tab_obstructed");
  owned.sheetDispatched=true;return report("dispatched");
 }
 if(mode==="close"){
  const buttons=all(d,".ui-dialog-titlebar-close").filter(e=>e.closest(".ui-dialog")===d&&visible(e)&&["A","BUTTON"].includes(e.tagName));
  if(buttons.length!==1)return fail("close_not_unique");
  owned.closing=true;
  if(click(buttons[0])!==true){owned.closing=false;return fail("close_obstructed")}
  return {state:"dispatched"};
 }
 return fail("mode");
}
function canonical(v){if(Array.isArray(v))return v.map(canonical);if(v&&typeof v==="object")return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));return v;}
function comparable(data){
 if(!data||data.coverage?.sheetMode!=="npc"||data.coverage?.selection||!data.sections||!data.repeated||!Array.isArray(data.coverage.npcNativeRows))throw Error("snapshot_incomplete");
 const groups=data.coverage.npcNativeRows;
 const required=["npctrait","npcaction","npcbonusaction","npcreaction","npcaction-l","npcaction-m"];
 if(required.some(s=>groups.filter(g=>g.section===s).length!==1))throw Error("native_rows_ambiguous");
 const mapping={npctrait:"npcTraits",npcaction:"npcActions",npcbonusaction:"npcBonusActions",npcreaction:"npcReactions","npcaction-l":"npcLegendaryActions","npcaction-m":"npcMythicActions"};
 const native=groups.map(g=>{
  if(!required.includes(g.section)||g.truncated||!Array.isArray(g.rows)||g.count!==g.rows.length||!g.rows.every(r=>validId(r.rowId))||new Set(g.rows.map(r=>r.rowId)).size!==g.rows.length)throw Error("native_rows_incomplete");
  const observed=data.repeated[mapping[g.section]]?.rows;
  if(!Array.isArray(observed)||JSON.stringify(observed.map(r=>r.rowId).sort())!==JSON.stringify(g.rows.map(r=>r.rowId).sort()))throw Error("native_export_mismatch");
  return [g.section,g.rows.map(r=>r.rowId).sort()];
 }).sort((a,b)=>a[0].localeCompare(b[0]));
 const repeated=Object.fromEntries(Object.entries(data.repeated).map(([k,g])=>[k,{...g,rows:[...g.rows].sort((a,b)=>a.rowId.localeCompare(b.rowId))}]));
 return JSON.stringify(canonical({sections:data.sections,repeated,native}));
}
function createNavigator({chromeApi,reader,identity,enabled,grantCurrent,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),nonce=()=>crypto.randomUUID(),inventory=()=>scope.preview({chromeApi,enabled}),scopeCheck=null,operationBudgetMs=110000}){
 // No remote grants or persistence in 10B. Caller must serialize with writer.
 let busy=false,blocked=false;
 const run=async(grant,target,operation=null,commandDeadline=Infinity)=>{
  if(busy||blocked)return {state:"blocked",reason:busy?"navigator_busy":"recovery_required"};
  busy=true;let phase="preflight",cycle="first",step="start",attempted=false,result=null,hitTest=null;const started=clock(),trace=[],dialogStructure={first:{},reopen:{}};
  const mark=(next,state="enter")=>{step=next;trace.push({cycle,phase,step,state,ms:Math.max(0,Math.min(120000,clock()-started))});if(trace.length>40)trace.shift();};
  const classify=e=>{const m=String(e?.message??"");if(/^[a-z_]{1,60}$/.test(m))return m;const known=[[/frame (?:was |has been )?removed|no frame with id|frame not found/i,"frame_removed"],[/cannot access contents|missing host permission|cannot access a chrome/i,"host_access_denied"],[/extension context invalidated/i,"extension_context_invalidated"],[/Identidade não confirmada/i,"reader_identity_missing"],[/Alvo mudou durante a leitura/i,"reader_identity_changed_during"],[/Alvo mudou após leitura/i,"reader_identity_changed_after"],[/Campos indisponíveis/i,"reader_fields_unavailable"],[/Modo de ficha mudou/i,"reader_mode_changed"],[/Cannot read properties of undefined|Cannot read properties of null/i,"missing_property"],[/is not a function/i,"not_a_function"],[/not iterable/i,"not_iterable"],[/is not defined/i,"reference_missing"]];for(const [pattern,code] of known)if(pattern.test(m))return code;return ["TypeError","ReferenceError","RangeError","SyntaxError","DOMException"].includes(e?.name)?e.name.toLowerCase():"unexpected_exception";};
  const detail=(reason)=>({cycle,phase,step,reason,trace:trace.slice(-24),dialogStructure,...(hitTest?{hitTest}:{})});
  const deadline=Math.min(grant?.expiresAt??0,commandDeadline,clock()+(operation?operationBudgetMs:60000));
  const requireLive=async()=>{
   if(clock()>=deadline||!await enabled()||!await grantCurrent(grant))throw Error("grant_revoked_or_expired");
   const t=await chromeApi.tabs.get(grant.context.tabId);
   const permitted=scopeCheck?await scopeCheck(grant,target):scope.permits(grant,await inventory(),target,{tabId:t.id,windowId:t.windowId,url:t.url},clock());
   const background=grant.persistent===true&&grant.context.background===true;
   if(!permitted||(!background&&!t.active)||t.discarded||t.frozen||t.id!==grant.context.tabId||t.windowId!==grant.context.windowId||t.url!==grant.context.url)throw Error("scope_changed");
   if(background&&(!scopeCheck||typeof grant.context.topDocumentId!=="string"||(await chromeApi.windows.get(t.windowId)).state==="minimized"))throw Error("background_context_unverified");
   return t;
  };
  const member=grant?.members?.find(m=>m.characterId===target?.characterId);
  const check=async()=>{await requireLive();};
  const call=async(mode,token)=>{
   mark("guard_"+mode);const t=await requireLive();mark("dom_"+mode);
   const raw=JSON.stringify({folderId:grant.folderId,characterId:target.characterId,characterName:member.characterName,nonce:token,deadline});
   const r=await chromeApi.scripting.executeScript({target:{tabId:t.id,...(grant.context.background===true?{documentIds:[grant.context.topDocumentId]}:{frameIds:[0]})},func:controlJournal,args:[raw,mode]});
   if(r.length!==1||r[0].frameId!==0||!r[0].result||grant.context.background===true&&r[0].documentId!==grant.context.topDocumentId)throw Error("frame_unverified");
   const v=r[0].result;
   if(v.structure&&["settle","sheet"].includes(mode)){
    const bucket=dialogStructure[cycle];
    bucket[mode+"_last"]=v.structure;
    if(v.structure.ownedVisible)bucket[mode+"_last_visible"]=v.structure;
   }
   if(v.state==="blocked"){if(v.reason==="item_obstructed"&&v.diagnostic){const d=v.diagnostic,counts=[d.rects,d.samples,d.hits?.target,d.hits?.ancestor,d.hits?.other,d.hits?.none];if(counts.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=84))hitTest={rects:d.rects,samples:d.samples,hits:{target:d.hits.target,ancestor:d.hits.ancestor,other:d.hits.other,none:d.hits.none}}}throw Error(/^[a-z_]{1,60}$/.test(v.reason)?v.reason:"native_blocked");}
   mark("dom_"+mode,v.state);return v.state;
  };
  const poll=async(fn,accept)=>{for(let n=0;n<24&&clock()<deadline;n++){const v=await fn();if(accept(v))return v;await sleep(250)}throw Error("navigation_timeout")};
  const scan=async()=>{mark("scan_guard");const t=await requireLive();mark("scan_frames");const s=await reader.scan(t.id);mark("scan_frames",s?.resolved?.identity?"identified":s?.resolved?.candidateCount===0?"empty":"unresolved");return s};
  const correct=s=>identity.targetMatches(s.resolved,target)&&s.resolved.identity?.sheetMode==="npc"&&s.resolved.identity?.characterName===member.characterName;
  const assertSheet=async token=>{if(await call("verify",token)!=="ready")throw Error("dialog_unverified");const s=await scan();if(!correct(s))throw Error("identity_mismatch");return s;};
  const open=async token=>{
   if(await call("idle",token)!=="ready")throw Error("dialog_already_open");
   const first=await scan();if(first.resolved?.candidateCount!==0)throw Error("sheet_already_open");
   phase="open";attempted=true;if(await call("open",token)!=="dispatched")throw Error("open_unconfirmed");
   await poll(()=>call("claim",token),x=>x==="claimed");
   phase="settle";await poll(()=>call("settle",token),x=>x==="ready");
   phase="sheet";
   const checkedScan=async()=>{const s=await scan();if(s.resolved?.candidateCount>1||(s.resolved?.identity&&!correct(s)))throw Error("identity_mismatch");return s;};
   // Roll20 can reopen directly on the last-used Character Sheet tab.
   // A complete verified NPC identity is stronger than a tab selector.
   const stable=async()=>{
    // Even a resolved identity can precede the dialog's final layout.
    // Guard every sample, keep ownership, and do not open another dialog.
    for(let n=0;n<3;n++){await sleep(350);await assertSheet(token);}
    return assertSheet(token);
   };
   const initial=await checkedScan();
   if(correct(initial))return stable();
   let dispatched=false,ready=false;
   for(let n=0;n<12&&clock()<deadline;n++){
    const current=await checkedScan();if(correct(current)){ready=true;break}
    const v=await call("sheet",token);
    if(v==="dispatched"||v==="active"){dispatched=true;break}
    if(v!=="waiting")throw Error("sheet_unconfirmed");
    await sleep(250);
   }
   if(!ready&&!dispatched)throw Error("sheet_tab_absent");
   if(!ready)await poll(checkedScan,correct);
   phase="settle";await poll(()=>call("settle",token),x=>x==="ready");
   phase="sheet";return stable();
  };
  const read=async token=>{
   phase="read";const t=await requireLive(),s=await assertSheet(token);
   mark("reader_read");const result=await reader.read(t.id,s,async()=>{await check();await assertSheet(token);mark("reader_read");});mark("reader_read","returned");
   if(result?.identity?.campaignId!==target.campaignId||result.identity.characterId!==target.characterId||result.identity.characterName!==member.characterName)throw Error("read_identity_mismatch");
   await assertSheet(token);mark("compare_snapshot");const value=comparable(result);mark("compare_snapshot","ok");return value;
  };
  const close=async token=>{
   phase="close";await assertSheet(token);
   if(await call("close",token)!=="dispatched")throw Error("close_unconfirmed");
   await poll(()=>call("wait_closed",token),x=>x==="closed");
   // Wait for the iframe identity to disappear as well as the dialog.
   await poll(async()=>{const s=await scan();if(s.resolved?.identity&&!correct(s))throw Error("close_identity_mismatch");return s},s=>s.resolved?.candidateCount===0);
   mark("close_settled");await sleep(500);if(await call("idle",token)!=="ready")throw Error("close_not_stable");
  };
  try{
   if(!member||!validId(grant?.grantId))throw Error("target_not_approved");
   mark("initial_guard");await check();let token=nonce();
   if(grant.adoptOpen===true){
    if(grant.members.length!==1)throw Error("adopt_scope_invalid");
    phase="adopt";const existing=await scan();
    if(existing.resolved?.candidateCount!==1||!correct(existing))throw Error("identity_mismatch");
    attempted=true;
    if(await call("adopt",token)!=="claimed")throw Error("adopt_unconfirmed");
    await assertSheet(token);
   }else await open(token);
   if(operation){phase="operation";mark("invoke_command");result=await operation(async()=>{await assertSheet(token);mark("invoke_command");},deadline);mark("invoke_command","returned");if(result?.status!=="ok"||result?.data?.outcome==="partial")throw Error("operation_incomplete");await assertSheet(token);}
   // Normal operational commands already validate their own requested data.
   // Close exactly once; no full-sheet export or redundant reopening.
   // Only explicit adoption (or the standalone diagnostic without a command)
   // runs the historical persistence round trip.
   if(operation&&grant.adoptOpen!==true){
    await close(token);phase="complete";mark("operation_closed","ok");
    return {state:"verified",characterId:target.characterId,persistenceConfirmed:false,diagnostic:detail("verified"),result};
   }
   const before=await read(token);await close(token);
   cycle="reopen";phase="reopen";mark("reopen_start");token=nonce();await open(token);const after=await read(token);
   phase="compare";mark("compare_reopened");if(before!==after)throw Error("snapshot_changed");
   await close(token);phase="complete";mark("roundtrip","ok");return {state:"verified",characterId:target.characterId,persistenceConfirmed:true,readOnly:!operation,diagnostic:detail("verified"),...(operation?{result}:{})};
  }catch(e){if(attempted)blocked=true;const reason=classify(e);return {state:"blocked",phase,reason,diagnostic:detail(reason),recoveryRequired:attempted,...(result?{result}:{})};}
  finally{busy=false;}
 };
 return {roundTrip:run};
}
const api={controlJournal,createNavigator,comparable};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniJournalNavigator=api;
})(globalThis);
