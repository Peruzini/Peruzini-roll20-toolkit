(function(root){
"use strict";
async function scan(tabId) {
  const target={tabId,allFrames:true};
  await chrome.scripting.executeScript({target,files:["detector.js"]});
  const frames=await chrome.scripting.executeScript({target,func:()=>globalThis.PeruziniDetector.inspectDocument(document)});
  const reports=frames.filter(f=>f.result).map(f=>({frameId:f.frameId,report:f.result}));
  // Read only the campaign model's public identifier, not attributes, tokens or credentials.
  const top=reports.find(r=>r.frameId===0)?.report;
  if(top){
    try{
      const main=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},world:"MAIN",func:()=>{
        const id=globalThis.campaign_id;
        return typeof id==="string"&&/^[1-9][0-9]{0,19}$/.test(id)?id:Number.isSafeInteger(id)&&id>0?String(id):null;
      }});
      const modelId=main[0]?.result;
      if(modelId)top.campaignIds=[...new Set([...top.campaignIds,modelId])];
      top.diagnostics.campaignModelIdPresent=!!modelId;
    }catch{top.diagnostics.campaignModelIdPresent=false;}
    top.diagnostics.campaignIdCount=top.campaignIds.length;
  }
  const documents=Object.fromEntries(frames.filter(f=>typeof f.documentId==="string").map(f=>[f.frameId,f.documentId]));
  return {reports,resolved:PeruziniIdentity.resolve(reports),documents};
}

async function read(tabId,first,assertCurrent,selection=null){
  const id=first?.resolved?.identity;
  if(!id)throw Error("Identidade não confirmada.");
  await assertCurrent();
  const second=await scan(tabId);
  const match=actual=>PeruziniIdentity.targetMatches(actual,id)&&actual.identity.frameId===id.frameId&&actual.identity.frameName===id.frameName&&actual.identity.characterName===id.characterName&&actual.identity.sheetMode===id.sheetMode;
  if(!match(second.resolved))throw Error("Alvo mudou durante a leitura.");
  await assertCurrent();
  const verified=second.resolved.identity;
  const snapshots=await chrome.scripting.executeScript({target:{tabId,frameIds:[id.frameId]},func:(target,scope)=>globalThis.PeruziniDetector.inspectDocument(document,target,scope),args:[verified,selection?PeruziniExporter.detectorScope(selection):null]});
  const candidate=snapshots[0]?.result?.candidates?.[0];
  const third=await scan(tabId);
  if(!match(third.resolved))throw Error("Alvo mudou após leitura.");
  await assertCurrent();
  if(candidate&&!candidate.characterIds.length&&verified.frameName)candidate.characterIds=[verified.characterId];
  if(!Array.isArray(candidate?.fields))throw Error("Campos indisponíveis.");
  return PeruziniExporter.assemble(candidate,second.resolved,selection);
}
function plan(data,patch){
  switch(patch?.schemaVersion){
    case "yi02-0.7.0":return PeruziniNarrative.planBundle(data,patch,{inventory:PeruziniInventory.planInventory,spells:PeruziniSpells.planSpells,narrative:PeruziniNarrative.planNarrative});
    case "0.7.0":return PeruziniNarrative.planNarrative(data,patch);
    case "0.6.0":return PeruziniSpells.planSpells(data,patch);
    case "0.5.0":return PeruziniInventory.planInventory(data,patch);
    case "0.4.0":return PeruziniImporter.plan(data,patch);
    default:throw Error("Versão de pacote não suportada.");
  }
}
root.PeruziniPanelReader={scan,read,plan};
})(globalThis);
