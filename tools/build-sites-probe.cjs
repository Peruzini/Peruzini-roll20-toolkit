"use strict";
const fs=require("node:fs"),path=require("node:path");
const {validateOrigin}=require("../diagnostics/sites-probe.js");
const origin=validateOrigin(process.argv[2]),dest=path.resolve(process.argv[3]||"");
if(!process.argv[3]||fs.existsSync(dest))throw Error("Specify a new, nonexistent output directory outside the repository.");
fs.mkdirSync(dest);
const manifest={manifest_version:3,name:"Peruzini Sites Auth Probe",version:"0.1.0",description:"Read-only session connectivity test for one private Site.",optional_host_permissions:[origin+"/*"],action:{default_popup:"probe.html"}};
fs.writeFileSync(path.join(dest,"manifest.json"),JSON.stringify(manifest,null,2));
fs.copyFileSync(path.join(__dirname,"../diagnostics/sites-probe.js"),path.join(dest,"sites-probe.js"));
fs.writeFileSync(path.join(dest,"config.js"),"globalThis.PROBE_ORIGIN="+JSON.stringify(origin)+";");
fs.writeFileSync(path.join(dest,"probe.html"),'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Peruzini — diagnóstico</title><body style="width:320px;font:14px system-ui;padding:12px"><h2>Diagnóstico Sites</h2><p>Somente GET /api/status, com e sem sessão do navegador.</p><button id="run">Autorizar Site e testar</button><pre id="result" style="white-space:pre-wrap"></pre><script src="config.js"></script><script src="sites-probe.js"></script><script src="popup.js"></script></body></html>');
fs.writeFileSync(path.join(dest,"popup.js"),`"use strict";
document.getElementById("run").addEventListener("click",async()=>{
 const button=document.getElementById("run"),out=document.getElementById("result");
 button.disabled=true;
 try{
  const granted=await chrome.permissions.request({origins:[PROBE_ORIGIN+"/*"]});
  if(!granted){out.textContent="Permissão não concedida.";return;}
  out.textContent="Testando conexão...";
  out.textContent=JSON.stringify(await PeruziniSitesProbe.probe(PROBE_ORIGIN),null,2);
 }catch{out.textContent="Diagnóstico indisponível.";}
 finally{button.disabled=false;}
});
`);
console.log("Diagnostic extension generated.");
