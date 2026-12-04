const assert = require('node:assert/strict');
const { test } = require('node:test');

const worker = import('../site/status-worker.mjs').then((module) => module.default);

async function call(method, params) {
  const response = await (await worker).fetch(new Request('https://example.test/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }));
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

test('checks live service time without claiming a Chrome connection', async () => {
  const before = Date.now();
  const { id, result } = await call('tools/call', { name: 'status_conexao', arguments: {} });
  assert.equal(id, 1);
  const status = result.structuredContent;
  assert.equal(status.servidor, 'operacional');
  assert.equal(status.extensao_chrome, 'desconectada');
  assert.equal(status.pareamento, 'indisponivel_nesta_versao');
  assert.ok(Date.parse(status.verificado_em) >= before);
  assert.deepEqual(JSON.parse(result.content[0].text), status);
});

test('rejects arbitrary tool names and arguments', async () => {
  const unknown = await call('tools/call', { name: 'aplicar_alteracao' });
  assert.equal(unknown.error.code, -32602);
  const args = await call('tools/call', { name: 'status_conexao', arguments: { target: 'chrome' } });
  assert.equal(args.error.code, -32602);
});
