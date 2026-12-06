const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const worker = import('../site/status-worker.mjs').then((module) => module.default);
const origin = 'https://example.test';
const identity = { 'oai-authenticated-user-id': 'test-owner', 'oai-authenticated-user-email': 'owner@example.test' };

function environment(t) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(join(__dirname, '../drizzle/0000_pairing.sql'), 'utf8'));
  t.after(() => sqlite.close());
  return {
    ROLL20_OWNER_EMAIL: 'owner@example.test', ROLL20_SITE_ORIGIN: origin,
    DB: { prepare(sql) {
      const statement = sqlite.prepare(sql);
      return { bind(...args) { return {
        async first() { return statement.get(...args) ?? null; },
        async run() { return { meta: { changes: statement.run(...args).changes } }; },
      }; } };
    } },
  };
}

async function call(method, params, env = {}, headers = identity) {
  const response = await (await worker).fetch(new Request(`${origin}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }), env);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json();
}

test('discovers the protocol and exposes read-only tools and generic field editing', async () => {
  const { result: discovery } = await call('server/discover');
  assert.deepEqual(discovery.supportedVersions, ['2026-07-28']);
  assert.deepEqual(discovery.capabilities, { tools: {} });
  const { result: { tools } } = await call('tools/list');
  assert.deepEqual(tools.map(({ name }) => name), ['status_conexao','solicitar_leitura_ficha','obter_leitura_ficha','editar_campos_ficha','gerenciar_linhas_ficha','obter_resultado_escrita','confirmar_consumo_resultado','criar_registros_em_lote','consultar_inventario_autorizado','consultar_arvore_npc','criar_item_journal_npc','construir_ficha_npc','gerenciar_grupo_npc']);
  assert.deepEqual(tools.filter(t=>t.annotations.readOnlyHint===false).map(t=>t.name),['editar_campos_ficha','gerenciar_linhas_ficha','confirmar_consumo_resultado','criar_registros_em_lote','criar_item_journal_npc','construir_ficha_npc','gerenciar_grupo_npc']);
  assert.deepEqual(tools.filter(t=>t.annotations.destructiveHint===true).map(t=>t.name),['editar_campos_ficha','gerenciar_linhas_ficha','confirmar_consumo_resultado','criar_registros_em_lote','construir_ficha_npc','gerenciar_grupo_npc']);
});

test('checks durable status without claiming a Chrome connection', async (t) => {
  const before = Date.now();
  const { id, result } = await call('tools/call', { name: 'status_conexao', arguments: {} }, environment(t));
  assert.equal(id, 1);
  const status = result.structuredContent;
  assert.equal(status.servidor, 'operacional');
  assert.equal(status.extensao_chrome, 'desconectada');
  assert.equal(status.pareamento, 'nao_pareado');
  assert.ok(Date.parse(status.verificado_em) >= before);
  assert.deepEqual(JSON.parse(result.content[0].text), status);
});

async function post(env, path, args, headers = {}) {
  return (await worker).fetch(new Request(`${origin}/api/bridge/v1/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(args),
  }), env);
}

test('the durable adapter consumes one code once and accepts only active device heartbeats', async (t) => {
  const env = environment(t);
  const owner = { ...identity, Origin: origin };
  assert.equal((await post(env, 'issue', {}, { Origin: origin })).status, 403);
  assert.equal((await post(env, 'issue', {}, { ...identity, Origin: 'https://foreign.test' })).status, 403);
  const { code } = await (await post(env, 'issue', {}, owner)).json();
  const attempts = await Promise.all([post(env, 'pair', { code }), post(env, 'pair', { code })]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 401]);
  const { deviceId, token } = await attempts.find((r) => r.ok).json();
  const params = { name: 'status_conexao' };
  assert.equal((await call('tools/call', params, env)).result.structuredContent.extensao_chrome, 'desconectada');
  assert.equal((await call('tools/call', params, env, {})).result.isError, true);
  assert.equal((await post(env, 'heartbeat', { deviceId }, { Authorization: `Bearer ${token}` })).status, 200);
  const active = (await call('tools/call', params, env)).result.structuredContent;
  assert.equal(active.extensao_chrome, 'conectada');
  assert.equal(active.pareamento, 'pareado');
  assert.equal(JSON.stringify(active).includes(token), false);
  assert.equal((await post(env, 'revoke', {}, owner)).status, 200);
  assert.equal((await post(env, 'heartbeat', { deviceId }, { Authorization: `Bearer ${token}` })).status, 401);
  assert.equal((await call('tools/call', params, env)).result.structuredContent.pareamento, 'nao_pareado');
});

