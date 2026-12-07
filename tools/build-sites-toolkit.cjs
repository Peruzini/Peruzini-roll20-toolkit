"use strict";
const fs=require("node:fs"),path=require("node:path");
const {validateOrigin}=require("../diagnostics/sites-probe.js");
function build(origin,destination,source=path.resolve(__dirname,"../extension")){
 origin=validateOrigin(origin);
 const dest=path.resolve(destination);
 if(fs.existsSync(dest))throw Error("Destination must not exist");
 const relative=path.relative(source,dest);
 if(!relative||!relative.startsWith(".."+path.sep)&&relative!==".."&&!path.isAbsolute(relative))throw Error("Destination cannot be inside source");
 fs.cpSync(source,dest,{recursive:true,errorOnExist:true,force:false});
 const manifestPath=path.join(dest,"manifest.json"),m=JSON.parse(fs.readFileSync(manifestPath,"utf8"));
 m.version="0.13.42";m.minimum_chrome_version="120";
 m.description="Roll20 Toolkit with optional authenticated private Sites pairing.";
 m.permissions=[...new Set([...m.permissions,"storage","alarms","debugger"])];
 m.optional_host_permissions=[...new Set([...m.optional_host_permissions,origin+"/*"])];
 fs.writeFileSync(manifestPath,JSON.stringify(m,null,2)+"\n");
 fs.writeFileSync(path.join(dest,"bridge-config.js"),"globalThis.PeruziniBridgeOrigin="+JSON.stringify(origin)+";\n");
 fs.appendFileSync(path.join(dest,"service-worker.js"),'\nimportScripts("bridge-runtime.js");\n');
 const panel=path.join(dest,"sidepanel.html");
 let html=fs.readFileSync(panel,"utf8");
 if(!html.includes("</main>")||!html.includes("</body>"))throw Error("Panel layout changed");
 const section='<section class="panel"><h2>5. Conexão com ChatGPT</h2><p>Gere um código no Site privado e cole somente neste painel. A leitura remota exige autorização explícita e uma ficha aberta; a edição de campos existentes usa entrada nativa do Chrome.</p><button type="button" id="bridgeSite" class="secondary">Abrir Site privado</button><label for="bridgeCode">Código de uso único</label><input id="bridgeCode" type="password" maxlength="64" autocomplete="off" spellcheck="false"><button type="button" id="bridgePair">Parear extensão</button><button type="button" id="bridgeRefresh" class="secondary">Testar conexão</button><button type="button" id="bridgeDisconnect" class="secondary">Desconectar localmente</button><button type="button" id="bridgeReadEnable" class="secondary">Habilitar leitura remota</button><button type="button" id="bridgeReadDisable" class="secondary">Desabilitar leitura remota</button><button type="button" id="bridgeWriteArm" class="secondary">Habilitar edição geral desta ficha</button><button type="button" id="bridgeWriteCancel" class="secondary">Desabilitar edição geral</button><button type="button" id="bridgeNpcFolderToggle" class="secondary">Autorizar Peruzini NPC e subpastas</button><p class="hint">Acesso persistente e revogável à pasta desta campanha, inclusive subpastas. Somente NPCs verificados; PCs continuam no modo manual. Mantenha o Journal visível; subpastas serão expandidas quando necessário.</p><button type="button" id="bridgeJournalPreview" class="secondary">Inventariar Peruzini NPC (somente leitura)</button><div id="bridgeJournalList"></div><p class="hint">Selecione até 12 NPCs. Autoriza abertura, leitura e edição dos selecionados por 30 minutos; conferir os campos solicitados e fechar. Deixe o Journal visível e feche fichas abertas.</p><button type="button" id="bridgeJournalApprove" disabled>Autorizar lote selecionado</button><button type="button" id="bridgeJournalAdopt" class="secondary" disabled>Autorizar conferência da ficha aberta (fechar/reabrir)</button><p class="hint">Selecione exatamente o NPC já aberto. Autoriza somente uma conferência sem alterar campos, por até 5 minutos. A ficha será fechada após verificação.</p><button type="button" id="bridgeJournalCancel" class="secondary">Cancelar lote</button><button type="button" id="bridgeJournalStatus" class="secondary">Estado do lote</button><button type="button" id="bridgeJournalRecover" class="secondary">Liberar bloqueio após conferência manual</button><label for="bridgeNpcPartialSpec">Recuperação legada de NPC parcial (JSON com ID, pasta e nomes)</label><textarea id="bridgeNpcPartialSpec" maxlength="1200" rows="4" spellcheck="false"></textarea><button type="button" id="bridgeNpcPartialApprove" class="secondary">Autorizar recuperação deste NPC existente</button><button type="button" id="bridgeNpcPartialDiscard" class="secondary">Descartar intenção sem personagem criado</button><button type="button" id="bridgeNpcMenuDiagnostic" class="secondary">Diagnosticar menu de criação NPC (somente leitura)</button><pre id="bridgeJournalOutput" role="status" aria-live="polite"></pre><pre id="bridgeStatus" role="status" aria-live="polite"></pre><p class="hint">Para invalidar a credencial no servidor, use Revogar pareamento no Site privado.</p></section>';
 html=html.replace("</main>",section+"</main>").replace("</body>",'<script src="bridge-config.js"></script><script src="bridge-panel.js"></script></body>');
 fs.writeFileSync(panel,html);
 return dest;
}
if(require.main===module){if(!process.argv[2]||!process.argv[3])throw Error("Usage: node tools/build-sites-toolkit.cjs <exact Sites origin> <new output directory>");console.log(build(process.argv[2],process.argv[3]));}
module.exports={build};
