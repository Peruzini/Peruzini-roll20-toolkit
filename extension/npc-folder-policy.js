(function(root){"use strict";
const CAMPAIGN="21274538",FOLDER="Peruzini NPC",KEY="peruziniNpcFolderGrant11B",FLIGHT="peruziniNpcFolderFlight11B",GROUP="peruziniNpcGroupFlight11F",PARTIAL="peruziniNpcPartialCreation11G4Z";
const id=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
// Storage may deserialize object keys in a different insertion order.
// Compare JSON values, not their serialization order. Array order and
// all fields/types remain significant; extra or missing keys fail.
function sameStored(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
 const ak=Object.keys(a).sort(),bk=Object.keys(b).sort();
 return ak.length===bk.length&&ak.every((k,i)=>k===bk[i]&&sameStored(a[k],b[k]));
}
function inspectRoot(action=null){
 const fail=reason=>({state:"folder_blocked",reason});
 try{
  if(String(globalThis.campaign_id??"")!=="21274538")return fail("campaign_mismatch");
  const visible=e=>!!(e?.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none");
  const all=(e,s)=>Array.from(e.querySelectorAll(s)),valid=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
  const roots=all(document,"#journalfolderroot").filter(visible);if(roots.length!==1)return fail("journal_not_visible");
  const folders=all(roots[0],"li.dd-folder[data-globalfolderid]").filter(e=>e.closest("#journalfolderroot")===roots[0]);
  if(folders.length>1000)return fail("folder_schema");
  const matches=folders.filter(f=>Array.from(f.children).some(h=>h.classList.contains("dd-content")&&h.textContent.trim()==="Peruzini NPC"));
  if(matches.length!==1)return fail("root_not_unique");
  const root=matches[0],rootId=root.getAttribute("data-globalfolderid");
  if(!valid(rootId)||!visible(root)||folders.filter(f=>f.getAttribute("data-globalfolderid")===rootId).length!==1)return fail("root_unverified");
  const members=[],folderEntries=[],collapsed=[],seen=new Set(),visited=new Set();let expandTarget=null;
  function walk(folder,depth,parentFolderId=null){
   if(depth>20)throw Error("folder_depth");
   const folderId=folder.getAttribute("data-globalfolderid");
   if(!valid(folderId)||visited.has(folderId)||folders.filter(f=>f.getAttribute("data-globalfolderid")===folderId).length!==1)throw Error("folder_identity");
   visited.add(folderId);
   const headers=Array.from(folder.children).filter(e=>e.classList.contains("dd-content"));
   const folderName=headers.length===1?headers[0].textContent.trim():"";
   if(!folderName||folderName.length>160||/[\u0000-\u001f]/.test(folderName))throw Error("folder_name");
   folderEntries.push({folderId,folderName,parentFolderId});
   const lists=Array.from(folder.children).filter(e=>e.tagName==="OL"&&e.classList.contains("dd-list"));
   if(lists.length>1)throw Error("folder_schema");
   const controls=all(folder,'button[data-action="expand"]').filter(e=>e.closest("[data-globalfolderid]")===folder&&visible(e)&&!e.disabled&&e.getAttribute("aria-disabled")!=="true");
   if((lists.length&&!visible(lists[0]))||folder.classList.contains("dd-collapsed")||controls.length){
    collapsed.push(folderId);
    if(action?.expandId===folderId)expandTarget=controls.length===1?controls[0]:null;
    return;
   }
   if(!lists.length)return;
   const list=lists[0],rows=all(list,"[data-itemid]").filter(e=>e.closest("[data-globalfolderid]")===folder&&e.classList.contains("character")&&!e.classList.contains("handout"));
   const owner=e=>{let p=e;while(p&&p.parentElement!==list)p=p.parentElement;return p};
   if(rows.some(e=>!owner(e))||new Set(rows.map(owner)).size!==rows.length)throw Error("member_ambiguous");
   for(const row of rows){
    const characterId=row.getAttribute("data-itemid");if(!valid(characterId)||seen.has(characterId))throw Error("member_identity");seen.add(characterId);
    if(row.classList.contains("archived")||row.classList.contains("is-archived")||["1","true"].includes(row.getAttribute("data-archived"))||!visible(row))continue;
    const names=all(row,".name").filter(e=>e.closest("[data-itemid]")===row&&visible(e));
    const characterName=names.length===1?names[0].textContent.trim():"";
    if(!characterName||characterName.length>160||/[\u0000-\u001f]/.test(characterName))throw Error("member_name");
    members.push({characterId,characterName,folderId});if(members.length>1000)throw Error("member_limit");
   }
   for(const child of folders.filter(f=>f.parentElement===list&&visible(f)))walk(child,depth+1,folderId);
  }
  walk(root,0,null);
  if(action){
   if(action.rootId!==rootId||!valid(action.expandId)||!collapsed.includes(action.expandId)||!expandTarget)return fail("expand_control_unverified");
   if(all(document,".ui-dialog").some(visible))return fail("dialog_open");
   expandTarget.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
   const r=expandTarget.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,hit=document.elementFromPoint(x,y);
   if(!visible(expandTarget)||!hit||(hit!==expandTarget&&!expandTarget.contains(hit)))return fail("expand_obstructed");
   expandTarget.click();return {state:"folder_expanded",rootId,folderId:action.expandId};
  }
  return {state:"folder_preview",campaignId:"21274538",rootId,members,folders:folderEntries,collapsed};
 }catch{return fail("root_scan_failed")}
}
function validPreview(p){
 const validName=x=>typeof x==="string"&&x.length>0&&x.length<=160&&x.trim()===x&&!/[\u0000-\u001f]/.test(x);
 if(p?.state!=="folder_preview"||p.campaignId!==CAMPAIGN||!id(p.rootId)||!Array.isArray(p.members)||p.members.length>1000||!Array.isArray(p.folders)||p.folders.length<1||p.folders.length>1000||!Array.isArray(p.collapsed)||new Set(p.collapsed).size!==p.collapsed.length)return false;
 const byId=new Map(p.folders.map(f=>[f?.folderId,f]));
 if(byId.size!==p.folders.length||byId.get(p.rootId)?.folderName!==FOLDER||byId.get(p.rootId)?.parentFolderId!==null||p.collapsed.some(x=>!byId.has(x)))return false;
 for(const f of p.folders){
  if(!id(f?.folderId)||!validName(f.folderName))return false;
  let cur=f;const seen=new Set();
  while(cur.folderId!==p.rootId){if(seen.has(cur.folderId)||seen.size>=20)return false;seen.add(cur.folderId);cur=byId.get(cur.parentFolderId);if(!cur)return false;}
 }
 return new Set(p.members.map(m=>m?.characterId)).size===p.members.length&&p.members.every(m=>id(m?.characterId)&&byId.has(m.folderId)&&validName(m.characterName));
}
function validGrant(g){return g?.version===1&&id(g.grantId)&&g.campaignId===CAMPAIGN&&id(g.rootId)&&Number.isSafeInteger(g.approvedAt);}
function createPolicy({chromeApi,enabled,clock=Date.now,nonce=()=>crypto.randomUUID(),probe=null,backgroundExisting=false,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 const store=chromeApi.storage.local,session=chromeApi.storage.session,PAGE_RECEIPT="peruziniNpcTreeReceipt11G3";
 let epoch=0,lastScopeReason="unclassified";
 const scopeFail=reason=>{lastScopeReason=reason;return null};
 const scopeReason=()=>lastScopeReason;
 const get=async()=>{const g=(await store.get(KEY))[KEY];return validGrant(g)?g:null};
 const access=async()=>await enabled()&&await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"],permissions:["debugger"]});
 async function scan(action=null,background=false,expectedContext=null){try{
  if(!await enabled())return scopeFail("read_disabled");
  if(!await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"],permissions:["debugger"]}))return scopeFail("permission_missing");
  const tabs=(await chromeApi.tabs.query({url:"https://app.roll20.net/*"})).filter(t=>{try{const u=new URL(t.url);return u.origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(u.pathname)}catch{return false}});
  if(tabs.length!==1)return scopeFail(tabs.length?"multiple_editors":"editor_missing");
  if(!tabs[0].active&&!background)return scopeFail("editor_tab_inactive");
  if(tabs[0].discarded||tabs[0].frozen)return scopeFail("editor_unavailable");
  if(background&&(await chromeApi.windows.get(tabs[0].windowId)).state==="minimized")return scopeFail("background_minimized");
  const t=tabs[0],context={tabId:t.id,windowId:t.windowId,url:t.url};
  if(expectedContext&&(context.tabId!==expectedContext.tabId||context.windowId!==expectedContext.windowId||context.url!==expectedContext.url))return scopeFail("editor_context_changed");
  const r=probe?await probe(t,action):await chromeApi.scripting.executeScript({target:{tabId:t.id,...(expectedContext?.topDocumentId?{documentIds:[expectedContext.topDocumentId]}:{frameIds:[0]})},world:"MAIN",func:inspectRoot,args:[action]});
  const p=r.length===1&&r[0].frameId===0?r[0].result:null,live=await chromeApi.tabs.get(t.id);
  if(!(action?p?.state==="folder_expanded"&&p.rootId===action.rootId&&p.folderId===action.expandId:validPreview(p))){
   const allowed=["campaign_mismatch","journal_not_visible","root_not_unique","root_unverified","folder_schema","expand_control_unverified","dialog_open","expand_obstructed","root_scan_failed"];
   return scopeFail(allowed.includes(p?.reason)?p.reason:"preview_invalid");
  }
  if((!background&&!live.active)||live.discarded||live.frozen||live.id!==t.id||live.windowId!==t.windowId||live.url!==t.url)return scopeFail("editor_context_changed");
  if(background){const d=r[0]?.documentId;if(typeof d!=="string"||!(/^[a-f0-9-]{32,36}$/i.test(d))||expectedContext?.topDocumentId&&expectedContext.topDocumentId!==d)return scopeFail("background_document_unverified");context.topDocumentId=d;context.background=true;}
  if(!await access())return scopeFail("access_changed");
  return {p,context};
 }catch{return scopeFail("scan_exception")}}
 const same=(a,b)=>!!a&&!!b&&a.grantId===b.grantId&&a.rootId===b.rootId&&a.campaignId===b.campaignId&&a.approvedAt===b.approvedAt;
 const revoke=async()=>{epoch++;await store.remove(KEY);await session.remove(PAGE_RECEIPT);return {state:"npc_folder_revoked"}};
 const approve=async()=>{
  const e=epoch;if(await flight())return {state:"journal_blocked",reason:"recovery_required"};
  const s=await scan();if(!s||e!==epoch)return {state:"journal_blocked",reason:"root_unverified"};
  const g={version:1,grantId:nonce(),campaignId:CAMPAIGN,rootId:s.p.rootId,approvedAt:clock()};
  if(!validGrant(g))return {state:"journal_blocked",reason:"grant_invalid"};
  await store.set({[KEY]:g});if(e!==epoch){await store.remove(KEY);return {state:"journal_blocked",reason:"cancelled"}}
  return {state:"npc_folder_approved",folderName:FOLDER,campaignId:CAMPAIGN,rootId:g.rootId,count:s.p.members.length};
 };
 async function expandTree(g,deadline,targetId=null,background=false){
  let s=await scan(null,background);const context=s?.context;const attempted=new Set();
  for(let n=0;n<100&&s&&clock()<deadline;n++){
   if(s.p.rootId!==g.rootId)return scopeFail("root_changed");if(!same(g,await get()))return scopeFail("grant_changed");
   if(targetId&&s.p.members.some(m=>m.characterId===targetId))return s;
   const collapsed=s.p.collapsed??[];if(!collapsed.length)return s;
   const expandId=collapsed.find(x=>!attempted.has(x));if(!expandId)return scopeFail("expansion_stalled");
   attempted.add(expandId);if(!await scan({rootId:g.rootId,expandId},background,background?context:null))return null;
   s=await scan(null,background,background?context:null);
   for(let poll=0;poll<4&&s?.p.collapsed?.includes(expandId)&&clock()<deadline;poll++){await sleep(150);if(!same(g,await get()))return scopeFail("grant_changed");s=await scan(null,background,background?context:null);}
   if(!s)return null;if(s.p.collapsed?.includes(expandId))return scopeFail("expansion_stalled");
  }
  return s?scopeFail(clock()>=deadline?"deadline_expired":"expansion_limit"):null;
 }
 async function resolve(target,deadline,expand=false){
  const g=await get();if(!g||target?.campaignId!==g.campaignId||!id(target.characterId)||!Number.isSafeInteger(deadline)||deadline<=clock())return null;
  const background=backgroundExisting===true||typeof backgroundExisting==="function"&&backgroundExisting(target)===true;
  const s=expand?await expandTree(g,deadline,target.characterId,background):await scan(null,background);if(!s||s.p.rootId!==g.rootId||!same(g,await get()))return null;
  const m=s.p.members.find(x=>x.characterId===target.characterId);if(!m)return null;
  return {persistent:true,folderGrant:g,grantId:g.grantId,campaignId:g.campaignId,parentFolderId:g.rootId,folderId:m.folderId,context:s.context,members:[{characterId:m.characterId,characterName:m.characterName}],expiresAt:deadline};
 }
 const current=async g=>g?.persistent===true&&clock()<g.expiresAt&&same(g.folderGrant,await get())&&await access();
 const verify=async(g,t)=>{if(!await current(g))return false;const fresh=await resolve(t,g.expiresAt);return !!fresh&&sameStored(fresh,g)&&await current(g)};
 const flight=async()=>(await store.get(FLIGHT))[FLIGHT]??null;
 const begin=async(g,requestId,target)=>{if(await flight()||!await verify(g,target))return false;await store.set({[FLIGHT]:{grantId:g.grantId,requestId,target,rootId:g.parentFolderId}});return true};
 const clearFlight=async expected=>{const f=await flight();if(expected&&f?.requestId!==expected)return !f;await store.remove(FLIGHT);return !await flight()};
 const recoveryScope=async f=>{const s=await scan();return !!s&&s.p.rootId===f?.rootId&&s.p.campaignId===f?.target?.campaignId};
 const pageDigest=async d=>{const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(canonical(d))))),b=>b.toString(16).padStart(2,"0")).join("")};
 const page=async(query,deadline,expand=true)=>{
  lastScopeReason="unclassified";
  if(!validQuery(query))return scopeFail("query_invalid");if(await flight())return scopeFail("npc_recovery_pending");
  const g=await get();if(!g)return scopeFail("grant_missing");if(clock()>=deadline)return scopeFail("deadline_expired");
  const s=expand?await expandTree(g,deadline):await scan();if(!s)return null;
  if(s.p.rootId!==g.rootId)return scopeFail("root_changed");if(!same(g,await get()))return scopeFail("grant_changed");if(s.p.collapsed?.length||!Array.isArray(s.p.folders))return scopeFail("tree_incomplete");if(clock()>=deadline)return scopeFail("deadline_expired");
  const entries=[...s.p.folders.map(x=>({kind:"folder",id:x.folderId,name:x.folderName,parentFolderId:x.parentFolderId})),...s.p.members.map(x=>({kind:"character",id:x.characterId,name:x.characterName,parentFolderId:x.folderId}))].sort((a,b)=>a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(entries)))),b=>b.toString(16).padStart(2,"0")).join("");
  if(query.snapshot&&query.snapshot!==digest)return scopeFail("snapshot_changed");if(query.offset>entries.length)return scopeFail("offset_invalid");if(!same(g,await get()))return scopeFail("grant_changed");if(await flight())return scopeFail("npc_recovery_pending");
  const observedAt=clock(),data={campaignId:CAMPAIGN,rootId:g.rootId,folderName:FOLDER,snapshot:digest,offset:query.offset,limit:query.limit,total:entries.length,entries:entries.slice(query.offset,query.offset+query.limit),observedAt,expiresAt:observedAt+120000};
  await session.set({[PAGE_RECEIPT]:{grant:g,digest:await pageDigest(data),expiresAt:data.expiresAt}});
  if(!same(g,await get()))return scopeFail("grant_changed");if(await flight())return scopeFail("npc_recovery_pending");if(!await access())return scopeFail("access_changed");
  return data;
 };
 // A page is a point-in-time snapshot, not a second Journal traversal.
 // Outbox retries use its locally stored receipt; revocation and expiry
 // still prevent disclosure. Freshness and scope are checked on new reads.
 const verifyPage=async d=>{
  if(!d||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=clock())return false;
  const receipt=(await session.get(PAGE_RECEIPT))[PAGE_RECEIPT];
  if(!receipt||receipt.expiresAt!==d.expiresAt||!same(receipt.grant,await get())||await flight()||!await access())return false;
  const digest=await pageDigest(d);
  return digest===receipt.digest&&same(receipt.grant,await get())&&clock()<receipt.expiresAt&&await access();
 };
 // A single durable incomplete NPC intent. Never overwrite it with another
 // creation. The normal recovery lock can be cleared without losing this ID.
 const partial=async()=>(await store.get(PARTIAL))[PARTIAL]??null;
 const safeName=v=>typeof v==="string"&&v.length>=1&&v.length<=160&&v.trim()===v&&!/[\u0000-\u001f]/.test(v);
 const samePartial=(r,a,q)=>r?.grantId===a.grant.grantId&&r.rootId===a.rootId&&r.parentFolderId===q.parentFolderId&&r.name===q.name&&q.kind==="npc";
 const savePartial=async r=>{try{await store.set({[PARTIAL]:r});return sameStored(await partial(),r)}catch{return false}};
 const partialCurrent=async r=>sameStored(await partial(),r);
 const partialStatus=async()=>{
  const r=await partial(),g=await get();
  if(!r||!g||r.grantId!==g.grantId||r.rootId!==g.rootId||!await access())return null;
  const keys=["grantId","rootId","parentFolderId","name","requestId","entryId","observedName"];
  if(!keys.every(k=>Object.prototype.hasOwnProperty.call(r,k))||Object.keys(r).some(k=>!keys.includes(k)&&k!=="baseline")||!id(r.parentFolderId)||!id(r.requestId)||!safeName(r.name)||!(r.entryId===null&&r.observedName===null&&Array.isArray(r.baseline)&&r.baseline.every(id)||id(r.entryId)&&safeName(r.observedName)))return {state:"npc_partial_invalid"};
  const s=await scan();if(!s||s.p.rootId!==r.rootId||s.p.collapsed.length||!same(g,await get())||!await partialCurrent(r))return {state:"npc_partial_scope_unverified"};
  const members=s.p.members.filter(m=>m.folderId===r.parentFolderId&&m.characterId===r.entryId&&[r.observedName,r.name].includes(m.characterName));
  return {state:r.entryId===null?"npc_partial_intent":members.length===1?"npc_partial_ready":"npc_partial_identity_unverified",parentFolderId:r.parentFolderId,entryId:r.entryId,observedName:r.observedName,name:r.name};
 };
 const beginPartial=async(a,requestId,q)=>{
  const f=await flight();if(await partial()||f?.requestId!==requestId||f.kind!=="journal_creation"||f.phase!=="input_possible"||q.kind!=="npc"||a.parentFolderId!==q.parentFolderId||!safeName(q.name)||!await creationSnapshot(a))return false;
  return savePartial({grantId:a.grant.grantId,rootId:a.rootId,parentFolderId:q.parentFolderId,name:q.name,requestId,entryId:null,observedName:null,baseline:a.preview.members.filter(m=>m.folderId===q.parentFolderId).map(m=>m.characterId).sort()});
 };
 const checkpointPartial=async(a,requestId,q,e)=>{
  const f=await flight(),r=await partial();
  if(!samePartial(r,a,q)||r.requestId!==requestId||r.entryId!==null||f?.requestId!==requestId||f.phase!=="input_possible"||!id(e?.id)||!safeName(e?.name))return false;
  if(a.preview.members.some(m=>m.characterId===e.id)||a.preview.folders.some(m=>m.folderId===e.id))return false;
  const s=await creationSnapshot(a);if(!s)return false;
  const prior=new Set([...a.preview.members.map(m=>m.characterId),...a.preview.folders.map(m=>m.folderId)]);
  const fresh=s.members.filter(m=>m.folderId===q.parentFolderId&&!prior.has(m.characterId));
  if(fresh.length!==1||fresh[0].characterId!==e.id||fresh[0].characterName!==e.name)return false;
  return savePartial({...r,entryId:e.id,observedName:e.name});
 };
 const resumePartial=async(a,q,r)=>{
  if(!samePartial(r,a,q)||!id(r.entryId)||!safeName(r.observedName)||!await partialCurrent(r))return null;
  const m=a.preview.members.filter(m=>m.characterId===r.entryId&&m.folderId===q.parentFolderId&&[r.observedName,r.name].includes(m.characterName));
  return m.length===1?{id:m[0].characterId,name:m[0].characterName}:null;
 };
 const finishPartial=async(a,q,entryId)=>{
  const r=await partial();if(!samePartial(r,a,q)||r.entryId!==entryId)return false;
  const s=await creationSnapshot(a);if(!s?.members.some(m=>m.characterId===entryId&&m.folderId===q.parentFolderId&&m.characterName===q.name))return false;
  await store.remove(PARTIAL);return !await partial();
 };
 // Legacy recovery requires a local, explicit selection of ID + old and new
 // name. This is not exposed to remote tools; normal PC operations unchanged.
 const approvePartial=async(q)=>{
  if(!q||Object.keys(q).length!==4||!id(q.parentFolderId)||!id(q.entryId)||!safeName(q.observedName)||!safeName(q.name)||await flight()||await groupFlight())return {state:"npc_partial_blocked",reason:"invalid_or_busy"};
  const g=await get();if(!g)return {state:"npc_partial_blocked",reason:"grant_missing"};
  const r=await partial();if(r&&(r.rootId!==g.rootId||r.parentFolderId!==q.parentFolderId||r.name!==q.name||r.entryId&&r.entryId!==q.entryId))return {state:"npc_partial_blocked",reason:"different_partial_pending"};
  const s=await scan();if(!s||s.p.rootId!==g.rootId||s.p.collapsed.length||!same(g,await get()))return {state:"npc_partial_blocked",reason:"scope_unverified"};
  if(s.p.members.filter(m=>m.characterId===q.entryId&&m.folderId===q.parentFolderId&&m.characterName===q.observedName).length!==1||s.p.members.some(m=>m.characterId!==q.entryId&&m.folderId===q.parentFolderId&&m.characterName.normalize("NFC").toLocaleLowerCase("pt-BR")===q.name.normalize("NFC").toLocaleLowerCase("pt-BR")))return {state:"npc_partial_blocked",reason:"identity_unverified"};
  const check=await chromeApi.scripting.executeScript({target:{tabId:s.context.tabId,frameIds:[0]},func:()=>!Array.from(document.querySelectorAll(".ui-dialog,.swal2-popup.swal2-modal[role=\"dialog\"],#journalmenu.d20contextmenu")).some(d=>d.getClientRects().length&&getComputedStyle(d).visibility!=="hidden"&&getComputedStyle(d).display!=="none")});
  if(check.length!==1||check[0].frameId!==0||check[0].result!==true||!same(g,await get())||await flight()||await groupFlight())return {state:"npc_partial_blocked",reason:"ui_busy"};
  const next={...q,grantId:g.grantId,rootId:g.rootId,requestId:nonce()};
  if(!await savePartial(next))return {state:"npc_partial_blocked",reason:"checkpoint_failed"};
  return {state:"npc_partial_approved",entryId:q.entryId,parentFolderId:q.parentFolderId,name:q.name};
 };
 // Clear only a locally confirmed *uncreated* intent, with unchanged
 // direct-member set. Unknown/moved/created targets remain blocked.
 const discardUncreatedPartial=async()=>{
  const r=await partial(),g=await get();
  if(!r||!g||r.grantId!==g.grantId||r.rootId!==g.rootId||r.entryId!==null||!Array.isArray(r.baseline)||await flight()||await groupFlight())return {state:"npc_partial_blocked",reason:"not_uncreated_intent"};
  const s=await scan();if(!s||s.p.rootId!==r.rootId||s.p.collapsed.length||!s.p.folders.some(f=>f.folderId===r.parentFolderId)||!same(g,await get()))return {state:"npc_partial_blocked",reason:"scope_unverified"};
  const ids=s.p.members.filter(m=>m.folderId===r.parentFolderId).map(m=>m.characterId).sort();
  if(JSON.stringify(ids)!==JSON.stringify(r.baseline))return {state:"npc_partial_blocked",reason:"journal_changed"};
  const check=await chromeApi.scripting.executeScript({target:{tabId:s.context.tabId,frameIds:[0]},func:()=>!Array.from(document.querySelectorAll(".ui-dialog,.swal2-popup.swal2-modal[role=\"dialog\"],#journalmenu.d20contextmenu")).some(d=>d.getClientRects().length&&getComputedStyle(d).visibility!=="hidden"&&getComputedStyle(d).display!=="none")});
  if(check.length!==1||check[0].frameId!==0||check[0].result!==true||!same(g,await get())||!await partialCurrent(r)||await flight()||await groupFlight())return {state:"npc_partial_blocked",reason:"ui_busy"};
  await store.remove(PARTIAL);return await partial()?{state:"npc_partial_blocked",reason:"checkpoint_failed"}:{state:"npc_partial_discarded"};
 };
 const prepareCreation=async(q,deadline)=>{
  lastScopeReason="unclassified";
  if(await flight())return scopeFail("npc_recovery_pending");if(clock()>=deadline)return scopeFail("deadline_expired");const g=await get();if(!g)return scopeFail("grant_missing");
  const s=await expandTree(g,deadline);if(!s)return null;if(s.p.collapsed.length)return scopeFail("tree_incomplete");if(!s.p.folders.some(f=>f.folderId===q.parentFolderId))return scopeFail("parent_outside_scope");if(!same(g,await get()))return scopeFail("grant_changed");
  return {grant:g,rootId:g.rootId,parentFolderId:q.parentFolderId,context:s.context,deadline,preview:s.p};
 };
 const creationSnapshot=async a=>{if(clock()>=a.deadline)return scopeFail("deadline_expired");if(!same(a.grant,await get()))return scopeFail("grant_changed");const s=await scan();if(!s)return null;if(s.p.rootId!==a.rootId)return scopeFail("root_changed");if(!sameStored(s.context,a.context))return scopeFail("editor_context_changed");if(!s.p.folders.some(f=>f.folderId===a.parentFolderId))return scopeFail("parent_outside_scope");if(s.p.collapsed.includes(a.parentFolderId))return scopeFail("parent_collapsed");if(!same(a.grant,await get()))return scopeFail("grant_changed");return s.p};
 const beginCreation=async(a,requestId,target)=>{if(await flight()){scopeFail("npc_recovery_pending");return false;}if(!await creationSnapshot(a))return false;await store.set({[FLIGHT]:{grantId:a.grant.grantId,requestId,target,rootId:a.rootId,kind:"journal_creation",phase:"prepared",context:a.context}});return (await flight())?.requestId===requestId};
 // Checkpoint before the first native dispatch. A restart after this point
 // is ambiguous even if no response from Chrome was received.
 const markCreationInput=async(a,requestId)=>{const f=await flight();if(f?.kind!=="journal_creation"||f.requestId!==requestId||f.phase!=="prepared"||!same(a.grant,await get())||clock()>=a.deadline||!await access())return false;await store.set({[FLIGHT]:{...f,phase:"input_possible"}});const live=await flight();return live?.requestId===requestId&&live.phase==="input_possible"};
 const reconcilePrepared=async()=>{const f=await flight();if(f?.kind!=="journal_creation"||f.phase!=="prepared"||!f.context)return false;
  const g=await get();if(!g||g.grantId!==f.grantId||g.rootId!==f.rootId)return false;
  const s=await scan();if(!s||s.p.rootId!==f.rootId||s.p.campaignId!==f.target?.campaignId||!sameStored(s.context,f.context))return false;
  const r=await chromeApi.scripting.executeScript({target:{tabId:s.context.tabId,frameIds:[0]},func:nonce=>{const m=globalThis.__peruziniNpcCreate11D;if(m&&m.nonce!==nonce)return false;if(m){if(m.contextListener)document.removeEventListener("contextmenu",m.contextListener,true);delete globalThis.__peruziniNpcCreate11D;}return true},args:[f.requestId]});
  if(r.length!==1||r[0].frameId!==0||r[0].result!==true||!same(g,await get()))return false;
  const live=await flight();if(live?.requestId!==f.requestId||live.phase!=="prepared")return false;
  return clearFlight(f.requestId);
 };
 const groupFlight=async()=>(await store.get(GROUP))[GROUP]??null;
 const prepareGroup=async(requestId,deadline)=>{
  if(await flight()||await groupFlight()||clock()>=deadline)return null;const g=await get();if(!g)return null;
  const s=await expandTree(g,deadline);if(!s||s.p.collapsed.length||!same(g,await get()))return null;
  return {requestId,deadline,grant:g,rootId:g.rootId,context:s.context,preview:s.p};
 };
 const groupCurrent=async a=>{
  const lock=await groupFlight();if(!a||!lock||lock.requestId!==a.requestId||lock.grantId!==a.grant.grantId||clock()>=a.deadline||!same(a.grant,await get()))return false;
  const s=await scan();return !!s&&s.p.rootId===a.rootId&&sameStored(s.context,a.context)&&same(a.grant,await get());
 };
 const beginGroup=async a=>{if(await flight()||await groupFlight()||clock()>=a.deadline||!same(a.grant,await get()))return false;await store.set({[GROUP]:{requestId:a.requestId,grantId:a.grant.grantId,rootId:a.rootId,target:{campaignId:CAMPAIGN,characterId:"npc-group"},progress:[]}});return true};
 const checkpointGroup=async(a,progress)=>{const g=await groupFlight();if(g?.requestId===a.requestId)await store.set({[GROUP]:{...g,progress:progress.map(r=>({...r}))}})};
 const clearGroup=async a=>{const g=await groupFlight();if(!a||g?.requestId===a.requestId)await store.remove(GROUP)};
 const diagnosticContext=async()=>{const g=await get();if(!g)return null;const s=await scan();return s&&s.p.rootId===g.rootId&&same(g,await get())?{grant:g,rootId:g.rootId,context:s.context}:null};
 // Operation-local bounded evidence, available only while the matching grant
 // and uncertain creation flight remain current. No raw page or form values.
 const recordCreationEvidence=async(a,requestId,stage,report)=>{
  const allowed=["after_choose","after_open","after_edit","edit_ready","failure"];
  if(!allowed.includes(stage)||!report||typeof report!=="object")return false;
  const lock=await flight();if(lock?.kind!=="journal_creation"||lock.phase!=="input_possible"||lock.requestId!==requestId||lock.grantId!==a.grant.grantId||!same(a.grant,await get())||!await access())return false;
  if(lock.context?.tabId!==a.context.tabId||lock.context?.windowId!==a.context.windowId||lock.context?.url!==a.context.url)return false;
  const encoded=JSON.stringify(report);if(encoded.length>16000)return false;
  const evidence={...(lock.evidence??{}),[stage]:{observedAt:clock(),report:JSON.parse(encoded)}};
  await store.set({[FLIGHT]:{...lock,evidence}});
  const live=await flight();return live?.requestId===requestId&&live.evidence?.[stage]?.observedAt===evidence[stage].observedAt;
 };
 const readCreationEvidence=async()=>{const lock=await flight(),g=await get();if(lock?.kind!=="journal_creation"||lock.phase!=="input_possible"||!lock.evidence||!g||lock.grantId!==g.grantId||lock.rootId!==g.rootId||!await access())return null;return {state:"naming_evidence_retained",requestId:lock.requestId,evidence:lock.evidence}};
 const pendingNamingContext=async()=>{
  const f=await flight(),g=await get();
  if(f?.kind!=="journal_creation"||f.phase!=="input_possible"||!f.context||!g||f.grantId!==g.grantId||f.rootId!==g.rootId||f.target?.campaignId!==CAMPAIGN)return null;
  if(!await access())return null;
  const tabs=(await chromeApi.tabs.query({url:"https://app.roll20.net/*"})).filter(t=>{try{const u=new URL(t.url);return u.origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(u.pathname)}catch{return false}});
  if(tabs.length!==1||!tabs[0].active)return null;
  const t=tabs[0],ctx={tabId:t.id,windowId:t.windowId,url:t.url};
  if(!sameStored(ctx,f.context))return null;
  return {grant:g,rootId:g.rootId,context:ctx,requestId:f.requestId};
 };
 const pendingNamingCurrent=async a=>{const f=await flight();return !!a&&f?.kind==="journal_creation"&&f.phase==="input_possible"&&f.requestId===a.requestId&&f.grantId===a.grant.grantId&&f.rootId===a.rootId&&sameStored(f.context,a.context)&&same(a.grant,await get())&&await access()};
 const diagnosticCurrent=async a=>!!a&&same(a.grant,await get())&&await access();
 const status=async()=>{const g=await get();return {state:g?"npc_folder_approved":"npc_folder_idle",folderName:FOLDER,...(g?{campaignId:g.campaignId,rootId:g.rootId,approvedAt:g.approvedAt}:{})}};
 return {approve,revoke,resolve,current,verify,flight,begin,clearFlight,recoveryScope,status,page,verifyPage,prepareCreation,creationSnapshot,beginCreation,groupFlight,prepareGroup,groupCurrent,beginGroup,checkpointGroup,clearGroup,diagnosticContext,diagnosticCurrent,scopeReason,markCreationInput,reconcilePrepared,pendingNamingContext,pendingNamingCurrent,recordCreationEvidence,readCreationEvidence,partial,beginPartial,checkpointPartial,resumePartial,finishPartial,approvePartial,discardUncreatedPartial,partialCurrent,partialStatus};
}
function validQuery(q){return !!q&&Object.keys(q).length===3&&Number.isSafeInteger(q.offset)&&q.offset>=0&&q.offset<=2000&&Number.isSafeInteger(q.limit)&&q.limit>=1&&q.limit<=100&&(q.snapshot===null||typeof q.snapshot==="string"&&/^[a-f0-9]{64}$/.test(q.snapshot));}
const api={inspectRoot,validPreview,validGrant,validQuery,createPolicy,sameStored,KEY,FLIGHT,GROUP,PARTIAL};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniNpcFolderPolicy=api;
})(globalThis);
