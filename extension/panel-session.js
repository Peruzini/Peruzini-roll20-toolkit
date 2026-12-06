(function(root){
"use strict";
function validEditor(url){
  try{const u=new URL(url);return u.origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(u.pathname);}catch{return false;}
}
function createSession(){
  let generation=0,active=null;
  return {
    bind(tab){if(!Number.isInteger(tab?.id)||!Number.isInteger(tab?.windowId)||!validEditor(tab.url))throw Error("Clique no ícone da extensão na guia do editor Roll20.");active=Object.freeze({tabId:tab.id,windowId:tab.windowId,url:tab.url,generation:++generation});return active;},
    invalidate(){generation++;active=null;},
    current(){return active;},
    assert(ticket,tab){if(!active||ticket!==active||ticket.generation!==generation||tab?.id!==ticket.tabId||tab.windowId!==ticket.windowId||tab.url!==ticket.url||!validEditor(tab.url))throw Error("Contexto mudou. Execute novamente na ficha correta.");return true;}
  };
}
const api={validEditor,createSession};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniPanelSession=api;
})(globalThis);
