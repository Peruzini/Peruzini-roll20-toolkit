"use strict";
// Loaded by the packaged service worker; never by a Roll20 content script.
importScripts("bridge-config.js","bridge-client.js","bridge-agent.js","identity.js","exporter.js","panel-reader.js","bridge-read.js","general-write.js");
const BRIDGE_ORIGIN=globalThis.PeruziniBridgeOrigin;
const bridgeClient=PeruziniBridgeClient.createClient({origin:BRIDGE_ORIGIN,credentials:"include"});
const READ_KEY="peruziniRemoteReadEnabled";
const enabled=async()=>(await chrome.storage.local.get(READ_KEY))[READ_KEY]===true;
const readCommand=PeruziniBridgeRead.createReader({chromeApi:chrome,reader:PeruziniPanelReader,identity:PeruziniIdentity,enabled});
const writeCommand=PeruziniGeneralWrite.createWriter({chromeApi:chrome,reader:PeruziniPanelReader,identity:PeruziniIdentity,enabled});
const bridgeAgent=PeruziniBridgeAgent.createAgent({chromeApi:chrome,client:bridgeClient,onHeartbeat:async credential=>{
 const command=await bridgeClient.poll(credential);
 if(command===null)return;
 const result=await (["edit_sheet_fields","manage_sheet_row"].includes(command.type)?writeCommand.execute(command):readCommand(command));
 if(command.type==="read_open_sheet"&&result.status==="ok"&&!await enabled())return;
 await bridgeClient.submit(credential,result);
}});
const permission=()=>chrome.permissions.contains({origins:[BRIDGE_ORIGIN+"/*"]});
const initialized=chrome.storage.local.setAccessLevel({accessLevel:"TRUSTED_CONTEXTS"});
let startup=initialized.then(async()=>{if(await permission())return bridgeAgent.initialize();return {state:"permission_required"};});
startup.catch(()=>{});
async function withAccess(fn){await initialized;await startup.catch(()=>{});if(!await permission())return {state:"permission_required"};return fn();}
chrome.runtime.onInstalled.addListener(()=>{withAccess(()=>bridgeAgent.initialize()).catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>{withAccess(()=>bridgeAgent.initialize()).catch(()=>{});});
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===PeruziniBridgeAgent.ALARM)withAccess(()=>bridgeAgent.heartbeat()).catch(()=>{});});
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
 if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL("sidepanel.html")||!msg||typeof msg!=="object"||!["bridge_pair","bridge_status","bridge_disconnect","bridge_read_enable","bridge_read_disable","bridge_write_arm","bridge_write_cancel"].includes(msg.action))return false;
 const run=async()=>{
  await initialized;await startup.catch(()=>{});
  if(msg.action==="bridge_disconnect"){await chrome.storage.local.remove(READ_KEY);await writeCommand.clear();return bridgeAgent.disconnect();}
  if(msg.action==="bridge_read_disable"){await chrome.storage.local.remove(READ_KEY);await writeCommand.clear();return {state:"read_disabled"};}
  if(msg.action==="bridge_write_cancel"){await writeCommand.clear();return {state:"write_cancelled"};}
  if(msg.action==="bridge_write_arm"){if(!await permission()||!await enabled())return {state:"permission_required"};return writeCommand.arm();}
  if(msg.action==="bridge_read_enable"){
   if(!await permission()||!await chrome.permissions.contains({origins:["https://app.roll20.net/*"]}))return {state:"permission_required"};
   await chrome.storage.local.set({[READ_KEY]:true});return {state:"read_enabled"};
  }
  if(!await permission())return {state:"permission_required"};
  if(msg.action==="bridge_status")return bridgeAgent.heartbeat();
  if(typeof msg.code!=="string"||!/^[0-9a-f]{64}$/.test(msg.code))return {state:"invalid_code"};
  await writeCommand.clear();return bridgeAgent.pair(msg.code);
 };
 run().then(result=>respond(result)).catch(e=>respond({state:e.status===401||e.status===403?"authentication_required":"error",httpStatus:Number.isInteger(e.status)?e.status:null}));
 return true;
});
