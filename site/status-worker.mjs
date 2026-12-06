import { createCommandChannel, validTreeQuery, validCreateSpec } from './command-channel.mjs';
import { scalarSections, repeatingGroups, validSelection } from './read-selection.mjs';
import { anchors, validBatch } from './batch-contract.mjs';
import { validBuildSpec, fields as npcBuildFields, rowGroups as npcBuildGroups } from './npc-build-contract.mjs';
import { validGroupSpec } from './npc-group-contract.mjs';
import { createCommandRoutes } from './command-routes.mjs';
import { createPairing } from './pairing-core.mjs';
import { createPairingRoutes } from './pairing-routes.mjs';
import { createD1Store, createD1RateLimiter } from './pairing-d1.mjs';
import { pairingPanelScript } from './pairing-panel.mjs';

const protocolVersion = '2026-07-28';
const tool = {
  name: 'status_conexao',
  description: 'Consulta o estado do servidor e da extensão Chrome. Somente leitura.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
};

const campaignIdSchema = { type: 'string', pattern: '^[-A-Za-z0-9_]{1,128}$' };
const commandTools = [
  {
    name: 'solicitar_leitura_ficha',
    description: 'Solicita leitura parcial de uma única ficha Classic aberta no Roll20. Use os IDs exatos da campanha e do personagem. Retorna requestId. Requer extensão pareada e leitura remota habilitada.',
    inputSchema: {
      type: 'object',
      properties: { campaignId: campaignIdSchema, characterId: campaignIdSchema, selection:{type:'object',description:'Filtro opcional de uma seção; spell-1, spell-2 etc. representam níveis. Ausência de linhas não prova ficha vazia.',properties:{section:{type:'string',enum:[...scalarSections,...Object.keys(repeatingGroups)]},rowId:{type:'string',pattern:'^[-A-Za-z0-9_]{1,128}$'},fields:{type:'array',minItems:1,maxItems:40,uniqueItems:true,items:{type:'string',pattern:'^[a-zA-Z][a-zA-Z0-9_]{0,127}$'}}},required:['section'],additionalProperties:false} },
      required: ['campaignId', 'characterId'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'obter_leitura_ficha',
    description: 'Consulta o estado por requestId. Resultado recuperável por 30 minutos; expired_unclaimed significa não recebido, expired_claimed significa execução não confirmada. Opcionalmente aguarda até 8 segundos.',
    inputSchema: {
      type: 'object',
      properties: { requestId: { type: 'string', format: 'uuid' }, waitMs:{type:'integer',minimum:0,maximum:8000} },
      required: ['requestId'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
];
const journalTool={name:"consultar_inventario_autorizado",description:"Consulta somente nomes e IDs dos NPCs do lote local ativo em Porto Alvor. Sem argumentos, enfileira leitura; com requestId, recupera o resultado (waitMs opcional até 8000). Não abre fichas nem amplia autorização. Dados refletem o lote no instante da coleta.",inputSchema:{type:"object",properties:{requestId:{type:"string",format:"uuid"},waitMs:{type:"integer",minimum:0,maximum:8000}},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:false}};
const treeTool={name:"consultar_arvore_npc",description:"Consulta pastas e fichas candidatas na árvore Peruzini NPC autorizada localmente. Expande somente subpastas dessa raiz; não abre fichas. Sem requestId enfileira página (offset padrão 0, limit padrão 100); use snapshot da página anterior para consistência. Com requestId coleta resultado. Modo NPC é confirmado antes de qualquer edição.",inputSchema:{type:"object",properties:{offset:{type:"integer",minimum:0,maximum:2000},limit:{type:"integer",minimum:1,maximum:100},snapshot:{type:"string",pattern:"^[a-f0-9]{64}$"},requestId:{type:"string",format:"uuid"},waitMs:{type:"integer",minimum:0,maximum:8000}},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:false}};
const createJournalTool={name:"criar_item_journal_npc",description:"Cria uma subpasta ou novo NPC na pasta autorizada por ID. Use consultar_arvore_npc para localizar o pai. operationId UUID obrigatório; reutilize somente para consultar a mesma operação, nunca repetir resultado incerto. Requer interface nativa reconhecida e autorização persistente. Colete com obter_resultado_escrita. Não altera PCs existentes.",inputSchema:{type:"object",properties:{kind:{type:"string",enum:["folder","npc"]},parentFolderId:campaignIdSchema,name:{type:"string",minLength:1,maxLength:160},operationId:{type:"string",format:"uuid"}},required:["kind","parentFolderId","name","operationId"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true}};
const buildNpcTool={name:"construir_ficha_npc",description:"Preenche campos e registros de um NPC existente, dentro de Peruzini NPC autorizado, em uma única abertura e sessão. Campos omitidos preservados; linhas com nome/alias correspondente são conciliadas, linhas não mencionadas preservadas. Use ID real do NPC, operationId UUID, fields e rows. Colete com obter_resultado_escrita; falha incerta exige leitura, não repetição. Não cria personagem nem modifica PC.",inputSchema:{type:"object",properties:{campaignId:campaignIdSchema,characterId:campaignIdSchema,operationId:{type:"string",format:"uuid"},fields:{type:"object",properties:Object.fromEntries(npcBuildFields.map(k=>[k,{type:"string",maxLength:8192}])),additionalProperties:false},rows:{type:"array",maxItems:12,items:{type:"object",properties:{section:{type:"string",enum:Object.keys(npcBuildGroups)},fields:{type:"object",additionalProperties:{type:["string","boolean"]}},aliases:{type:"array",maxItems:8,items:{type:"string",maxLength:512}}},required:["section","fields"],additionalProperties:false}}},required:["campaignId","characterId","operationId","fields","rows"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true}};
const npcGroupTool={name:"gerenciar_grupo_npc",description:"Cria ou atualiza até quatro NPCs em sequência dentro da árvore autorizada, reutilizando modelos definidos no prompt ou copiando dados suportados de NPC existente. Cada modelo: modelId e spec {fields,rows} ou sourceCharacterId; cada membro: kind create com parentFolderId/name ou update com characterId, modelId e fields opcionais de override. Não copia tokens, arte ou permissões. UUID obrigatório, resultado com obter_resultado_escrita; não repita resultado incerto.",inputSchema:{type:"object",properties:{operationId:{type:"string",format:"uuid"},models:{type:"array",minItems:1,maxItems:4,items:{type:"object",properties:{modelId:campaignIdSchema,sourceCharacterId:campaignIdSchema,spec:{type:"object",properties:{fields:buildNpcTool.inputSchema.properties.fields,rows:buildNpcTool.inputSchema.properties.rows},required:["fields","rows"],additionalProperties:false}},required:["modelId"],additionalProperties:false}},members:{type:"array",minItems:1,maxItems:4,items:{type:"object",properties:{kind:{type:"string",enum:["create","update"]},modelId:campaignIdSchema,parentFolderId:campaignIdSchema,name:{type:"string",minLength:1,maxLength:160},characterId:campaignIdSchema,fields:buildNpcTool.inputSchema.properties.fields},required:["kind","modelId"],additionalProperties:false}}},required:["operationId","models","members"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true}};
const writeTools = [
  {
    name: 'editar_campos_ficha',
    description: 'Edita campos existentes de uma ficha aberta por identificação exata. Aceita lotes de campos simples ou repetidos: atributos, inventário, magias, ataques, características e narrativa. Exige sessão local de escrita habilitada e valor anterior conhecido. Não repete alterações incertas; não aceita scripts.',
    inputSchema: {
      type:'object',
      properties:{
        campaignId:campaignIdSchema,characterId:campaignIdSchema,
        edits:{type:'array',minItems:1,maxItems:20,items:{type:'object',properties:{
          section:{type:['string','null'],description:'Seção repeating sem prefixo; null para campo simples'},
          rowId:{type:['string','null'],description:'ID da linha repetida; null para campo simples'},
          field:{type:'string',description:'Nome do atributo sem prefixo attr_'},
          before:{type:['string','boolean']},after:{type:['string','boolean']}
        },required:['section','rowId','field','before','after'],additionalProperties:false}}
      },required:['campaignId','characterId','edits'],additionalProperties:false
    },annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false},
  },
  {
    name:'gerenciar_linhas_ficha',
    description:'Cria ou remove uma linha repetida em uma seção real da ficha aberta (magias, ataques, inventário, características, proficiências, recursos). Para criar, retorne o novo rowId e use editar_campos_ficha. Remoção exige rowId, campo de identificação e valor atual. Não repita em caso de resultado incerto.',
    inputSchema:{type:'object',properties:{
      campaignId:campaignIdSchema,characterId:campaignIdSchema,
      rowAction:{type:'object',properties:{action:{type:'string',enum:['create','remove']},section:{type:'string'},rowId:{type:['string','null']},anchorField:{type:['string','null']},anchorValue:{type:['string','null']}},required:['action','section','rowId','anchorField','anchorValue'],additionalProperties:false}
    },required:['campaignId','characterId','rowAction'],additionalProperties:false},
    annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false},
  },
  {
    name:'obter_resultado_escrita',
    description:'Consulta o resultado da edição por requestId, recuperável por 30 minutos. Opcionalmente aguarda até 8 segundos. expired_claimed exige leitura antes de repetir. Entrada nativa observada não equivale a persistência confirmada.',
    inputSchema:{type:'object',properties:{requestId:{type:'string',format:'uuid'},waitMs:{type:'integer',minimum:0,maximum:8000}},required:['requestId'],additionalProperties:false},
    annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true},
  },
];
const batchTool={
 name:'criar_registros_em_lote',
 description:'Cria até 3 registros ou recupera linhas explícitas, com edição habilitada. Informe nome obrigatório, aliases PT/EN opcionais e recovery com rowId e valores before de todos os campos. Para reenvio do mesmo lote use o mesmo operationId UUID (proteção durante retenção). Nomes existentes são preservados salvo recuperação explícita. Interrompe em falha; releia antes de recuperar. Colete com obter_resultado_escrita.',
 inputSchema:{type:'object',properties:{campaignId:campaignIdSchema,characterId:campaignIdSchema,operationId:{type:'string',format:'uuid'},rows:{type:'array',minItems:1,maxItems:3,items:{type:'object',properties:{section:{type:'string',enum:Object.keys(anchors)},fields:{type:'object',minProperties:1,maxProperties:20,additionalProperties:{type:['string','boolean']}},aliases:{type:'array',maxItems:8,items:{type:'string',maxLength:512}},recovery:{type:'object',properties:{rowId:{type:'string',pattern:'^[-A-Za-z0-9_]{1,128}$'},before:{type:'object',minProperties:1,maxProperties:20,additionalProperties:{type:['string','boolean']}}},required:['rowId','before'],additionalProperties:false}},required:['section','fields'],additionalProperties:false}}},required:['campaignId','characterId','rows'],additionalProperties:false},
 annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false},
};
const acknowledgeTool = {
  name:'confirmar_consumo_resultado',
  description:'Libera somente um resultado concluído já recebido. Use requestId e receipt retornados pela coleta, depois de registrar as informações necessárias. Irreversível para o payload; mantém comprovante compacto e deduplicação. Não confirma persistência da ficha.',
  inputSchema:{type:'object',properties:{requestId:{type:'string',format:'uuid'},receipt:{type:'string',pattern:'^[0-9a-f]{64}$'}},required:['requestId','receipt'],additionalProperties:false},
  annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true},
};
const deviceOwner = 'owner';

function ownerForRequest(request, env) {
  const email = request.headers.get('oai-authenticated-user-email');
  const userId = request.headers.get('oai-authenticated-user-id');
  return userId && email && email.toLowerCase() === env.ROLL20_OWNER_EMAIL?.trim().toLowerCase()
    ? deviceOwner : null;
}

async function connectionStatus(request, env) {
  const owner = ownerForRequest(request, env);
  if (!owner) return null;
  const pairing = createPairing({ store: createD1Store(env.DB) });
  const status = await pairing.status(owner);
  const fila=await createCommandChannel({store:createD1Store(env.DB)}).status(owner);
  return { ...status, transporte_extensao: status.extensao_chrome === 'conectada' ? 'direto_autenticado' : 'aguardando_heartbeat', fila };
}

const noCache = { 'Cache-Control': 'no-store' };
const json = (body, status = 200) => Response.json(body, { status, headers: noCache });

async function handleMcp(request, env) {
  let message;
  try {
    message = await request.json();
  } catch {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }, 400);
  }

  const id = message?.id ?? null;
  const result = (value) => json({ jsonrpc: '2.0', id, result: value });
  const error = (code, text) => json({ jsonrpc: '2.0', id, error: { code, message: text } });
  if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return error(-32600, 'Requisição JSON-RPC inválida');
  }

  switch (message.method) {
    case 'server/discover':
      return result({ supportedVersions: [protocolVersion], capabilities: { tools: {} } });
    case 'tools/list':
      return result({ tools: [tool, ...commandTools, ...writeTools, acknowledgeTool, batchTool,journalTool,treeTool,createJournalTool,buildNpcTool,npcGroupTool] });
    case 'tools/call': {
      const name = message.params?.name;
      if ([...commandTools,...writeTools,acknowledgeTool,batchTool,journalTool,treeTool,createJournalTool,buildNpcTool,npcGroupTool].some(t=>t.name===name)) {
        if(name===npcGroupTool.name){
          const a=message.params.arguments;
          if(!a||typeof a!=="object"||Array.isArray(a)||Object.keys(a).length!==3||typeof a.operationId!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(a.operationId)||!validGroupSpec({models:a.models,members:a.members}))return error(-32602,"Argumentos inválidos");
          const owner=ownerForRequest(request,env);if(!owner)return result({isError:true,content:[{type:"text",text:"Acesso reservado ao proprietário autenticado."}]});
          try{const channel=createCommandChannel({store:createD1Store(env.DB)}),response=await channel.enqueue(owner,{campaignId:"21274538",characterId:"npc-group"},null,null,null,null,a.operationId,false,null,null,null,{models:a.models,members:a.members});return result({content:[{type:"text",text:JSON.stringify(response)}],structuredContent:response});}
          catch(e){const reason=["device_offline","command_busy","queue_capacity","invalid_target","invalid_operation_id","operation_conflict"].includes(e.code)?e.code:"service_unavailable";return result({isError:true,content:[{type:"text",text:reason}],structuredContent:{status:"error",reason}});}
        }
        if(name===buildNpcTool.name){
          const a=message.params.arguments;
          if(!a||typeof a!=="object"||Array.isArray(a)||Object.keys(a).length!==5||a.campaignId!=="21274538"||typeof a.characterId!=="string"||typeof a.operationId!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(a.operationId)||!validBuildSpec({fields:a.fields,rows:a.rows}))return error(-32602,"Argumentos inválidos");
          const owner=ownerForRequest(request,env);if(!owner)return result({isError:true,content:[{type:"text",text:"Acesso reservado ao proprietário autenticado."}]});
          try{const channel=createCommandChannel({store:createD1Store(env.DB)}),response=await channel.enqueue(owner,{campaignId:a.campaignId,characterId:a.characterId},null,null,null,null,a.operationId,false,null,null,{fields:a.fields,rows:a.rows});return result({content:[{type:"text",text:JSON.stringify(response)}],structuredContent:response});}
          catch(e){const reason=["device_offline","command_busy","queue_capacity","invalid_target","invalid_operation_id","operation_conflict"].includes(e.code)?e.code:"service_unavailable";return result({isError:true,content:[{type:"text",text:reason}],structuredContent:{status:"error",reason}});}
        }
        if(name===createJournalTool.name){
          const a=message.params.arguments;
          if(!a||typeof a!=="object"||Array.isArray(a)||Object.keys(a).length!==4||!validCreateSpec({kind:a.kind,parentFolderId:a.parentFolderId,name:a.name})||typeof a.operationId!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(a.operationId))return error(-32602,"Argumentos inválidos");
          const owner=ownerForRequest(request,env);if(!owner)return result({isError:true,content:[{type:"text",text:"Acesso reservado ao proprietário autenticado."}]});
          try{const channel=createCommandChannel({store:createD1Store(env.DB)}),response=await channel.enqueue(owner,{campaignId:"21274538",characterId:"npc-journal-create"},null,null,null,null,a.operationId,false,null,{kind:a.kind,parentFolderId:a.parentFolderId,name:a.name});return result({content:[{type:"text",text:JSON.stringify(response)}],structuredContent:response});}
          catch(e){const reason=["device_offline","command_busy","queue_capacity","invalid_target","invalid_operation_id","operation_conflict"].includes(e.code)?e.code:"service_unavailable";return result({isError:true,content:[{type:"text",text:reason}],structuredContent:{status:"error",reason}});}
        }
        if(name===treeTool.name){
          const a=message.params.arguments??{};
          const collecting=Object.hasOwn(a,"requestId"),q={offset:a.offset??0,limit:a.limit??100,snapshot:a.snapshot??null};
          if(!a||typeof a!=="object"||Array.isArray(a)||Object.keys(a).some(k=>!(collecting?["requestId","waitMs"]:["offset","limit","snapshot"]).includes(k))||(collecting?(typeof a.requestId!=="string"||!Number.isSafeInteger(a.waitMs??0)||(a.waitMs??0)<0||(a.waitMs??0)>8000):!validTreeQuery(q)))return error(-32602,"Argumentos inválidos");
          const owner=ownerForRequest(request,env);if(!owner)return result({isError:true,content:[{type:"text",text:"Acesso reservado ao proprietário autenticado."}]});
          try{
           const channel=createCommandChannel({store:createD1Store(env.DB)});let response;
           if(!collecting)response=await channel.enqueue(owner,{campaignId:"21274538",characterId:"npc-folder-tree"},null,null,null,null,null,false,q);
           else{const deadline=Date.now()+(a.waitMs??0);response=await channel.collect(owner,a.requestId,"read_npc_folder_tree");while(["queued","claimed"].includes(response.status)&&Date.now()<deadline&&!request.signal.aborted){await new Promise(r=>setTimeout(r,Math.min(500,Math.max(0,deadline-Date.now()))));response=await channel.collect(owner,a.requestId,"read_npc_folder_tree");}}
           return result({content:[{type:"text",text:JSON.stringify(response)}],structuredContent:response});
          }catch(e){const reason=["device_offline","command_busy","queue_capacity","invalid_target","invalid_request_id"].includes(e.code)?e.code:"service_unavailable";return result({isError:true,content:[{type:"text",text:reason}],structuredContent:{status:"error",reason}});}
        }
        const args=message.params.arguments, keys=name==='consultar_inventario_autorizado'&&!Object.hasOwn(args??{},'requestId')?[]:name==='criar_registros_em_lote'?(Object.hasOwn(args??{},'operationId')?['campaignId','characterId','rows','operationId']:['campaignId','characterId','rows']):name==='confirmar_consumo_resultado'?['requestId','receipt']:name==='solicitar_leitura_ficha'?(Object.hasOwn(args??{},'selection')?['campaignId','characterId','selection']:['campaignId','characterId']):name==='editar_campos_ficha'?['campaignId','characterId','edits']:name==='gerenciar_linhas_ficha'?['campaignId','characterId','rowAction']:Object.hasOwn(args??{},'waitMs')?['requestId','waitMs']:['requestId'];
        if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length!==keys.length||keys.some(k=>k==='waitMs'?(!Number.isSafeInteger(args[k])||args[k]<0||args[k]>8000):k==='rows'?!validBatch(args[k]):k==='selection'?!validSelection(args[k]):k==='edits'?!Array.isArray(args[k]):k==='rowAction'?(!args[k]||typeof args[k]!=='object'||Array.isArray(args[k])):typeof args[k]!=='string'))return error(-32602,'Argumentos inválidos');
        const owner=ownerForRequest(request,env);
        if(!owner)return result({isError:true,content:[{type:'text',text:'Acesso reservado ao proprietário autenticado.'}]});
        try{
          const channel=createCommandChannel({store:createD1Store(env.DB)});
          let response;
          if(name==='consultar_inventario_autorizado'&&!Object.hasOwn(args,'requestId'))response=await channel.enqueue(owner,{campaignId:'21274538',characterId:'journal-authorized'},null,null,null,null,null,true);
          else if(name==='criar_registros_em_lote')response=await channel.enqueue(owner,{campaignId:args.campaignId,characterId:args.characterId},null,null,null,args.rows,args.operationId??null);
          else if(name==='confirmar_consumo_resultado')response=await channel.acknowledge(owner,args.requestId,args.receipt);
           else if(name==='solicitar_leitura_ficha')response=await channel.enqueue(owner,{campaignId:args.campaignId,characterId:args.characterId},null,null,args.selection??null);
          else if(name==='editar_campos_ficha')response=await channel.enqueue(owner,{campaignId:args.campaignId,characterId:args.characterId},args.edits);
          else if(name==='gerenciar_linhas_ficha')response=await channel.enqueue(owner,{campaignId:args.campaignId,characterId:args.characterId},null,args.rowAction);
          else {
            const expected=name==='consultar_inventario_autorizado'?'read_authorized_journal':name==='obter_resultado_escrita'?'write':'read_open_sheet',deadline=Date.now()+(args.waitMs??0);
            response=await channel.collect(owner,args.requestId,expected);
            while(['queued','claimed'].includes(response.status)&&Date.now()<deadline&&!request.signal.aborted){
              await new Promise(resolve=>setTimeout(resolve,Math.min(500,Math.max(0,deadline-Date.now()))));
              response=await channel.collect(owner,args.requestId,expected);
            }
          }
          return result({content:[{type:'text',text:JSON.stringify(response)}],structuredContent:response});
        }catch(e){
          const reason=['device_offline','command_busy','queue_capacity','invalid_target','invalid_request_id','invalid_edits','invalid_receipt','result_changed','invalid_selection','invalid_batch','invalid_operation_id','operation_conflict'].includes(e.code)?e.code:'service_unavailable';
          return result({isError:true,content:[{type:'text',text:reason}],structuredContent:{status:'error',reason}});
        }
      }
      if (name !== tool.name) return error(-32602, 'Ferramenta desconhecida');
      const args = message.params.arguments;
      if (args !== undefined && (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length)) {
        return error(-32602, 'status_conexao não recebe argumentos');
      }
      try {
        const status = await connectionStatus(request, env);
        if (!status) {
          return result({ isError: true, content: [{ type: 'text', text: 'Acesso reservado ao proprietário autenticado.' }] });
        }
        return result({ content: [{ type: 'text', text: JSON.stringify(status) }], structuredContent: status });
      } catch {
        return result({ isError: true, content: [{ type: 'text', text: 'O armazenamento de pareamento está indisponível.' }] });
      }
    }
    default:
      return error(-32601, 'Método não encontrado');
  }
}