test('limits attempts per route and bounds the accepted body', async (t) => {
  const env = environment(t);
  assert.equal((await post(env, 'pair', { code: 'a'.repeat(5000) })).status, 400);
  for (let attempt = 0; attempt < 11; attempt++) {
    assert.equal((await post(env, 'pair', { code: 'bad' })).status, 401);
  }
  assert.equal((await post(env, 'pair', { code: 'bad' })).status, 429);
  assert.equal((await post(env, 'issue', {}, { ...identity, Origin: origin })).status, 200);
});

test('rejects arbitrary tool names and arguments', async () => {
  const unknown = await call('tools/call', { name: 'aplicar_alteracao' });
  assert.equal(unknown.error.code, -32602);
  const args = await call('tools/call', { name: 'status_conexao', arguments: { target: 'chrome' } });
  assert.equal(args.error.code, -32602);
});

test('FIFO claims each command once, rejects wrong target and preserves owner-only result', async t=>{
 const env=environment(t);
 const {code}=await (await post(env,'issue',{}, {...identity,Origin:origin})).json();
 const {deviceId,token}=await (await post(env,'pair',{code})).json();
 const auth={...identity,Authorization:'Bearer '+token};
 const target={campaignId:'fixture-game',characterId:'fixture-character'};
 const enqueue=()=>call('tools/call',{name:'solicitar_leitura_ficha',arguments:target},env);
 assert.equal((await enqueue()).result.structuredContent.reason,'device_offline');
 await post(env,'heartbeat',{deviceId},auth);
 const queued=(await enqueue()).result.structuredContent;
 assert.equal(queued.status,'queued');
 const second=(await enqueue()).result.structuredContent;assert.equal(second.status,'queued');assert.equal(second.position,2);
 assert.equal((await post(env,'command-poll',{deviceId},{Authorization:auth.Authorization})).status,401);
 assert.equal((await post(env,'command-poll',{deviceId},{...identity,Authorization:'Bearer '+'a'.repeat(64)})).status,401);
 const polls=await Promise.all([post(env,'command-poll',{deviceId},auth),post(env,'command-poll',{deviceId},auth)]);
 const commands=await Promise.all(polls.map(r=>r.json()));
 assert.equal(commands.filter(r=>r.command).length,1);
 const command=commands.find(r=>r.command).command;
 assert.equal(command.type,'read_open_sheet');assert.deepEqual(command.target,target);assert.equal(command.requestId,queued.requestId);
 const collect=(headers=identity)=>call('tools/call',{name:'obter_leitura_ficha',arguments:{requestId:queued.requestId}},env,headers);
 assert.equal((await collect()).result.structuredContent.status,'claimed');
 const result={version:command.version,requestId:command.requestId,target,status:'ok',error:null,data:{schemaVersion:'0.3.0',identity:target,coverage:{status:'partial'},sections:{},repeated:{}}};
 assert.equal((await post(env,'command-result',{deviceId,result:{...result,target:{...target,characterId:'other'}}},auth)).status,400);
 assert.equal((await post(env,'command-result',{deviceId,result},auth)).status,200);
 assert.equal((await post(env,'command-result',{deviceId,result},auth)).status,200);
 assert.equal((await collect({})).result.isError,true);
 assert.deepEqual((await collect()).result.structuredContent.result,result);
 const received=(await collect()).result.structuredContent;
 assert.deepEqual(received.result,result);
 const acknowledge=(receipt,headers=identity)=>call('tools/call',{name:'confirmar_consumo_resultado',arguments:{requestId:queued.requestId,receipt}},env,headers);
 assert.equal((await acknowledge(received.receipt,{})).result.isError,true);
 assert.equal((await acknowledge('a'.repeat(64))).result.structuredContent.reason,'invalid_receipt');
 assert.equal((await acknowledge(received.receipt)).result.structuredContent.status,'acknowledged');
 assert.equal((await collect()).result.structuredContent.status,'acknowledged');
 assert.equal((await post(env,'command-result',{deviceId,result},auth)).status,200);
 const next=(await (await post(env,'command-poll',{deviceId},auth)).json()).command;assert.equal(next.requestId,second.requestId);
 const state=(await call('tools/call',{name:'status_conexao'},env)).result.structuredContent;assert.equal(state.fila.claimed,1);assert.equal(state.fila.retained,0);assert.equal(state.fila.acknowledged,1);assert.equal(state.fila.consumer,'active');assert.ok(state.fila.lastResult);
});

