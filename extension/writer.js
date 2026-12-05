(function(root){
"use strict";
const norm=v=>typeof v==="string"?v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase():"";
function buildWeightBatch(snapshot,plan){
  if(!snapshot?.identity||plan?.target?.campaignId!==snapshot.identity.campaignId||plan.target.characterId!==snapshot.identity.characterId)throw Error("Alvo divergente.");
  const result=[],used=new Set();
  for(const op of plan.operations||[]){
    if(op.module!=="inventory"||op.status!=="fill"||!op.path.endsWith(".unitWeightLb"))continue;
    const rows=(snapshot.repeated?.equipment?.rows||[]).filter(r=>r.rowId===op.rowId&&r.sourceSection==="inventory");
    if(rows.length!==1||used.has(op.rowId))throw Error("Linha ambígua.");
    const r=rows[0],name=r.fields?.itemname;
    if(!norm(name)||r.conflicts?.some(k=>["itemname","itemweight"].includes(k))||r.fields?.itemweight!==""||op.before!==""||typeof op.after!=="number"||!Number.isFinite(op.after)||op.after<0||op.after>1000000)throw Error("Peso ou identidade inválida.");
    used.add(op.rowId);result.push({rowId:op.rowId,name,before:"",after:String(op.after)});
  }
  return result;
}
function applyWeightBatch(doc,identity,batch){
  if(!identity?.characterName||!identity.frameName||String(doc.defaultView.name)!==identity.frameName||!Array.isArray(batch)||batch.length>200)throw Error("Contexto do iframe inválido.");
  const visible=e=>!!(e.getClientRects().length&&doc.defaultView.getComputedStyle(e).visibility!=="hidden");
  const roots=[...doc.querySelectorAll(".charsheet")].filter(r=>[...r.querySelectorAll('[name="attr_character_name"]')].some(e=>e.closest(".charsheet")===r&&visible(e)&&e.value===identity.characterName));
  if(roots.length!==1)throw Error("Ficha não única.");
  const sheet=roots[0],seen=new Set(),targets=[];
  for(const op of batch){
    if(!op||!/^[-A-Za-z0-9_]+$/.test(op.rowId)||seen.has(op.rowId)||op.before!==""||typeof op.after!=="string"||!/^\d+(?:\.\d+)?$/.test(op.after)||Number(op.after)>1000000)throw Error("Operação inválida.");
    seen.add(op.rowId);
    const rows=[...sheet.querySelectorAll("[data-reprowid], [data-rep-row-id]")].filter(r=>(r.getAttribute("data-reprowid")||r.getAttribute("data-rep-row-id"))===op.rowId);
    if(rows.length!==1)throw Error("Linha não única: "+op.name);
    const row=rows[0],group=row.closest("[data-groupname],fieldset[class*='repeating_'],.repcontainer");
    const g=group?.getAttribute("data-groupname")||[...(group?.classList||[])].find(c=>c==="repeating_inventory");
    if(g!=="repeating_inventory")throw Error("Seção não confirmada.");
    const names=[...row.querySelectorAll('[name="attr_itemname"]')],weights=[...row.querySelectorAll('input[name="attr_itemweight"]')];
    if(!names.length||names.some(e=>norm(e.value)!==norm(op.name))||weights.length!==1)throw Error("Controle não único: "+op.name);
    const e=weights[0];
    if(e.disabled||e.readOnly||!["text","number"].includes(e.type)||!visible(e)||e.value!==op.before)throw Error("Campo indisponível ou preenchido: "+op.name);
    targets.push({e,op});
  }
  const result=[];
  for(const {e,op} of targets){
    if(!e.isConnected||e.value!==op.before){result.push({name:op.name,status:"blocked"});break;}
    const setter=Object.getOwnPropertyDescriptor(doc.defaultView.HTMLInputElement.prototype,"value")?.set;
    if(!setter)throw Error("Setter indisponível.");
    setter.call(e,op.after);
    e.dispatchEvent(new doc.defaultView.Event("input",{bubbles:true}));
    e.dispatchEvent(new doc.defaultView.Event("change",{bubbles:true}));
    result.push({name:op.name,status:e.value===op.after?"dom-updated":"not-confirmed",after:e.value});
    if(e.value!==op.after)break;
  }
  return {mode:"weight-only",results:result,persistenceConfirmed:false};
}
const api={buildWeightBatch,applyWeightBatch};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniWriter=api;
})(globalThis);
