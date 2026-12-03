"use strict";
const button = document.getElementById("scan"), output = document.getElementById("result");
button.addEventListener("click", async () => {
  button.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    if (!tab?.id || !tab.url) throw new Error("Nenhuma guia acessível.");
    const url = new URL(tab.url);
    if (url.origin !== "https://app.roll20.net" || !/^\/editor(?:\/|$)/.test(url.pathname))
      throw new Error("Abra o editor em https://app.roll20.net/editor/.");
    const target = {tabId:tab.id, allFrames:true};
    await chrome.scripting.executeScript({target,files:["detector.js"]});
    const frames = await chrome.scripting.executeScript({target,func:() => globalThis.PeruziniDetector.inspectDocument(document)});
    const reports = frames.map(f => f.result).filter(Boolean);
    const count = reports.reduce((sum,r)=>sum+r.candidateCount,0);
    const classic = reports.some(r=>r.classicCampaignMarker);
    const conflict = reports.some(r=>r.dualMarker||r.modernMarker);
    const status = count===1&&!conflict ? "Candidata a D&D 5e Classic (não homologada)" : "Ficha desconhecida ou ambígua";
    output.textContent = [status,"Candidatas: "+count,"Marcador Classic na campanha: "+(classic?"sim":"não detectado"),"Marcadores alternativos: "+(conflict?"sim":"não detectados"),"Nenhuma alteração realizada."].join("\n");
  } catch (err) { output.textContent = "Diagnóstico indisponível: "+err.message; }
  finally {button.disabled=false;}
});
