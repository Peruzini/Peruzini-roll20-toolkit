"use strict";
const scanButton=document.getElementById("scan"), exportButton=document.getElementById("export"), output=document.getElementById("result");
const importButton=document.getElementById("simulate"), fileInput=document.getElementById("patch"), preview=document.getElementById("preview");
async function scan(tabId, expected=null) {
  const target={tabId,allFrames:true};
  await chrome.scripting.executeScript({target,files:["detector.js"]});
  const frames=await chrome.scripting.executeScript({target,func:(id)=>globalThis.PeruziniDetector.inspectDocument(document,id),args:[expected]});
  const reports=frames.filter(f=>f.result).map(f=>({frameId:f.frameId,report:f.result}));
  return {reports,resolved:PeruziniIdentity.resolve(reports)};
}
function download(data) {
  const blob=new Blob([JSON.stringify(data,null,2)+"\n"],{type:"application/json"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;
  a.download="roll20-sheet-"+data.identity.characterName.replace(/[^a-zA-Z0-9_-]+/g,"_").slice(0,64)+".json";
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function run(mode) {
  scanButton.disabled=exportButton.disabled=importButton.disabled=fileInput.disabled=true;
  preview.textContent="";
  preview.hidden=true;
  try {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(!tab?.id||!tab.url)throw Error("Nenhuma guia acessível.");
    const url=new URL(tab.url);
    if(url.origin!=="https://app.roll20.net"||!/^\/editor(?:\/|$)/.test(url.pathname))throw Error("Abra o editor em https://app.roll20.net/editor/.");
    const first=await scan(tab.id);
    const resolved=first.resolved,id=resolved.identity;
    output.textContent=[id?"Identidade candidata localizada":"Identidade não confirmada","Campanha: "+(resolved.campaignName||"não detectada"),"Candidatas: "+(resolved.candidateCount??"indisponível"),...(id?["Personagem: "+id.characterName,"ID campanha: "+id.campaignId,"ID personagem: "+id.characterId]:[]),resolved.reason,"Escrita bloqueada."].join("\n");
    if(mode==="scan"){
      preview.textContent="Diagnóstico técnico (sem valores da ficha):\n"+JSON.stringify(first.reports.map(({frameId,report:r})=>({frameId,classicCampaignMarker:r.classicCampaignMarker,dualMarker:r.dualMarker,modernMarker:r.modernMarker,candidateCount:r.candidateCount,...r.diagnostics})),null,2);
      preview.hidden=false;
      return;
    }
    if(!id)throw Error("Exportação bloqueada: identidade não confirmada.");
    const second=await scan(tab.id,id);
    if(!PeruziniIdentity.targetMatches(second.resolved,id)||second.resolved.identity.frameId!==id.frameId)throw Error("Alvo mudou durante a leitura.");
    const candidate=second.reports.find(r=>r.frameId===id.frameId)?.report.candidates[0];
    if(!Array.isArray(candidate?.fields))throw Error("Campos indisponíveis.");
    const data=PeruziniExporter.assemble(candidate,second.resolved);
    if(mode==="export"){
      download(data);
      output.textContent+="\nDownload solicitado. Cobertura parcial; campos ausentes não são zeros.";
    }else if(mode==="simulate"){
      const file=fileInput.files[0];
      if(!file||file.size>1048576)throw Error("Selecione um JSON de até 1 MiB.");
      const patch=JSON.parse(await file.text());
      const plan=patch?.schemaVersion==="yi02-0.7.0"?PeruziniNarrative.planBundle(data,patch,{inventory:PeruziniInventory.planInventory,spells:PeruziniSpells.planSpells,narrative:PeruziniNarrative.planNarrative}):patch?.schemaVersion==="0.7.0"?PeruziniNarrative.planNarrative(data,patch):patch?.schemaVersion==="0.6.0"?PeruziniSpells.planSpells(data,patch):patch?.schemaVersion==="0.5.0"?PeruziniInventory.planInventory(data,patch):PeruziniImporter.plan(data,patch);
      const labels={fill:"Preencher (simulação)",unchanged:"Já presente",preserve:"Preservar",blocked:"Bloqueado",duplicate:"Duplicado",review:"Revisão necessária"};
      preview.textContent=Object.entries(plan.summary).map(([k,v])=>labels[k]+": "+v).join("\n")+"\n\n"+plan.operations.map(o=>labels[o.status]+" | "+o.path+"\nAtual: "+JSON.stringify(o.before)+"\nProposto: "+JSON.stringify(o.after)+"\n"+o.reason).join("\n\n");
      if(plan.weight)preview.textContent+="\n\nPeso conhecido dos itens únicos solicitados: "+plan.weight.knownRequestedWeightLb+" lb\nItens sem peso informado: "+plan.weight.unknownRequestedWeightItems+"\nAtaques observados: "+plan.attackPolicy.observedRows+" (preservados; nenhum comando de escrita)";
      if(plan.slotPolicy)preview.textContent+="\n\nEspaços de magia: preservados. Ataques observados: "+plan.attackPolicy.observedRows+"; nenhuma criação ou alteração automática.";
      if(plan.languagePolicy)preview.textContent+="\n\nIdiomas existentes preservados. Leitura e escrita não inferidas.";
      preview.hidden=false;
      output.textContent+="\nSimulação concluída. Nenhuma alteração aplicada.";
    }
  } catch(err){output.textContent="Operação indisponível: "+err.message;}
  finally{scanButton.disabled=exportButton.disabled=importButton.disabled=fileInput.disabled=false;}
}
scanButton.addEventListener("click",()=>run("scan"));
exportButton.addEventListener("click",()=>run("export"));

importButton.addEventListener("click",()=>run("simulate"));
fileInput.addEventListener("change",()=>{preview.textContent="";preview.hidden=true;});
