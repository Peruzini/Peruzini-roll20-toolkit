"use strict";
// Loaded by the packaged service worker; never by a Roll20 content script.
importScripts("bridge-config.js","bridge-client.js","bridge-agent.js");
const BRIDGE_ORIGIN=globalThis.PeruziniBridgeOrigin;
const bridgeClient=PeruziniBridgeClient.createClient({origin:BRIDGE_ORIGIN,credentials:"include"});
const bridgeAgent=PeruziniBridgeAgent.createAgent({chromeApi:chrome,client:bridgeClient});
const permission=()=>chrome.permissions.contains({origins:[BRIDGE_ORIGIN+"/*"]});
const initialized=chrome.storage.local.setAccessLevel({accessLevel:"TRUSTED_CONTEXTS"});
let startup=initialized.then(async()=>{if(await permission())return bridgeAgent.initialize();return {state:"permission_required"};});
startup.catch(()=>{});
async function withAccess(fn){await initialized;await startup.catch(()=>{});if(!await permission())return {state:"permission_required"};return fn();}
chrome.runtime.onInstalled.addListener(()=>{withAccess(()=>bridgeAgent.initialize()).catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>{withAccess(()=>bridgeAgent.initialize()).catch(()=>{});});
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===PeruziniBridgeAgent.ALARM)withAccess(()=>bridgeAgent.heartbeat()).catch(()=>{});});
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
 if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL("sidepanel.html")||!msg||typeof msg!=="object"||!["bridge_pair","bridge_status","bridge_disconnect"].includes(msg.action))return false;
 const run=async()=>{
  await initialized;await startup.catch(()=>{});
  if(msg.action==="bridge_disconnect")return bridgeAgent.disconnect();
  if(!await permission())return {state:"permission_required"};
  if(msg.action==="bridge_status")return bridgeAgent.heartbeat();
  if(typeof msg.code!=="string"||!/^[0-9a-f]{64}$/.test(msg.code))return {state:"invalid_code"};
  return bridgeAgent.pair(msg.code);
 };
 run().then(result=>respond(result)).catch(e=>respond({state:e.status===401||e.status===403?"authentication_required":"error",httpStatus:Number.isInteger(e.status)?e.status:null}));
 return true;
});
