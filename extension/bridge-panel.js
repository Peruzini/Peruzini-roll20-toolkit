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
 const journal=$("bridgeJournalPreview"),journalOutput=$("bridgeJournalOutput");
 if(journal&&journalOutput)journal.addEventListener("click",async()=>{journal.disabled=true;journalOutput.textContent="Consultando pasta autorizada...";try{const p=await chrome.runtime.sendMessage({action:"bridge_journal_preview"});journalOutput.textContent=p?.state==="journal_preview"?p.folderName+" — "+p.members.length+" fichas elegíveis\\n"+p.members.map(m=>m.characterName+" ["+m.characterId+"]").join("\\n"):"Inventário bloqueado: "+(p?.reason||p?.state||"indisponível");}catch{journalOutput.textContent="Inventário indisponível.";}finally{journal.disabled=false;}});
 $("bridgeSite").addEventListener("click",()=>chrome.tabs.create({url:origin+"/"}));
 run(()=>chrome.runtime.sendMessage({action:"bridge_status"}));
})();