test('generic native field edits require exact target, expected values and durable collection', async t=>{
 const env=environment(t);
 const {code}=await (await post(env,'issue',{}, {...identity,Origin:origin})).json();
 const {deviceId,token}=await (await post(env,'pair',{code})).json();
 const auth={...identity,Authorization:'Bearer '+token};
 const target={campaignId:'fixture-game',characterId:'fixture-character'};
 const edits=[{section:'inventory',rowId:'fixture-backpack',field:'itemweight',before:'',after:'5'},{section:'spell-cantrip',rowId:'fixture-spell',field:'spellrange',before:'',after:'10 ft'},{section:null,rowId:null,field:'charisma',before:'17',after:'18'}];
 await post(env,'heartbeat',{deviceId},auth);
 const enqueue=(args,headers=identity)=>call('tools/call',{name:'editar_campos_ficha',arguments:args},env,headers);
 assert.equal((await enqueue({...target,edits,script:'x'})).error.code,-32602);
 assert.equal((await enqueue({...target,edits},{})).result.isError,true);
 assert.equal((await enqueue({...target,edits:[{...edits[0],field:'session_token'}]})).result.structuredContent.reason,'invalid_edits');
 const queued=(await enqueue({...target,edits})).result.structuredContent;
 assert.equal(queued.status,'queued');
 const {command}=await (await post(env,'command-poll',{deviceId},auth)).json();
 assert.equal(command.type,'edit_sheet_fields');assert.deepEqual(command.edits,edits);
 assert.equal((await (await post(env,'command-poll',{deviceId},auth)).json()).command,null);
 const result={version:command.version,requestId:command.requestId,target,status:'ok',error:null,data:{stage:'native_input_observed',persistenceConfirmed:false,results:edits.map(e=>({...e,status:'native_input_observed'}))}};
 assert.equal((await post(env,'command-result',{deviceId,result:{...result,data:{...result.data,persistenceConfirmed:true}}},auth)).status,400);
 assert.equal((await post(env,'command-result',{deviceId,result:{...result,data:{...result.data,results:result.data.results.slice(0,1)}}},auth)).status,400);
 assert.equal((await post(env,'command-result',{deviceId,result},auth)).status,200);
 const collect=name=>call('tools/call',{name,arguments:{requestId:queued.requestId}},env);
 assert.equal((await collect('obter_leitura_ficha')).result.structuredContent.status,'not_available');
 assert.deepEqual((await collect('obter_resultado_escrita')).result.structuredContent.result,result);
 assert.deepEqual((await collect('obter_resultado_escrita')).result.structuredContent.result,result);
});

test('generic row creation and deletion use bounded native row commands',async t=>{
 const env=environment(t);
 const {code}=await (await post(env,'issue',{}, {...identity,Origin:origin})).json();
 const {deviceId,token}=await (await post(env,'pair',{code})).json();
 const auth={...identity,Authorization:'Bearer '+token},target={campaignId:'fixture-game',characterId:'fixture-character'};
 await post(env,'heartbeat',{deviceId},auth);
 for(const action of ['create','remove']){
  const rowAction={action,section:'spell-cantrip',rowId:action==='create'?null:'fixture-row',anchorField:action==='create'?null:'spellname',anchorValue:action==='create'?null:'Fixture'};
  const queued=(await call('tools/call',{name:'gerenciar_linhas_ficha',arguments:{...target,rowAction}},env)).result.structuredContent;
  assert.equal(queued.status,'queued');
  const {command}=await (await post(env,'command-poll',{deviceId},auth)).json();assert.equal(command.type,'manage_sheet_row');assert.deepEqual(command.rowAction,rowAction);
  const data={stage:'native_row_change_observed',persistenceConfirmed:false,action,section:rowAction.section,rowId:'fixture-row',beforeCount:action==='create'?0:1,afterCount:action==='create'?1:0};
  const result={version:command.version,requestId:command.requestId,target,status:'ok',data,error:null};
  assert.equal((await post(env,'command-result',{deviceId,result:{...result,data:{...data,afterCount:5}}},auth)).status,400);
  assert.equal((await post(env,'command-result',{deviceId,result},auth)).status,200);
  assert.deepEqual((await call('tools/call',{name:'obter_resultado_escrita',arguments:{requestId:queued.requestId}},env)).result.structuredContent.result,result);
 }
});

