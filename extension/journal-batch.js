(function(root){"use strict";
const scope=typeof module!=="undefined"&&module.exports?require("./journal-scope.js"):root.PeruziniJournalScope;
const buildContract=typeof module!=="undefined"&&module.exports?require("./npc-build-contract.js"):root.PeruziniNpcBuildContract;
const groupContract=typeof module!=="undefined"&&module.exports?require("./npc-group-contract.js"):root.PeruziniNpcGroupContract;
const router=typeof module!=="undefined"&&module.exports?require("./operation-router.js"):root.PeruziniOperationRouter;
const KEY="peruziniJournalBatch10C",INFLIGHT="peruziniJournalBatchFlight10C",DIAG="peruziniJournalDiagnostic10D10";
const groups=new Set(["npctrait","npcaction","npcbonusaction","npcreaction","npcaction-l","npcaction-m"]);
const scalars=new Set(["npc_type","npc_challenge","npc_xp","npc_languages","npc_senses","npc_vulnerabilities","npc_resistances","npc_immunities","npc_condition_immunities","npc_ac","npc_actype","npc_speed","hp","hp_max","npc_hpformula","npc_legendary_actions",...["strength","dexterity","constitution","intelligence","wisdom","charisma"].map(x=>x+"_base"),...["str","dex","con","int","wis","cha"].map(x=>"npc_"+x+"_save_base"),...["acrobatics","animal_handling","arcana","athletics","deception","history","insight","intimidation","investigation","medicine","nature","perception","performance","persuasion","religion","sleight_of_hand","stealth","survival"].map(x=>"npc_"+x+"_base")]);
const rowFields=new Set(["name","description","attack_flag","attack_type","attack_range","attack_tohit","attack_target","attack_damage","attack_damagetype","attack_damage2","attack_damagetype2"]);
function allowed(c){
 if(c?.type==="read_open_sheet")return !c.selection||["npcProfile","npcCombat","npcAbilities","npcSkills","npcSaves","npcSpellcasting"].includes(c.selection.section)||groups.has(c.selection.section);
 if(c?.type==="edit_sheet_fields")return Array.isArray(c.edits)&&c.edits.length>0&&c.edits.every(e=>e.section===null&&e.rowId===null?scalars.has(e.field):groups.has(e.section)&&rowFields.has(e.field)&&typeof e.rowId==="string");
 if(c?.type==="create_sheet_rows")return Array.isArray(c.rows)&&c.rows.length>0&&c.rows.every(r=>groups.has(r.section)&&r.fields&&Object.keys(r.fields).every(k=>rowFields.has(k)));
 // No standalone row creation/removal in automatic mode: creation through
 // the existing batch writer with anchors, duplicate check and readback.
 return false;
}
function createController({chromeApi,enabled,writer,manualExecute,navigatorFactory,inventory=()=>scope.preview({chromeApi,enabled}),clock=Date.now,nonce=()=>crypto.randomUUID(),folderPolicy=null,createEntry=null,buildNpc=null,runGroup=null,diagnoseMenu=null}){
 const store=chromeApi.storage.session;
 let busy=false,epoch=0,active=null,groupRunning=false;
 const get=async k=>(await store.get(k))[k];
 const flight=async()=>await get(INFLIGHT)||await folderPolicy?.flight()||(!groupRunning?await folderPolicy?.groupFlight?.():null);
 // Preserve exactly the existing gate semantics, but distinguish each cause.
 const npcGate=async(c,target,creation=false)=>{
  if(c.version!=="r20-bridge-1")return "protocol_version";
  if(c.target?.campaignId!==scope.CAMPAIGN)return "campaign_mismatch";
  if(c.target?.characterId!==target)return "target_mismatch";
  if(!Number.isSafeInteger(c.expiresAt))return "deadline_invalid";
  if(c.expiresAt<=clock())return "deadline_expired";
  const legacy=await get(KEY);
  if(legacy)return Number.isSafeInteger(legacy.expiresAt)&&legacy.expiresAt<=clock()?"legacy_batch_expired":"legacy_batch_present";
  if(await get(INFLIGHT))return "legacy_recovery_pending";
  if(await folderPolicy?.flight()){await folderPolicy.reconcilePrepared?.();if(await folderPolicy.flight())return "npc_recovery_pending";}
  if(!groupRunning&&await folderPolicy?.groupFlight?.())return "group_recovery_pending";
  if(creation&&!createEntry)return "creation_handler_missing";
  return null;
 };
 const block=(c,reason)=>({version:c.version,requestId:c.requestId,target:c.target,status:"error",data:null,error:reason});
 // Preserve only known, machine-generated error formats; never echo text,
 // field values, arbitrary exception messages or full mutation payloads.
 const writerReason=value=>{
  if(typeof value!=="string"||value.length>145)return null;
  const safe=/^(?:(?:preflight(?:\[\d{1,2}\])?|precondition:[a-z_]{1,40}|write_uncertain_read_before_retry:[a-z_]{1,40}):)?[a-z_]{1,64}(?::[a-z][a-z0-9_]{0,63})?$/;
  if(!safe.test(value)&&!/^npc_build_(?:preflight|verify|scalar_npc(?:abilities|profile|combat|saves|skills)|row_\d{1,2}):[a-z_]{1,64}$/.test(value))return null;
  return value;
 };
 const current=async g=>{if(g?.persistent===true)return !!folderPolicy&&await folderPolicy.current(g);const live=await get(KEY);return !!g&&live?.grantId===g.grantId&&JSON.stringify(live)===JSON.stringify(g)&&clock()<g.expiresAt&&await enabled()};
 const verify=async(g,t)=>{
  if(g?.persistent===true)return !!folderPolicy&&await folderPolicy.verify(g,t);
  if(!await current(g))return false;
  const p=await inventory();const tab=await chromeApi.tabs.get(g.context.tabId);
  return scope.permits(g,p,t,{tabId:tab.id,windowId:tab.windowId,url:tab.url},clock())&&tab.active&&await current(g);
 };
 const authorize=async t=>{
  const g=active?.grant??await get(KEY),f=await flight();
  if(!g&&!f)return true;
  return !!active&&!!g&&f?.grantId===g.grantId&&active.grant.grantId===g.grantId&&t.campaignId===active.target.campaignId&&t.characterId===active.target.characterId&&await verify(g,t);
 };
 const cancel=async()=>{epoch++;await store.remove(KEY);await writer.clear();return {state:"journal_cancelled"}};
 const approve=async(selected,adoptOpen=false)=>{
  if(busy)return {state:"journal_blocked",reason:"busy"};
  busy=true;const e=epoch;
  try{
   if(!await enabled()||!await chromeApi.permissions.contains({permissions:["debugger"]}))throw Error("permission_required");
   if(!Array.isArray(selected)||!selected.length||selected.length>12||selected.some(x=>!x||typeof x.characterId!=="string"||typeof x.characterName!=="string"))throw Error("selection_invalid");
   const p=await inventory();
   if(!scope.validPreview(p)||selected.some(x=>!p.members.some(m=>m.characterId===x.characterId&&m.characterName===x.characterName)))throw Error("selection_changed");
   const tabs=(await chromeApi.tabs.query({url:"https://app.roll20.net/*"})).filter(t=>{try{const u=new URL(t.url);return u.origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(u.pathname)}catch{return false}});
   if(tabs.length!==1||!tabs[0].active)throw Error("editor_not_active");
   const t=tabs[0],g=scope.approve(p,selected.map(x=>x.characterId),{tabId:t.id,windowId:t.windowId,url:t.url},clock(),nonce());
   if(adoptOpen!==false&&adoptOpen!==true)throw Error("selection_invalid");
   if(adoptOpen&&selected.length!==1)throw Error("adopt_one_only");
   // Normal batches still require no open dialogs. Adoption requires explicit
   // local selection of precisely one already-open, matching native dialog.
   const r=await chromeApi.scripting.executeScript({target:{tabId:t.id,frameIds:[0]},func:(expected)=>{
    const dialogs=Array.from(document.querySelectorAll(".ui-dialog")).filter(d=>d.getClientRects().length&&getComputedStyle(d).visibility!=="hidden"&&getComputedStyle(d).display!=="none");
    if(!expected)return dialogs.length===0;
    if(dialogs.length!==1)return false;
    const d=dialogs[0],markers=[d,...Array.from(d.querySelectorAll("[data-characterid],[data-character-id]")).filter(e=>e.closest(".ui-dialog")===d)];
    const ids=markers.flatMap(e=>[e.getAttribute("data-characterid"),e.getAttribute("data-character-id")]).filter(Boolean);
    return ids.length>0&&ids.every(x=>x===expected);
   },args:[adoptOpen?selected[0].characterId:""]});
   if(r.length!==1||r[0].frameId!==0||r[0].result!==true)throw Error(adoptOpen?"adopt_dialog_unverified":"close_open_dialogs");
   if(adoptOpen){g.adoptOpen=true;g.expiresAt=Math.min(g.expiresAt,clock()+5*60000);}
   // A previous uncertain flight is not silently cleared; require explicit
   // cancellation/recovery outside this candidate before new authorization.
   if(await flight())throw Error("recovery_required");
   await writer.clear();if(e!==epoch)throw Error("cancelled");
   await store.set({[KEY]:g});
   if(e!==epoch){await store.remove(KEY);throw Error("cancelled")}
   return {state:adoptOpen?"journal_adopt_approved":"journal_approved",count:g.members.length,expiresAt:g.expiresAt};
  }catch(e){return {state:"journal_blocked",reason:/^[a-z_]{1,60}$/.test(e?.message||"")?e.message:"approval_failed"}}
  finally{busy=false}
 };
 const authorizedInventory=async()=>{
  const g=await get(KEY);if(!g||g.adoptOpen===true||await flight()||!await current(g))return null;
  const p=await inventory(),t=await chromeApi.tabs.get(g.context.tabId),ctx={tabId:t.id,windowId:t.windowId,url:t.url};
  if(!t.active||!scope.validPreview(p)||!Array.isArray(g.members)||!g.members.length||g.members.length>12||!g.members.every(m=>scope.permits(g,p,{campaignId:g.campaignId,characterId:m.characterId},ctx,clock()))||!await current(g)||await flight())return null;
  return {campaignId:g.campaignId,folderName:p.folderName,missionFolderName:p.missionFolderName,members:g.members.map(m=>({characterId:m.characterId,characterName:m.characterName})),observedAt:clock(),expiresAt:g.expiresAt};
 };
 const verifyInventoryResult=async result=>{try{if(result?.target?.characterId==="npc-folder-tree")return !await get(KEY)&&!await flight()&&!!folderPolicy&&await folderPolicy.verifyPage(result.data);const data=await authorizedInventory(),d=result?.data;return !!data&&!!d&&data.campaignId===d.campaignId&&data.folderName===d.folderName&&data.missionFolderName===d.missionFolderName&&data.expiresAt===d.expiresAt&&JSON.stringify(data.members)===JSON.stringify(d.members)&&Number.isSafeInteger(d.observedAt)&&d.observedAt<=clock()&&d.expiresAt>clock()}catch{return false}};
 const executeOne=async(c,groupSession=null)=>{
  let managed=false,persistent=false;
  try{
   if(groupSession&&!await folderPolicy?.groupCurrent(groupSession))return block(c,"npc_group_scope_blocked");
   if(c?.type==="create_npc_journal_entry"){
    const gate=await npcGate(c,"npc-journal-create",true);if(gate)return block(c,"npc_create_scope_blocked:"+gate);
    await writer.clear();return await createEntry(c);
   }
   if(c?.type==="read_npc_folder_tree"){
    const gate=await npcGate(c,"npc-folder-tree");if(gate)return block(c,"npc_tree_not_authorized:"+gate);
    const data=await folderPolicy?.page(c.treeQuery,c.expiresAt);if(!data)return block(c,"npc_tree_unavailable:"+(folderPolicy?.scopeReason?.()??"policy_unavailable"));
    return {version:c.version,requestId:c.requestId,target:c.target,status:"ok",data,error:null};
   }
   if(router.selectRoute(c)==="npc_inventory"){
    if(c.version!=="r20-bridge-1"||!Number.isSafeInteger(c.expiresAt)||c.expiresAt<=clock()||c.target?.campaignId!==scope.CAMPAIGN||c.target?.characterId!=="journal-authorized")return block(c,"journal_inventory_command_invalid");
    const data=await authorizedInventory();if(!data||clock()>=c.expiresAt)return block(c,"journal_inventory_not_authorized");
    return {version:c.version,requestId:c.requestId,target:c.target,status:"ok",data,error:null};
   }
   const composed=c?.type==="build_npc_sheet";
   if(composed&&(!buildNpc||!buildContract.validBuildCommand(c,clock())||await get(KEY)))return block(c,"npc_build_scope_blocked");
   const previous=await flight();
   let g=await get(KEY);
   if(!previous&&!g&&folderPolicy)g=await folderPolicy.resolve(c.target,c.expiresAt,true);
   const route=router.selectRoute(c,{grant:g,recovery:previous});
   if(route==="recovery")return block(c,"journal_recovery_required");
   if(groupSession&&(g?.persistent!==true||g.grantId!==groupSession.grant.grantId))return block(c,"npc_group_scope_blocked");
   if(composed&&g?.persistent!==true)return block(c,"npc_build_scope_blocked");
   if(route==="manual_sheet")return await manualExecute(c);
   managed=true;persistent=g.persistent===true;
   if((!composed&&!allowed(c))||g.adoptOpen===true&&c.type!=="read_open_sheet"||!await verify(g,c.target))return block(c,"journal_scope_or_command_blocked");
   if(persistent){if(!await folderPolicy.begin(g,c.requestId,c.target))return block(c,"journal_scope_or_command_blocked");}
   else await store.set({[INFLIGHT]:{grantId:g.grantId,requestId:c.requestId,target:c.target}});
   if(!await current(g))return block(c,"journal_grant_revoked");
   active={grant:g,target:c.target};
   const nav=navigatorFactory(current,persistent?verify:null,composed?240000:110000);let operationFailure=null;
   const r=await nav.roundTrip(g,c.target,async (guard,deadline,writeHp)=>{
    await guard();if(!await authorize(c.target))throw Error("grant_revoked");
    if(c.type!=="read_open_sheet"){
     const a=await writer.arm(g.context.background===true?{...g.context}:null);if(a?.state!=="write_enabled")throw Error("writer_arm_failed");
     await guard();if(!await authorize(c.target))throw Error("grant_revoked");
    }
    const result=composed?await buildNpc(c,async()=>{await guard();if(!await authorize(c.target))throw Error("grant_revoked");},deadline,typeof writeHp==="function"?async(h,sessionCurrent)=>writeHp(h,async()=>await sessionCurrent()&&await authorize(c.target)):null):await manualExecute(c);
    if(result?.status!=="ok"||result?.data?.outcome==="partial"){
     const partialRow=result?.data?.outcome==="partial"&&Array.isArray(result.data.rows)?result.data.rows.find(r=>r?.status==="uncertain"||r?.status==="blocked"):null;
     const partialReason=typeof partialRow?.error==="string"&&partialRow.error.length<=145&&/^(?:fill:fill_failed:(?:preflight\[\d{1,2}\]:[a-z_]{1,64}(?::[a-z][a-z0-9_]{0,63})?|write_uncertain_read_before_retry:[a-z_]{1,40}:[a-z_]{1,64}|write_session_missing|identity_changed|unclassified)|(?:preflight|recover_preflight|create|read_new_row|read_recovery_row|fill|verify):(?:deadline|read_failed|read_scope|session_or_deadline|anchor_unobserved|ambiguous_existing|blank_existing_row|create_failed|row_id_missing|new_row_unobserved|new_anchor_not_blank|new_field_unobserved|readback_mismatch|recovery_anchor_mismatch|recovery_value_mismatch|operation_failed))$/.test(partialRow.error)?partialRow.error:null;
     const reason=writerReason(result?.error)??partialReason;
     const diagnostic=writer.diagnostic?.();
     operationFailure={type:c.type,status:result?.status==="ok"?"partial":"error",reason:reason??"writer_error_unclassified",...(partialReason&&Number.isSafeInteger(partialRow.index)&&partialRow.index>=0&&partialRow.index<3?{rowIndex:partialRow.index}:{}),...(diagnostic?{control:diagnostic}:{})};
    }
    await writer.clear();return result;
   },c.expiresAt);
   if(r?.diagnostic)await store.set({[DIAG]:{...r.diagnostic,...(operationFailure?{operationFailure}:{})}});
   if(r?.state!=="verified"){if(!persistent)await store.remove(KEY);const d=r?.diagnostic,safe=x=>typeof x==="string"&&/^[a-z_]{1,60}$/.test(x)?x:"unknown";const context=d?":"+safe(d.cycle)+":"+safe(d.phase)+":"+safe(d.step):"";return block(c,("journal_"+(r?.recoveryRequired?"execution_uncertain":"navigation_blocked")+context+":"+safe(r?.reason)+(operationFailure?":"+operationFailure.reason:"")).slice(0,200))}
   if(persistent)await folderPolicy.clearFlight();else await store.remove(INFLIGHT);
   if(g.adoptOpen===true)await store.remove(KEY);
   // Preserve the existing wire result. Normal commands verify their edited
   // fields and close the owned dialog; only explicit diagnostics reopen.
   return r.result;
  }catch{if(managed&&!persistent)await store.remove(KEY);return block(c,managed?"journal_execution_uncertain":"manual_execution_failed")}
  finally{active=null;if(managed)await writer.clear()}
 };
 const execute=async c=>{if(busy)return block(c,"journal_busy");busy=true;try{
   if(c?.type!=="manage_npc_group")return await executeOne(c);
   if(!runGroup||!groupContract.validGroupCommand(c,clock())||await get(KEY)||await flight())return block(c,"npc_group_scope_blocked");
   groupRunning=true;return await runGroup(c,executeOne);
  }catch{return block(c,"npc_group_execution_uncertain")}finally{groupRunning=false;busy=false}};
 const menuDiagnostic=async()=>{if(busy||await get(KEY)||!diagnoseMenu)return {state:"menu_diagnostic_blocked",reason:"journal_busy"};busy=true;try{return await diagnoseMenu()}finally{busy=false}};
 const manualArm=async()=>{if(busy||await get(KEY)||await flight())return {state:"write_blocked",reason:"journal_active_or_recovery"};busy=true;try{return await writer.arm()}finally{busy=false}};
 const status=async()=>{const g=await get(KEY),legacy=await get(INFLIGHT),npc=await folderPolicy?.flight(),group=await folderPolicy?.groupFlight?.(),f=legacy||npc||group;return {state:busy?"journal_busy":f?"journal_recovery_required":g?"journal_approved":"journal_idle",count:g?.members?.length??0,expiresAt:g?.expiresAt??null,recovery:f?{kind:legacy?"legacy":npc?"npc":"group",phase:npc?.phase==="prepared"?"prepared":npc?.phase==="input_possible"?"input_possible":"unknown",requestId:typeof f.requestId==="string"?f.requestId:null}:null,diagnostic:(await get(DIAG))??null,...(busy?{}:{partial:await folderPolicy?.partialStatus?.()??null})}};
 // Explicit recovery button only clears local lock after all dialogs are
 // closed; no write retry or deletion. User must inspect prior outcome first.
 const recover=async()=>{if(busy)return {state:"journal_blocked",reason:"busy"};busy=true;try{if(await get(KEY))return {state:"journal_blocked",reason:"cancel_first"};const groupFlight=await folderPolicy?.groupFlight?.(),persistentFlight=await folderPolicy?.flight()||groupFlight,pending=await get(INFLIGHT)||persistentFlight;if(!pending)return {state:"journal_idle"};if(persistentFlight){if(!await folderPolicy.recoveryScope(persistentFlight))return {state:"journal_blocked",reason:"journal_unverified"};}else{const p=await inventory();if(!scope.validPreview(p))return {state:"journal_blocked",reason:"journal_unverified"};}const tabs=(await chromeApi.tabs.query({url:"https://app.roll20.net/*"})).filter(t=>{try{return new URL(t.url).origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(new URL(t.url).pathname)}catch{return false}});if(tabs.length!==1||!tabs[0].active)return {state:"journal_blocked",reason:"editor_not_active"};const r=await chromeApi.scripting.executeScript({target:{tabId:tabs[0].id,frameIds:[0]},func:()=>{const open=Array.from(document.querySelectorAll(".ui-dialog,.swal2-popup.swal2-modal[role=\"dialog\"],#journalmenu.d20contextmenu")).some(d=>d.getClientRects().length&&getComputedStyle(d).visibility!=="hidden"&&getComputedStyle(d).display!=="none");if(open)return false;delete globalThis.__peruziniJournalNavigator10B;const m=globalThis.__peruziniNpcCreate11D;if(m?.contextListener)document.removeEventListener("contextmenu",m.contextListener,true);delete globalThis.__peruziniNpcCreate11D;return true}});if(r.length!==1||r[0].frameId!==0||r[0].result!==true)return {state:"journal_blocked",reason:"close_open_dialogs"};await writer.clear();await store.remove(INFLIGHT);if(persistentFlight)await folderPolicy.clearFlight(persistentFlight.requestId);if(groupFlight)await folderPolicy.clearGroup({requestId:groupFlight.requestId});const remaining=await flight();if(remaining||await get(KEY))return {state:"journal_blocked",reason:"recovery_clear_unconfirmed"};return {state:"journal_idle",recoveryVerified:true}}finally{busy=false}};
 const approveFolder=async()=>{if(busy)return {state:"journal_blocked",reason:"busy"};busy=true;try{if(await get(KEY)||await flight())return {state:"journal_blocked",reason:"journal_active_or_recovery"};return await folderPolicy?.approve()??{state:"journal_blocked",reason:"folder_unavailable"}}finally{busy=false}};
 const revokeFolder=async()=>{if(!folderPolicy)return {state:"npc_folder_idle"};const r=await folderPolicy.revoke();if(active?.grant?.persistent)await writer.clear();return r};
 const approvePartial=async q=>{if(busy)return {state:"npc_partial_blocked",reason:"busy"};busy=true;try{if(await get(KEY)||await flight())return {state:"npc_partial_blocked",reason:"journal_active_or_recovery"};return await folderPolicy?.approvePartial(q)??{state:"npc_partial_blocked",reason:"folder_unavailable"}}finally{busy=false}};
 const discardUncreatedPartial=async()=>{if(busy)return {state:"npc_partial_blocked",reason:"busy"};busy=true;try{if(await get(KEY)||await flight())return {state:"npc_partial_blocked",reason:"journal_active_or_recovery"};return await folderPolicy?.discardUncreatedPartial()??{state:"npc_partial_blocked",reason:"folder_unavailable"}}finally{busy=false}};
 const folderStatus=async()=>await folderPolicy?.status()??{state:"npc_folder_idle"};
 return {approve,cancel,execute,authorize,manualArm,status,recover,verifyInventoryResult,approveFolder,revokeFolder,folderStatus,menuDiagnostic,approvePartial,discardUncreatedPartial};
}
const api={createController,allowed,KEY,INFLIGHT,DIAG};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniJournalBatch=api;
})(globalThis);
