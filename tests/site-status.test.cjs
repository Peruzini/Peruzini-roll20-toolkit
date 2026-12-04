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

test('discovers the protocol and exposes exactly one read-only tool', async () => {
  const { result: discovery } = await call('server/discover');
  assert.deepEqual(discovery.supportedVersions, ['2026-07-28']);
  assert.deepEqual(discovery.capabilities, { tools: {} });
  const { result: { tools } } = await call('tools/list');
  assert.deepEqual(tools.map(({ name }) => name), ['status_conexao']);
  assert.equal(tools[0].annotations.readOnlyHint, true);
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
