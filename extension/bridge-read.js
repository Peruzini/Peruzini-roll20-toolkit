(function(root){
"use strict";
const selectionApi=typeof module!=="undefined"&&module.exports?require("./read-selection.js"):root.PeruziniReadSelection;
const VERSION="r20-bridge-1",id=x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x);
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function validCommand(c,now){
 return exact(c,["version","requestId","type","target","issuedAt","expiresAt",...(Object.hasOwn(c??{},"selection")?["selection"]:[])])&&(!Object.hasOwn(c,"selection")||selectionApi.validSelection(c.selection))&&c.version===VERSION&&c.type==="read_open_sheet"&&typeof c.requestId==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.requestId)&&exact(c.target,["campaignId","characterId"])&&id(c.target.campaignId)&&id(c.target.characterId)&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=60000;
}
function createReader({chromeApi,reader,identity,clock=Date.now,enabled=async()=>false}){
 const editor=url=>{try{const u=new URL(url);return u.origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(u.pathname)}catch{return false}};
 return async command=>{
  if(!validCommand(command,clock()))throw Error("Invalid or expired command");
  const base={version:VERSION,requestId:command.requestId,target:command.target};
  const reject=(status,error)=>({...base,status,data:null,error});
  try{
   if(!await enabled()||!await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"]}))return reject("unavailable","Leitura remota não habilitada ou domínio não autorizado.");
   const tabs=(await chromeApi.tabs.query({url:"https://app.roll20.net/*"})).filter(t=>editor(t.url));
   if(tabs.length!==1)return reject(tabs.length?"ambiguous":"unavailable","Mantenha exatamente uma guia do editor Roll20.");
   const t=tabs[0];
   const check=async()=>{const live=await chromeApi.tabs.get(t.id);if(!await enabled()||!await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"]})||clock()>=command.expiresAt||live.id!==t.id||live.windowId!==t.windowId||live.url!==t.url||!editor(live.url))throw Error("Contexto indisponível");};
   await check();const first=await reader.scan(t.id);
   if(!identity.targetMatches(first.resolved,command.target))return reject(first.resolved?.candidateCount>1?"ambiguous":"identity_mismatch","Abra somente a ficha solicitada na campanha correta.");
   const data=await reader.read(t.id,first,check,command.selection??null);await check();
   if(data?.schemaVersion!=="0.3.0"||data.identity?.campaignId!==command.target.campaignId||data.identity?.characterId!==command.target.characterId||data.coverage?.status!=="partial")return reject("identity_mismatch","Identidade da leitura não confirmada.");
   if(command.selection&&!selectionApi.validSelectedData(data,command.selection))return reject("error","Seleção não confirmada pelo leitor.");
   if(new TextEncoder().encode(JSON.stringify(data)).byteLength>128*1024)return reject("error","Snapshot excede limite de leitura.");
   return {...base,status:"ok",data,error:null};
  }catch{return reject("error","Leitura interrompida por contexto ou acesso indisponível.");}
 };
}
const api={createReader,validCommand};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniBridgeRead=api;
})(globalThis);
