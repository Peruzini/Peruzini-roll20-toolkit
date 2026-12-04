"use strict";
const $=id=>document.getElementById(id);
const controls=["scan","export","simulate","patch","grant"].map($),fileInput=$("patch"),output=$("result"),preview=$("preview"),summary=$("summary"),empty=$("empty");
const session=PeruziniPanelSession.createSession();
const labels={fill:"Campos vazios",unchanged:"Já presentes",preserve:"Preservar",blocked:"Bloqueados",duplicate:"Duplicados",review:"Revisar"};
let busy=false,pilotBatch=[],pilotIdentity=null,pilotReady=null;
const pilotRow=$("pilotRow"),pilotProbe=$("pilotProbe"),pilotApply=$("pilotApply"),pilotResult=$("pilotResult");
function resetPilot(){pilotBatch=[];pilotIdentity=null;pilotReady=null;pilotRow.replaceChildren(new Option("Simule primeiro",""));pilotRow.disabled=pilotProbe.disabled=pilotApply.disabled=true;}
function offerPilot(data,plan,id){resetPilot();if(!plan?.operations?.some(o=>o.module==="inventory"))return;pilotBatch=PeruziniWriter.buildWeightBatch(data,plan);pilotIdentity=id;if(!pilotBatch.length)return;pilotRow.replaceChildren(new Option("Selecione um equipamento",""),...pilotBatch.map((o,i)=>new Option(o.name+" — "+o.after+" lb",String(i))));pilotRow.disabled=false;pilotResult.textContent="Selecione apenas um item e verifique o campo.";}
function selectedPilot(){return pilotRow.value!==""?pilotBatch[Number(pilotRow.value)]:null;}
function sameTarget(a,b){return a&&b&&a.characterId===b.characterId&&a.campaignId===b.campaignId&&a.characterName===b.characterName&&a.frameId===b.frameId&&a.frameName===b.frameName;}
async function runPilot(mode){if(busy)return;const op=selectedPilot(),ticket=session.current(),id=pilotIdentity;if(!op||!ticket||!id||(mode==="apply"&&pilotReady!==op))return;busy=true;controls.forEach(e=>e.disabled=true);pilotRow.disabled=pilotProbe.disabled=pilotApply.disabled=true;try{await assertCurrent(ticket);const fresh=await PeruziniPanelReader.scan(ticket.tabId);if(!sameTarget(fresh.resolved.identity,id))throw Error("Identidade mudou.");const snapshot=await PeruziniPanelReader.read(ticket.tabId,fresh,()=>assertCurrent(ticket));const selected=fileInput.files[0];if(!selected||selected.size>1048576)throw Error("Pacote indisponível.");const plan=PeruziniPanelReader.plan(snapshot,JSON.parse(await selected.text()));const batch=PeruziniWriter.buildWeightBatch(snapshot,plan);if(!batch.some(o=>JSON.stringify(o)===JSON.stringify(op)))throw Error("Campo já mudou ou não é mais elegível.");await assertCurrent(ticket);await chrome.scripting.executeScript({target:{tabId:ticket.tabId,frameIds:[id.frameId]},files:["pilot.js"]});await assertCurrent(ticket);const res=await chrome.scripting.executeScript({target:{tabId:ticket.tabId,frameIds:[id.frameId]},func:(id,op,mode)=>{try{return globalThis.PeruziniPilot.execute(document,id,op,mode)}catch(e){return {error:String(e.message||e)}}},args:[id,op,mode]});const outcome=res[0]?.result;if(!outcome||outcome.error)throw Error(outcome?.error||"Sem retorno do iframe.");await assertCurrent(ticket);pilotResult.textContent=JSON.stringify(outcome,null,2);pilotReady=mode==="probe"&&outcome.status==="ready"?op:null;if(mode==="apply"){pilotBatch=[];pilotRow.replaceChildren(new Option("Simule novamente",""));pilotIdentity=null;pilotResult.textContent+="\nReabra a ficha e exporte para confirmar a persistência.";}}catch(e){pilotReady=null;pilotResult.textContent="Piloto não confirmado: "+e.message;}finally{busy=false;controls.forEach(e=>e.disabled=false);pilotRow.disabled=!pilotBatch.length;pilotProbe.disabled=!selectedPilot();pilotApply.disabled=pilotReady!==selectedPilot()||!pilotReady;}}
pilotRow.addEventListener("change",()=>{pilotReady=null;pilotProbe.disabled=!selectedPilot();pilotApply.disabled=true;});pilotProbe.addEventListener("click",()=>runPilot("probe"));// Legacy direct write disabled; all remote editing uses the authenticated native engine.
function clearPreview(){resetPilot();preview.hidden=true;preview.textContent="";summary.hidden=true;summary.replaceChildren();empty.hidden=false;}
function invalidate(){session.invalidate();clearPreview();output.textContent="Contexto alterado. Selecione novamente a ficha no editor.";fileInput.value="";}
async function activeTab(){const tabs=await chrome.tabs.query({active:true,currentWindow:true});if(tabs.length!==1)throw Error("Guia ativa indisponível.");return tabs[0];}
async function assertCurrent(ticket){session.assert(ticket,await activeTab());}
function show(text){preview.textContent=text;preview.hidden=false;empty.hidden=true;}
function showPlan(plan){summary.replaceChildren();for(const [k,v] of Object.entries(plan.summary)){const box=document.createElement("div");box.className="stat";const n=document.createElement("strong");n.textContent=String(v);const l=document.createElement("span");l.textContent=labels[k]||k;box.append(n,l);summary.append(box);}summary.hidden=false;show(plan.operations.map(o=>(labels[o.status]||o.status)+" | "+o.path+"\nAtual: "+JSON.stringify(o.before)+"\nProposto: "+JSON.stringify(o.after)+"\n"+o.reason).join("\n\n")+(plan.weight?"\n\nPeso solicitado conhecido: "+plan.weight.knownRequestedWeightLb+" lb; pesos desconhecidos: "+plan.weight.unknownRequestedWeightItems:""));}
function download(data){const blob=new Blob([JSON.stringify(data,null,2)+"\n"],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="roll20-sheet-"+data.identity.characterName.replace(/[^a-zA-Z0-9_-]+/g,"_").slice(0,64)+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function run(mode){
  if(busy)return;busy=true;controls.forEach(e=>e.disabled=true);clearPreview();
  let ticket=null;
  try{
    const selected=fileInput.files[0];
    ticket=session.bind(await activeTab());
    output.textContent="Identificando ficha...";
    const first=await PeruziniPanelReader.scan(ticket.tabId);
    await assertCurrent(ticket);
    const r=first.resolved,id=r.identity;
    output.textContent=[id?"Identidade localizada":"Identidade não confirmada","Campanha: "+(r.campaignName||"indisponível"),"Candidatas: "+(r.candidateCount??"indisponível"),...(id?["Personagem: "+id.characterName,"ID campanha: "+id.campaignId,"ID personagem: "+id.characterId]:[]),r.reason,"Edição remota pela ferramenta geral."].join("\n");
    if(mode==="scan"){show(JSON.stringify(first.reports.map(({frameId,report:r})=>({frameId,candidateCount:r.candidateCount,...r.diagnostics})),null,2));return;}
    if(!id)throw Error("Identidade não confirmada.");
    if(mode==="simulate"&&(!selected||selected.size>1048576))throw Error("Selecione um JSON de até 1 MiB.");
    const data=await PeruziniPanelReader.read(ticket.tabId,first,()=>assertCurrent(ticket));
    if(mode==="export"){await assertCurrent(ticket);download(data);output.textContent+="\nExportação parcial solicitada.";return;}
    if(mode==="simulate"){const patch=JSON.parse(await selected.text());await assertCurrent(ticket);const plan=PeruziniPanelReader.plan(data,patch);showPlan(plan);offerPilot(data,plan,id);output.textContent+="\nSimulação concluída. Nenhuma alteração aplicada.";}
  }catch(err){if(!ticket||session.current()===ticket)output.textContent="Operação indisponível: "+err.message+"\nSe faltar acesso, clique no ícone da extensão na guia Roll20.";clearPreview();}
  finally{busy=false;controls.forEach(e=>e.disabled=false);}
}
$("scan").addEventListener("click",()=>run("scan"));
$("export").addEventListener("click",()=>run("export"));
$("simulate").addEventListener("click",()=>run("simulate"));
fileInput.addEventListener("change",clearPreview);
chrome.tabs.onActivated.addListener(info=>{const t=session.current();if(t&&info.windowId===t.windowId&&info.tabId!==t.tabId)invalidate();});
chrome.tabs.onUpdated.addListener((id,change)=>{const t=session.current();if(t&&id===t.tabId&&(change.status==="loading"||change.url!==undefined))invalidate();});
chrome.tabs.onRemoved.addListener(id=>{if(session.current()?.tabId===id)invalidate();});

$("grant").addEventListener("click",async()=>{try{const ok=await chrome.permissions.request({origins:["https://app.roll20.net/*"]});output.textContent=ok?"Acesso ao Roll20 autorizado. Execute o diagnóstico.":"Permissão não concedida."; }catch(e){output.textContent="Permissão indisponível: "+e.message;}});
