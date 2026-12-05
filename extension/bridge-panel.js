"use strict";
(()=>{
 const $=id=>document.getElementById(id);
 const status=$("bridgeStatus"),code=$("bridgeCode"),pair=$("bridgePair"),refresh=$("bridgeRefresh"),disconnect=$("bridgeDisconnect");
 const origin=globalThis.PeruziniBridgeOrigin;
 const labels={write_enabled:"Edição geral habilitada nesta ficha durante a sessão.",write_cancelled:"Autorização de escrita removida.",write_blocked:"Controle indisponível ou não inequívoco.",read_enabled:"Leitura remota habilitada.",read_disabled:"Leitura remota desabilitada.",unpaired:"Sem pareamento.",paired:"Pareado.",connected:"Conectado — heartbeat confirmado.",offline:"Sem comunicação; credencial preservada.",expired:"Credencial expirada. Gere novo código.",authentication_required:"Sessão ou credencial rejeitada. Abra o Site privado e autentique-se; confira a revogação.",permission_required:"Autorize somente o Site privado.",invalid_code:"Código inválido.",error:"Não foi possível concluir a operação."};
 function render(result){status.textContent=(labels[result?.state]||"Resposta indisponível.")+(result?.httpStatus?" (HTTP "+result.httpStatus+")":"")+(result?.characterName?" Ficha: "+result.characterName:"")+(result?.reason?" ("+result.reason+")":"")+(result?.consumer?" | Fila: "+result.consumer.state+(result.consumer.httpStatus?" HTTP "+result.consumer.httpStatus:""):"")+(result?.legacyDiagnostic?" | Legacy: campo "+(result.legacyDiagnostic.index+1)+"; "+result.legacyDiagnostic.reason+"; pontos acessíveis "+result.legacyDiagnostic.accessibleSamples+"; sobreposição "+(result.legacyDiagnostic.hits.join(", ")||"nenhuma"):"");}
 async function run(fn){for(const b of [pair,refresh,disconnect])b.disabled=true;try{render(await fn());}catch{render({state:"error"});}finally{for(const b of [pair,refresh,disconnect])b.disabled=false;}}
 pair.addEventListener("click",()=>run(async()=>{
  const value=code.value.trim();code.value="";
  if(!/^[0-9a-f]{64}$/.test(value))return {state:"invalid_code"};
  const granted=await chrome.permissions.request({origins:[origin+"/*"]});
  if(!granted)return {state:"permission_required"};
  return chrome.runtime.sendMessage({action:"bridge_pair",code:value});
 }));
 refresh.addEventListener("click",()=>run(()=>chrome.runtime.sendMessage({action:"bridge_status"})));
 disconnect.addEventListener("click",()=>run(()=>chrome.runtime.sendMessage({action:"bridge_disconnect"})));
 $("bridgeReadEnable").addEventListener("click",()=>run(async()=>{
  if(!await chrome.permissions.request({origins:["https://app.roll20.net/*"]}))return {state:"permission_required"};
  return chrome.runtime.sendMessage({action:"bridge_read_enable"});
 }));
 $("bridgeReadDisable").addEventListener("click",()=>run(()=>chrome.runtime.sendMessage({action:"bridge_read_disable"})));
 $("bridgeWriteArm").addEventListener("click",()=>run(()=>chrome.runtime.sendMessage({action:"bridge_write_arm"})));
 $("bridgeWriteCancel").addEventListener("click",()=>run(()=>chrome.runtime.sendMessage({action:"bridge_write_cancel"})));
 const journal=$("bridgeJournalPreview"),journalOutput=$("bridgeJournalOutput"),list=$("bridgeJournalList"),approve=$("bridgeJournalApprove"),cancel=$("bridgeJournalCancel"),recover=$("bridgeJournalRecover"),batchStatus=$("bridgeJournalStatus");let members=[];
 const show=p=>{journalOutput.textContent=p?.state==="journal_approved"?"Lote autorizado: "+p.count+" fichas até "+new Date(p.expiresAt).toLocaleTimeString():String(p?.state||"indisponível")+(p?.reason?" — "+p.reason:"")};
 if(journal&&list&&approve&&cancel&&recover&&batchStatus){
  journal.addEventListener("click",async()=>{journal.disabled=true;approve.disabled=true;members=[];list.replaceChildren();try{const p=await chrome.runtime.sendMessage({action:"bridge_journal_preview"});if(p?.state!=="journal_preview"){show(p);return}members=p.members;for(const m of members){const label=document.createElement("label"),box=document.createElement("input");box.type="checkbox";box.value=m.characterId;label.append(box,document.createTextNode(" "+m.characterName));list.append(label,document.createElement("br"))}journalOutput.textContent=p.folderName+" → "+p.missionFolderName+" — "+members.length+" fichas elegíveis"+(!members.length&&p.diagnostics?"\nDiagnóstico: "+JSON.stringify(p.diagnostics):"");approve.disabled=!members.length}catch{show({state:"error"})}finally{journal.disabled=false}});
  approve.addEventListener("click",async()=>{approve.disabled=true;try{const ids=new Set(Array.from(list.querySelectorAll("input:checked"),x=>x.value));const selected=members.filter(m=>ids.has(m.characterId));if(!selected.length||selected.length>12){show({state:"journal_blocked",reason:"Selecione de 1 a 12 fichas"});return}show(await chrome.runtime.sendMessage({action:"bridge_journal_approve",selected}))}catch{show({state:"error"})}finally{approve.disabled=false}});
  cancel.addEventListener("click",async()=>{try{show(await chrome.runtime.sendMessage({action:"bridge_journal_cancel"}))}catch{show({state:"error"})}});
  batchStatus.addEventListener("click",async()=>{try{show(await chrome.runtime.sendMessage({action:"bridge_journal_status"}))}catch{show({state:"error"})}});
  recover.addEventListener("click",async()=>{if(!confirm("Conferiu o resultado anterior e fechou as fichas? Isto apenas remove o bloqueio local; não repete a operação."))return;try{show(await chrome.runtime.sendMessage({action:"bridge_journal_recover"}))}catch{show({state:"error"})}});
 }
 $("bridgeSite").addEventListener("click",()=>chrome.tabs.create({url:origin+"/"}));
 run(()=>chrome.runtime.sendMessage({action:"bridge_status"}));
})();
