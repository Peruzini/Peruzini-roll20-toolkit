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
 const journal=$("bridgeJournalPreview"),journalOutput=$("bridgeJournalOutput"),list=$("bridgeJournalList"),approve=$("bridgeJournalApprove"),adopt=$("bridgeJournalAdopt"),cancel=$("bridgeJournalCancel"),recover=$("bridgeJournalRecover"),batchStatus=$("bridgeJournalStatus");let members=[],boxes=new Map(),journalBusy=false;
 const selectedMembers=()=>members.filter(m=>boxes.get(m.characterId)?.checked===true);
 const updateSelection=()=>{const n=selectedMembers().length;approve.textContent="Autorizar lote selecionado ("+n+"/12)";approve.disabled=journalBusy||n===0||n>12;if(adopt)adopt.disabled=journalBusy||n!==1;};
 const setJournalBusy=v=>{journalBusy=v;journal.disabled=v;for(const b of boxes.values())b.disabled=v;updateSelection();};
 const show=p=>{journalOutput.textContent=p?.state==="npc_folder_approved"?"Peruzini NPC autorizado até revogação.":p?.state==="npc_folder_revoked"?"Autorização persistente revogada.":p?.state==="journal_adopt_approved"?"Conferência da ficha aberta autorizada (somente leitura; fechar, reabrir e fechar).":p?.state==="journal_approved"?"Lote autorizado: "+p.count+" fichas até "+new Date(p.expiresAt).toLocaleTimeString():String(p?.state||"indisponível")+(p?.reason?" — "+p.reason:"");if(p?.recovery)journalOutput.textContent+="\nBloqueio: "+JSON.stringify(p.recovery);if(p?.recoveryVerified)journalOutput.textContent+=" — remoção confirmada";if(p?.partial)journalOutput.textContent+="\nCheckpoint de recuperação: "+JSON.stringify(p.partial,null,2);if(p?.diagnostic)journalOutput.textContent+="\nDiagnóstico da última navegação: "+JSON.stringify(p.diagnostic,null,2)};
 if(journal&&list&&approve&&cancel&&recover&&batchStatus){
  journal.addEventListener("click",async()=>{
   if(journalBusy)return;members=[];boxes.clear();list.replaceChildren();setJournalBusy(true);
   try{
    const p=await chrome.runtime.sendMessage({action:"bridge_journal_preview"});
    if(p?.state!=="journal_preview"){show(p);return}
    members=p.members;
    for(const m of members){
     const label=document.createElement("label"),box=document.createElement("input");
     label.className="journal-choice";box.type="checkbox";box.value=m.characterId;box.checked=false;box.disabled=journalBusy;
     box.addEventListener("change",updateSelection);boxes.set(m.characterId,box);
     label.append(box,document.createTextNode(" "+m.characterName));list.append(label);
    }
    journalOutput.textContent=p.folderName+" → "+p.missionFolderName+" — "+members.length+" fichas elegíveis"+(!members.length&&p.diagnostics?"\nDiagnóstico: "+JSON.stringify(p.diagnostics):"");
   }catch{members=[];boxes.clear();list.replaceChildren();show({state:"error"})}
   finally{setJournalBusy(false)}
  });
  approve.addEventListener("click",async()=>{
   if(journalBusy)return;
   const selected=selectedMembers(),n=selected.length;
   if(n===0||n>12){show({state:"journal_blocked",reason:n===0?"Nenhuma ficha marcada":"Foram marcadas "+n+" fichas; limite de 12"});updateSelection();return}
   setJournalBusy(true);
   try{show(await chrome.runtime.sendMessage({action:"bridge_journal_approve",selected}))}
   catch{show({state:"error"})}
   finally{setJournalBusy(false)}
  });
  if(adopt)adopt.addEventListener("click",async()=>{
   const selected=selectedMembers();
   if(journalBusy||selected.length!==1)return;
   setJournalBusy(true);
   try{show(await chrome.runtime.sendMessage({action:"bridge_journal_approve",selected,adoptOpen:true}))}
   catch{show({state:"error"})}finally{setJournalBusy(false)}
  });
  updateSelection();
  cancel.addEventListener("click",async()=>{try{show(await chrome.runtime.sendMessage({action:"bridge_journal_cancel"}))}catch{show({state:"error"})}});
  batchStatus.addEventListener("click",async()=>{try{show(await chrome.runtime.sendMessage({action:"bridge_journal_status"}))}catch{show({state:"error"})}});
  recover.addEventListener("click",async()=>{if(!confirm("Conferiu o resultado anterior e fechou as fichas? Isto apenas remove o bloqueio local; não repete a operação."))return;try{show(await chrome.runtime.sendMessage({action:"bridge_journal_recover"}))}catch{show({state:"error"})}});
 }
 const folderToggle=$("bridgeNpcFolderToggle");
 if(folderToggle){let on=false;const paint=r=>{on=r?.state==="npc_folder_approved";folderToggle.textContent=on?"Revogar acesso persistente a Peruzini NPC":"Autorizar Peruzini NPC e subpastas";};chrome.runtime.sendMessage({action:"bridge_npc_folder_status"}).then(paint).catch(()=>{});folderToggle.addEventListener("click",async()=>{folderToggle.disabled=true;try{const r=await chrome.runtime.sendMessage({action:on?"bridge_npc_folder_revoke":"bridge_npc_folder_approve"});if(["npc_folder_approved","npc_folder_revoked"].includes(r?.state))paint(r);show(r);}catch{show({state:"error"})}finally{folderToggle.disabled=false;}});}
 const partialButton=$("bridgeNpcPartialApprove"),partialSpec=$("bridgeNpcPartialSpec");
 if(partialButton&&partialSpec)partialButton.addEventListener("click",async()=>{if(journalBusy)return;let spec;try{spec=JSON.parse(partialSpec.value);if(!spec||Object.keys(spec).length!==4||!["entryId","parentFolderId","observedName","name"].every(k=>typeof spec[k]==="string"&&spec[k].length>0))throw Error("invalid")}catch{show({state:"npc_partial_blocked",reason:"JSON inválido"});return}if(!confirm("Autorizar apenas a recuperação deste personagem existente?\nID: "+spec.entryId+"\nPasta: "+spec.parentFolderId+"\nNome atual: "+spec.observedName+"\nNome final: "+spec.name+"\nPermite nomear e converter somente esta ficha para NPC. Não cria outra."))return;partialButton.disabled=true;setJournalBusy(true);try{const r=await chrome.runtime.sendMessage({action:"bridge_npc_partial_approve",spec});journalOutput.textContent=JSON.stringify(r,null,2);if(r?.state==="npc_partial_approved")partialSpec.value="";}catch{show({state:"error"})}finally{setJournalBusy(false);partialButton.disabled=false;}});
 const discardPartial=$("bridgeNpcPartialDiscard");if(discardPartial)discardPartial.addEventListener("click",async()=>{if(journalBusy||!confirm("Conferiu que nenhum personagem novo foi criado? Descarta apenas a intenção local sem ID, se a lista da pasta continuar igual. Não exclui fichas."))return;discardPartial.disabled=true;setJournalBusy(true);try{show(await chrome.runtime.sendMessage({action:"bridge_npc_partial_discard"}))}catch{show({state:"error"})}finally{setJournalBusy(false);discardPartial.disabled=false;}});
 const menuDiagnostic=$("bridgeNpcMenuDiagnostic");if(menuDiagnostic)menuDiagnostic.textContent="Diagnosticar interface NPC (somente leitura)";
 if(menuDiagnostic)menuDiagnostic.addEventListener("click",async()=>{if(journalBusy)return;menuDiagnostic.disabled=true;setJournalBusy(true);try{const r=await chrome.runtime.sendMessage({action:"bridge_npc_menu_diagnostic"});journalOutput.textContent=JSON.stringify(r,null,2);}catch{show({state:"error"})}finally{setJournalBusy(false);menuDiagnostic.disabled=false;}});
 $("bridgeSite").addEventListener("click",()=>chrome.tabs.create({url:origin+"/"}));
 run(()=>chrome.runtime.sendMessage({action:"bridge_status"}));
})();
