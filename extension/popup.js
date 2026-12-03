"use strict";
const scanButton=document.getElementById("scan"), exportButton=document.getElementById("export"), output=document.getElementById("result");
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
async function run(doExport) {
  scanButton.disabled=exportButton.disabled=true;
  try {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(!tab?.id||!tab.url)throw Error("Nenhuma guia acessível.");
    const url=new URL(tab.url);
    if(url.origin!=="https://app.roll20.net"||!/^\/editor(?:\/|$)/.test(url.pathname))throw Error("Abra o editor em https://app.roll20.net/editor/.");
    const first=await scan(tab.id);
    const resolved=first.resolved,id=resolved.identity;
    output.textContent=[id?"Identidade candidata localizada":"Identidade não confirmada","Campanha: "+(resolved.campaignName||"não detectada"),"Candidatas: "+(resolved.candidateCount??"indisponível"),...(id?["Personagem: "+id.characterName,"ID campanha: "+id.campaignId,"ID personagem: "+id.characterId]:[]),resolved.reason,"Escrita bloqueada."].join("\n");
    if(!doExport)return;
    if(!id)throw Error("Exportação bloqueada: identidade não confirmada.");
    const second=await scan(tab.id,id);
    if(!PeruziniIdentity.targetMatches(second.resolved,id)||second.resolved.identity.frameId!==id.frameId)throw Error("Alvo mudou durante a leitura.");
    const candidate=second.reports.find(r=>r.frameId===id.frameId)?.report.candidates[0];
    if(!Array.isArray(candidate?.fields))throw Error("Campos indisponíveis.");
    const data=PeruziniExporter.assemble(candidate,second.resolved);
    download(data);
    output.textContent+="\nDownload solicitado. Cobertura parcial; campos ausentes não são zeros.";
  } catch(err){output.textContent="Operação indisponível: "+err.message;}
  finally{scanButton.disabled=exportButton.disabled=false;}
}
scanButton.addEventListener("click",()=>run(false));
exportButton.addEventListener("click",()=>run(true));
