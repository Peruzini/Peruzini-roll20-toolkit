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
    const reports = frames.filter(f=>f.result).map(f=>({frameId:f.frameId,report:f.result}));
    const resolved = PeruziniIdentity.resolve(reports);
    const id = resolved.identity;
    output.textContent = [
      resolved.status==="identified-candidate"?"Identidade candidata localizada":"Identidade não confirmada",
      "Campanha: "+(resolved.campaignName||"não detectada"),
      "Candidatas: "+(resolved.candidateCount??"indisponível"),
      ...(id?["ID campanha: "+id.campaignId,"Personagem: "+id.characterName,"ID personagem: "+id.characterId,"Frame: "+id.frameId,"Ficha: Classic candidata"]:[]),
      resolved.reason,"Escrita bloqueada nesta versão."
    ].join("\n");
  } catch (err) { output.textContent = "Diagnóstico indisponível: "+err.message; }
  finally {button.disabled=false;}
});
