(function(root){
"use strict";
const norm=v=>String(v??"").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
function locate(doc,id,op){
  if(!id?.characterName||!id.frameName||String(doc.defaultView.name)!==id.frameName)throw Error("Vínculo do iframe mudou.");
  if(!op||!/^[-A-Za-z0-9_]+$/.test(op.rowId)||!norm(op.name)||op.before!==""||typeof op.after!=="string"||!/^\d+(?:\.\d+)?$/.test(op.after)||Number(op.after)>1000000)throw Error("Operação piloto inválida.");
  const visible=e=>!!(e.getClientRects().length&&doc.defaultView.getComputedStyle(e).visibility!=="hidden");
  const roots=[...doc.querySelectorAll(".charsheet")].filter(r=>[...r.querySelectorAll('[name="attr_character_name"]')].some(e=>e.closest(".charsheet")===r&&visible(e)&&e.value===id.characterName));
  if(roots.length!==1)throw Error("Raiz da ficha não é única.");
  const rows=[...roots[0].querySelectorAll("[data-reprowid],[data-rep-row-id]")].filter(r=>(r.getAttribute("data-reprowid")||r.getAttribute("data-rep-row-id"))===op.rowId);
  if(rows.length!==1)throw Error("Linha de inventário não é única.");
  const row=rows[0],names=[...row.querySelectorAll('[name="attr_itemname"]')],weights=[...row.querySelectorAll('input[name="attr_itemweight"]')];
  if(!names.length||names.some(e=>norm(e.value)!==norm(op.name)))throw Error("Nome da linha não coincide.");
  const section=e=>{const g=e.closest("[data-groupname],fieldset[class*='repeating_'],.repcontainer");return (g?.getAttribute("data-groupname")||[...(g?.classList||[])].find(c=>c.startsWith("repeating_"))||"").replace(/^repeating_/,"");};
  if(weights.length!==1)throw Error("Controles de peso encontrados: "+weights.length);
  const e=weights[0],info={section:section(e),type:e.type,visible:visible(e),disabled:e.disabled,readOnly:e.readOnly,empty:e.value==="",connected:e.isConnected};
  if(info.section!=="inventory"||!["text","number"].includes(info.type)||!info.visible||info.disabled||info.readOnly||!info.empty||!info.connected)throw Error("Campo não elegível: "+JSON.stringify(info)+". Abra os detalhes do item, se necessário.");
  return {e,info};
}
function execute(doc,id,op,mode){
  if(mode!=="probe"&&mode!=="apply")throw Error("Modo inválido.");
  const {e,info}=locate(doc,id,op);
  if(mode==="probe")return {status:"ready",name:op.name,info,persistenceConfirmed:false};
  const win=doc.defaultView,setter=Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype,"value")?.set;
  if(!setter)throw Error("Setter nativo indisponível.");
  e.focus();
  if(!e.isConnected||e.value!=="")throw Error("Campo mudou após receber foco.");
  setter.call(e,op.after);
  e.dispatchEvent(new win.Event("input",{bubbles:true}));
  e.dispatchEvent(new win.Event("change",{bubbles:true}));
  e.blur();
  return {status:e.value===op.after?"dom-updated":"not-confirmed",name:op.name,after:e.value,persistenceConfirmed:false};
}
root.PeruziniPilot={execute};
if(typeof module!=="undefined"&&module.exports)module.exports={execute};
})(globalThis);
