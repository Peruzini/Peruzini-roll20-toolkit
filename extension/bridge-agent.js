(function(root){
"use strict";
// The deployment must supply the exact HTTPS Site origin, with matching
// Chrome host permission. This module never searches for or guesses a URL.
const STORAGE_KEY="peruziniBridgeCredential",ALARM="peruzini-bridge-heartbeat";
function createAgent({chromeApi,client,clock=Date.now,onHeartbeat=null,getConsumerStatus=null}){
 const store=chromeApi.storage.local;
 let flight=Promise.resolve();
 // Serialize changes and heartbeat to prevent stale state from replacing a pair.
 const serial=fn=>{const p=flight.then(fn,fn);flight=p.catch(()=>{});return p;};
 async function credential(){return (await store.get(STORAGE_KEY))[STORAGE_KEY]??null;}
 async function stop(){await store.remove(STORAGE_KEY);await chromeApi.alarms.clear(ALARM);}
 async function pulse(){
  const p=await credential();if(!p)return {state:"unpaired"};
  if(p.expiresAt<=clock()){await stop();return {state:"expired"};}
  try{await client.heartbeat(p,getConsumerStatus?getConsumerStatus():null);if(onHeartbeat){try{await onHeartbeat(p);}catch{/* No retry or sensitive logging. */}}return {state:"connected",expiresAt:p.expiresAt};}
  catch(e){if(e.status===401||e.status===403)return {state:"authentication_required"};return {state:"offline"};}
 }
 return {
  async initialize(){await store.setAccessLevel({accessLevel:"TRUSTED_CONTEXTS"});return serial(async()=>{if(await credential()){await chromeApi.alarms.create(ALARM,{periodInMinutes:0.5});return pulse();}return {state:"unpaired"};});},
  pair:code=>serial(async()=>{const p=await client.pair(code);await store.set({[STORAGE_KEY]:p});await chromeApi.alarms.create(ALARM,{periodInMinutes:0.5});return pulse();}),
  heartbeat:()=>serial(pulse),
  disconnect:()=>serial(async()=>{await stop();return {state:"unpaired",serverRevocationRequired:true};}),
  async localStatus(){const p=await credential();return {state:p&&p.expiresAt>clock()?"paired":"unpaired",expiresAt:p?.expiresAt??null};}
 };
}
const api={createAgent,ALARM,STORAGE_KEY};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniBridgeAgent=api;
})(globalThis);