function statusPage(status) {
  const online = status.extensao_chrome === 'conectada';
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Peruzini Roll20</title>
<style>
:root { color-scheme: dark; font: 100% system-ui, sans-serif; background: #10141c; color: #edf0f7; }
body { margin: 0; padding: 12vh 1.25rem 3rem; }
main { max-width: 37rem; margin: auto; }
h1 { margin: 0 0 .5rem; font-size: clamp(2rem, 7vw, 3.5rem); line-height: 1; }
p { color: #bac1d0; line-height: 1.55; }
dl { margin: 2rem 0 1rem; border: 1px solid #323b4d; border-radius: .75rem; background: #181f2b; }
dl div { display: flex; flex-wrap: wrap; gap: .35rem 1rem; justify-content: space-between; padding: 1rem 1.25rem; }
dl div + div { border-top: 1px solid #323b4d; }
dd { margin: 0; font-weight: 650; }
dd.ok { color: #94dda8; }
dd.disconnected { color: #f6c887; }
time { color: #bac1d0; font-size: .875rem; }
button, input { font: inherit; padding: .5rem .7rem; }
button { margin: 0 .5rem .5rem 0; }
input { box-sizing: border-box; width: 100%; }
</style>
</head>
<body><main>
<h1>Peruzini Roll20</h1>
<p>Diagnóstico privado da conexão usada pelo plugin no ChatGPT.</p>
<dl>
<div><dt>Servidor MCP</dt><dd class="ok">Operacional</dd></div>
<div><dt>Extensão Chrome</dt><dd id="extensao" class="${online ? 'ok' : 'disconnected'}">${online ? 'Conectada' : 'Desconectada'}</dd></div>
</dl>
<p>A conexão usa a sessão autenticada do Chrome. A leitura remota depende de autorização no painel da extensão.</p>
<p>Verificado em <time datetime="${status.verificado_em}">${status.verificado_em}</time></p>
<button type="button" data-pair-action="issue">Gerar código de pareamento</button>
<button type="button" data-pair-action="revoke">Revogar pareamento</button>
<input id="codigo" type="text" readonly hidden aria-label="Código de pareamento" autocomplete="off" spellcheck="false">
<p id="resultado" role="status"></p>
<script src="/pairing.js" defer></script>
</main></body></html>`;
}

export default {
  async fetch(request, env = {}) {
    const { pathname } = new URL(request.url);
    if (pathname === '/mcp') {
      return request.method === 'POST'
        ? handleMcp(request, env)
        : new Response(null, { status: 405, headers: { Allow: 'POST', ...noCache } });
    }
    if (pathname.startsWith('/api/bridge/v1/')) {
      try {
        if (!env.DB || !env.ROLL20_OWNER_EMAIL || !env.ROLL20_SITE_ORIGIN) return json({ error: 'service_unavailable' }, 503);
        const pairing = createPairing({ store: createD1Store(env.DB) });
        const channelRoutes = createCommandRoutes({
          channel:createCommandChannel({store:createD1Store(env.DB)}),
          ownerForRequest:incoming=>ownerForRequest(incoming,env),
          rateLimit:createD1RateLimiter(env.DB),
        });
        const channelResponse=await channelRoutes(request);
        if(channelResponse)return channelResponse;
        const routes = createPairingRoutes({
          pairing, deviceOwner, siteOrigin: env.ROLL20_SITE_ORIGIN,
          ownerForRequest: (incoming) => ownerForRequest(incoming, env),
          rateLimit: createD1RateLimiter(env.DB),
        });
        return routes(request);
      } catch {
        return json({ error: 'service_unavailable' }, 503);
      }
    }
    if (pathname === '/pairing.js' && request.method === 'GET') {
      return new Response(pairingPanelScript, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', ...noCache } });
    }
    if (request.method === 'GET' && (pathname === '/' || pathname === '/api/status')) {
      try {
        const status = await connectionStatus(request, env);
        if (!status) return json({ error: 'unauthorized' }, 403);
        if (pathname === '/api/status') return json(status);
        return new Response(statusPage(status), {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'",
            ...noCache,
          },
        });
      } catch {
        return json({ error: 'service_unavailable' }, 503);
      }
    }
    return json({ error: 'Não encontrado' }, 404);
  },
};
