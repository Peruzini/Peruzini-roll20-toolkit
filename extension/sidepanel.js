"use strict";
const $=id=>document.getElementById(id);
const controls=["scan","export","simulate","patch"].map($),fileInput=$("patch"),output=$("result"),preview=$("preview"),summary=$("summary"),empty=$("empty");
const session=PeruziniPanelSession.createSession();
const labels={fill:"Campos vazios",unchanged:"Já presentes",preserve:"Preservar",blocked:"Bloqueados",duplicate:"Duplicados",review:"Revisar"};
let busy=false;
function clearPreview(){preview.hidden=true;preview.textContent="";summary.hidden=true;summary.replaceChildren();empty.hidden=false;}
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
    output.textContent=[id?"Identidade localizada":"Identidade não confirmada","Campanha: "+(r.campaignName||"indisponível"),"Candidatas: "+(r.candidateCount??"indisponível"),...(id?["Personagem: "+id.characterName,"ID campanha: "+id.campaignId,"ID personagem: "+id.characterId]:[]),r.reason,"Escrita bloqueada."].join("\n");
    if(mode==="scan"){show(JSON.stringify(first.reports.map(({frameId,report:r})=>({frameId,candidateCount:r.candidateCount,...r.diagnostics})),null,2));return;}
    if(!id)throw Error("Identidade não confirmada.");
    if(mode==="simulate"&&(!selected||selected.size>1048576))throw Error("Selecione um JSON de até 1 MiB.");
    const data=await PeruziniPanelReader.read(ticket.tabId,first,()=>assertCurrent(ticket));
    if(mode==="export"){await assertCurrent(ticket);download(data);output.textContent+="\nExportação parcial solicitada.";return;}
    if(mode==="simulate"){const patch=JSON.parse(await selected.text());await assertCurrent(ticket);const plan=PeruziniPanelReader.plan(data,patch);showPlan(plan);output.textContent+="\nSimulação concluída. Nenhuma alteração aplicada.";}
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
