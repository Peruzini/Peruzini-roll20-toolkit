"use strict";
// Loaded by the packaged service worker; never by a Roll20 content script.
importScripts("bridge-config.js","bridge-client.js","bridge-agent.js","bridge-pump.js","identity.js","exporter.js","panel-reader.js","read-selection.js","bridge-read.js","general-write.js","batch-contract.js","batch-write.js","npc-build-contract.js","npc-build.js","npc-group-contract.js","npc-group.js","operation-router.js","npc-folder-policy.js","npc-journal-create.js","npc-menu-diagnostic.js","journal-scope.js","journal-navigator.js","journal-batch.js");
const BRIDGE_ORIGIN=globalThis.PeruziniBridgeOrigin;
const bridgeClient=PeruziniBridgeClient.createClient({origin:BRIDGE_ORIGIN,credentials:"include"});
const READ_KEY="peruziniRemoteReadEnabled";
const enabled=async()=>(await chrome.storage.local.get(READ_KEY))[READ_KEY]===true;
const readCommand=PeruziniBridgeRead.createReader({chromeApi:chrome,reader:PeruziniPanelReader,identity:PeruziniIdentity,enabled});
let journalController;
const writeCommand=PeruziniGeneralWrite.createWriter({chromeApi:chrome,reader:PeruziniPanelReader,identity:PeruziniIdentity,enabled,authorize:target=>journalController?journalController.authorize(target):false});
const batchCommand=PeruziniBatchWrite.createBatchWriter({writer:writeCommand,readCommand});
const buildNpc=PeruziniNpcBuild.createBuilder({writer:writeCommand,readCommand,batchCommand});
const manualExecute=PeruziniOperationRouter.createSheetExecutor({readCommand,writeCommand,batchCommand});
// 11G7E candidate: background route only for the authorized homologation exemplar.
const BACKGROUND_EXISTING_NPC=target=>target?.campaignId==="21274538"&&target?.characterId==="-P8DY9g-HzAjW59m_d1-";
const folderPolicy=PeruziniNpcFolderPolicy.createPolicy({chromeApi:chrome,enabled,backgroundExisting:BACKGROUND_EXISTING_NPC});
const runGroup=PeruziniNpcGroup.createGroupRunner({policy:folderPolicy});
const diagnoseMenu=PeruziniNpcMenuDiagnostic.createDiagnostic({chromeApi:chrome,policy:folderPolicy,reader:PeruziniPanelReader,identity:PeruziniIdentity,modeInspector:PeruziniNpcJournalCreate.chooseNpcMode,frameInspector:PeruziniNpcJournalCreate.modeFramePointer});
const createEntry=PeruziniNpcJournalCreate.createCreator({policy:folderPolicy,adapter:PeruziniNpcJournalCreate.nativeAdapter({chromeApi:chrome,reader:PeruziniPanelReader,identity:PeruziniIdentity,observeNaming:PeruziniNpcMenuDiagnostic.observeNaming,journalControl:PeruziniJournalNavigator.controlJournal})});
journalController=PeruziniJournalBatch.createController({chromeApi:chrome,enabled,writer:writeCommand,manualExecute,folderPolicy,createEntry,buildNpc,runGroup,diagnoseMenu,navigatorFactory:(grantCurrent,scopeCheck,operationBudgetMs)=>PeruziniJournalNavigator.createNavigator({chromeApi:chrome,reader:PeruziniPanelReader,identity:PeruziniIdentity,enabled,grantCurrent,scopeCheck,operationBudgetMs})});
const pump=PeruziniBridgePump.createPump({
 chromeApi:chrome,client:bridgeClient,enabled,
 credentialCurrent:async p=>{
  const live=(await chrome.storage.local.get(PeruziniBridgeAgent.STORAGE_KEY))[PeruziniBridgeAgent.STORAGE_KEY];
  return live?.deviceId===p.deviceId&&live.token===p.token&&live.expiresAt>Date.now()&&await permission();
 },
 validateInventoryResult:result=>journalController.verifyInventoryResult(result),
 execute:command=>journalController.execute(command)
});
const bridgeAgent=PeruziniBridgeAgent.createAgent({chromeApi:chrome,client:bridgeClient,getConsumerStatus:()=>pump.status(),onHeartbeat:credential=>{pump.start(credential);}});
const permission=()=>chrome.permissions.contains({origins:[BRIDGE_ORIGIN+"/*"]});
const initialized=chrome.storage.local.setAccessLevel({accessLevel:"TRUSTED_CONTEXTS"});
let startup=initialized.then(async()=>{if(await permission())return bridgeAgent.initialize();return {state:"permission_required"};});
startup.catch(()=>{});
async function withAccess(fn){await initialized;await startup.catch(()=>{});if(!await permission())return {state:"permission_required"};return fn();}
chrome.runtime.onInstalled.addListener(()=>{withAccess(()=>bridgeAgent.initialize()).catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>{withAccess(()=>bridgeAgent.initialize()).catch(()=>{});});
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===PeruziniBridgeAgent.ALARM)withAccess(()=>bridgeAgent.heartbeat()).catch(()=>{});});
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
 if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL("sidepanel.html")||!msg||typeof msg!=="object"||!["bridge_pair","bridge_status","bridge_disconnect","bridge_read_enable","bridge_read_disable","bridge_write_arm","bridge_write_cancel","bridge_journal_preview","bridge_journal_approve","bridge_journal_cancel","bridge_journal_status","bridge_journal_recover","bridge_npc_folder_approve","bridge_npc_folder_revoke","bridge_npc_folder_status","bridge_npc_menu_diagnostic","bridge_npc_partial_approve","bridge_npc_partial_discard"].includes(msg.action))return false;
 const run=async()=>{
  await initialized;await startup.catch(()=>{});
  if(msg.action==="bridge_disconnect"){await chrome.storage.local.remove(READ_KEY);await journalController.revokeFolder();await journalController.cancel();const result=await bridgeAgent.disconnect();await pump.stop();return result;}
  if(msg.action==="bridge_read_disable"){await chrome.storage.local.remove(READ_KEY);await journalController.revokeFolder();await journalController.cancel();return {state:"read_disabled"};}
  if(msg.action==="bridge_write_cancel"){await journalController.cancel();return {state:"write_cancelled"};}
  if(msg.action==="bridge_journal_preview"){if(!await permission())return {state:"permission_required"};return PeruziniJournalScope.preview({chromeApi:chrome,enabled});}
  if(msg.action==="bridge_journal_approve"){if(!await permission())return {state:"permission_required"};return journalController.approve(msg.selected,msg.adoptOpen===true);}
  if(msg.action==="bridge_npc_folder_approve"){if(!await permission())return {state:"permission_required"};return journalController.approveFolder();}
  if(msg.action==="bridge_npc_folder_revoke")return journalController.revokeFolder();
  if(msg.action==="bridge_npc_folder_status")return journalController.folderStatus();
  if(msg.action==="bridge_npc_partial_discard"){if(!await permission())return {state:"permission_required"};return journalController.discardUncreatedPartial();}
  if(msg.action==="bridge_npc_partial_approve"){if(!await permission())return {state:"permission_required"};return journalController.approvePartial(msg.spec);}
  if(msg.action==="bridge_npc_menu_diagnostic"){if(!await permission())return {state:"permission_required"};return journalController.menuDiagnostic();}
  if(msg.action==="bridge_journal_cancel")return journalController.cancel();
  if(msg.action==="bridge_journal_status")return journalController.status();
  if(msg.action==="bridge_journal_recover")return journalController.recover();
  if(msg.action==="bridge_write_arm"){if(!await permission()||!await enabled())return {state:"permission_required"};return journalController.manualArm();}
  if(msg.action==="bridge_read_enable"){
   if(!await permission()||!await chrome.permissions.contains({origins:["https://app.roll20.net/*"]}))return {state:"permission_required"};
   await chrome.storage.local.set({[READ_KEY]:true});return {state:"read_enabled"};
  }
  if(!await permission())return {state:"permission_required"};
  if(msg.action==="bridge_status"){const result=await bridgeAgent.heartbeat();return {...result,consumer:pump.status(),legacyDiagnostic:writeCommand.diagnostic()};}
  if(typeof msg.code!=="string"||!/^[0-9a-f]{64}$/.test(msg.code))return {state:"invalid_code"};
  await journalController.revokeFolder();await journalController.cancel();await pump.stop();return bridgeAgent.pair(msg.code);
 };
 run().then(result=>respond(result)).catch(e=>respond({state:e.status===401||e.status===403?"authentication_required":"error",httpStatus:Number.isInteger(e.status)?e.status:null}));
 return true;
});
