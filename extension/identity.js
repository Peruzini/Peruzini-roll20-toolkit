(function(root) {
"use strict";
function resolve(reports) {
  const unknown = (reason, extra={})=>({status:"unknown",reason,writeAllowed:false,...extra});
  const top=reports.filter(r=>r.frameId===0);
  if(top.length!==1) return unknown("Contexto principal indisponível.");
  const campaign=top[0].report;
  const candidates=reports.flatMap(r=>(r.report.candidates||[]).map(c=>({...c,frameId:r.frameId,frameName:r.report.frameName||""})));
  const unique = a=>Array.from(new Set((a||[]).filter(v=>typeof v==="string"&&v.trim()===v&&v.length>0)));
  const campaignIds=unique(campaign.campaignIds);
  const extra={campaignName:campaign.campaignName||null,candidateCount:candidates.length};
  if(candidates.length!==1) return unknown("Abra exatamente uma ficha candidata.",extra);
  const c=candidates[0], direct=unique(c.characterIds), names=unique(c.characterNames);
  const bindings=(campaign.frameBindings||[]).filter(b=>b.name&&b.name===c.frameName);
  const sameNameReports=reports.filter(r=>r.report.frameName===c.frameName);
  const linked=c.frameId!==0 && c.frameName && bindings.length===1 && sameNameReports.length===1 ? unique(bindings[0].characterIds):[];
  const ids=unique([...direct,...linked]);
  if(c.frameId!==0 && direct.length===0 && linked.length!==1) return unknown("Vínculo inequívoco do iframe ausente.",extra);
  if(campaignIds.length!==1||ids.length!==1||names.length!==1) return unknown("Identificadores explícitos ausentes ou conflitantes.",extra);
  if(c.sheetMode!==undefined&&!["pc","npc","legacy"].includes(c.sheetMode))return unknown("Modo de ficha ambíguo.",extra);
  const version=String(c.version||"").toLowerCase();
  if(version && !["2014","classic","5e-classic"].includes(version)) return unknown("Versão de ficha incompatível.",extra);
  if(reports.some(r=>r.report.dualMarker||r.report.modernMarker)||(!campaign.classicCampaignMarker&&!version)) return unknown("Versão Classic não corroborada ou ambígua.",extra);
  return {status:"identified-candidate",reason:"Identificadores explícitos únicos; adaptador ainda não homologado.",writeAllowed:false,...extra,identity:{campaignId:campaignIds[0],characterId:ids[0],characterName:names[0],frameId:c.frameId,frameName:c.frameName,sheet:"classic-candidate",...(c.sheetMode?{sheetMode:c.sheetMode}:{})}};
}
function targetMatches(actual, expected) {
  return !!(actual?.status==="identified-candidate"&&actual.identity&&expected?.campaignId&&expected?.characterId&&actual.identity.campaignId===expected.campaignId&&actual.identity.characterId===expected.characterId);
}
const api={resolve,targetMatches};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniIdentity=api;
})(globalThis);