test('authenticated long poll receives a new command during the same request',async t=>{
 const env=environment(t),{code}=await(await post(env,'issue',{}, {...identity,Origin:origin})).json(),{deviceId,token}=await(await post(env,'pair',{code})).json();
 const auth={...identity,Authorization:'Bearer '+token},target={campaignId:'fixture-game',characterId:'fixture-character'};
 await post(env,'heartbeat',{deviceId},auth);
 assert.equal((await post(env,'command-poll',{deviceId,waitMs:8000},auth)).status,400);
 const waiting=post(env,'command-poll',{deviceId,waitMs:2500},auth);
 await new Promise(resolve=>setTimeout(resolve,150));
 const queued=(await call('tools/call',{name:'solicitar_leitura_ficha',arguments:target},env)).result.structuredContent;
 const {command}=await(await waiting).json();assert.equal(command.requestId,queued.requestId);
 const collected=call('tools/call',{name:'obter_leitura_ficha',arguments:{requestId:queued.requestId,waitMs:2000}},env);
 await new Promise(resolve=>setTimeout(resolve,100));
 const result={version:command.version,requestId:command.requestId,target,status:'error',error:'fixture_error',data:null};
 assert.equal((await post(env,'command-result',{deviceId,result},auth)).status,200);
 assert.deepEqual((await collected).result.structuredContent.result,result);
});

test('consumer diagnostics are distinct from heartbeat and accept only bounded codes',async t=>{
 const env=environment(t),{code}=await(await post(env,'issue',{}, {...identity,Origin:origin})).json(),{deviceId,token}=await(await post(env,'pair',{code})).json();
 const auth={...identity,Authorization:'Bearer '+token};
 assert.equal((await post(env,'heartbeat',{deviceId,consumer:{state:'poll_failed',httpStatus:503,secret:'fixture'}},auth)).status,400);
 assert.equal((await post(env,'heartbeat',{deviceId,consumer:{state:'poll_failed',httpStatus:503}},auth)).status,200);
 const status=(await call('tools/call',{name:'status_conexao'},env)).result.structuredContent;
 assert.equal(status.extensao_chrome,'conectada');assert.equal(status.fila.consumer,'not_observed');assert.equal(status.fila.consumerReport.state,'poll_failed');assert.equal(status.fila.consumerReport.httpStatus,503);
});

test("selective read scope is validated by MCP and server; receipt remains usable",async t=>{
 const env=environment(t);
 const {code}=await (await post(env,'issue',{}, {...identity,Origin:origin})).json();
 const {deviceId,token}=await (await post(env,'pair',{code})).json();
 const auth={...identity,Authorization:'Bearer '+token};
 await post(env,'heartbeat',{deviceId},auth);
 const target={campaignId:'fixture-game',characterId:'fixture-character'},selection={section:'spell-2',rowId:'row-a',fields:['spellname']};
 const request=s=>call('tools/call',{name:'solicitar_leitura_ficha',arguments:{...target,selection:s}},env);
 for(const invalid of [{section:'not-a-section'},{section:'profile',rowId:'row-a'},{section:'spell-2',fields:['spellname','spellname']},{section:'spell-2',fields:['token']},{section:'spell-2',script:'x'},null])assert.equal((await request(invalid)).error.code,-32602);
 const queued=(await request(selection)).result.structuredContent;
 assert.equal(queued.status,'queued');
 const {command}=await (await post(env,'command-poll',{deviceId},auth)).json();
 assert.deepEqual(command.selection,selection);assert.deepEqual(command.target,target);
 const data={schemaVersion:'0.3.0',identity:target,coverage:{status:'partial',selection,scalarConflicts:[],rowConflicts:[]},sections:{},repeated:{spells:{status:'observed-partial',rows:[{rowId:'row-a',sourceSection:'spell-2',fields:{spellname:'Aid'},conflicts:[]}]}}};
 const result={version:command.version,requestId:command.requestId,target,status:'ok',error:null,data};
 const send=d=>post(env,'command-result',{deviceId,result:{...result,data:d}},auth);
 assert.equal((await send({...data,sections:{currency:{gp:'10'}}})).status,400);
 assert.equal((await send({...data,repeated:{spells:{...data.repeated.spells,rows:[{...data.repeated.spells.rows[0],sourceSection:'spell-1'}]}}})).status,400);
 assert.equal((await send({...data,repeated:{spells:{...data.repeated.spells,rows:[{...data.repeated.spells.rows[0],fields:{spellname:'Aid',spelldescription:'excluded'}}]}}})).status,400);
 assert.equal((await send(data)).status,200);
 const collected=(await call('tools/call',{name:'obter_leitura_ficha',arguments:{requestId:queued.requestId}},env)).result.structuredContent;
 assert.deepEqual(collected.result.data,data);
 assert.equal((await call('tools/call',{name:'confirmar_consumo_resultado',arguments:{requestId:queued.requestId,receipt:collected.receipt}},env)).result.structuredContent.status,'acknowledged');
});
