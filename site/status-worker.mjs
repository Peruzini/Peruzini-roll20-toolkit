const protocolVersion = '2026-07-28';
const tool = {
  name: 'status_conexao',
  description: 'Consulta o estado real deste servidor e informa se a extens�o Chrome est� conectada. Somente leitura.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
};

function connectionStatus() {
  return {
    servidor: 'operacional',
    extensao_chrome: 'desconectada',
    pareamento: 'indisponivel_nesta_versao',
    verificado_em: new Date().toISOString(),
  };
}

const noCache = { 'Cache-Control': 'no-store' };
const json = (body, status = 200) => Response.json(body, { status, headers: noCache });

async function handleMcp(request) {
  let message;
  try {
    message = await request.json();
  } catch {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inv�lido' } }, 400);
  }

  const id = message?.id ?? null;
  const result = (value) => json({ jsonrpc: '2.0', id, result: value });
  const error = (code, text) => json({ jsonrpc: '2.0', id, error: { code, message: text } });
  if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return error(-32600, 'Requisi��o JSON-RPC inv�lida');
  }

  switch (message.method) {
    case 'server/discover':
      return result({ supportedVersions: [protocolVersion], capabilities: { tools: {} } });
    case 'tools/list':
      return result({ tools: [tool] });
    case 'tools/call': {
      if (message.params?.name !== tool.name) return error(-32602, 'Ferramenta desconhecida');
      const args = message.params.arguments;
      if (args !== undefined && (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length)) {
        return error(-32602, 'status_conexao n�o recebe argumentos');
      }
      const status = connectionStatus();
      return result({ content: [{ type: 'text', text: JSON.stringify(status) }], structuredContent: status });
    }
    default:
      return error(-32601, 'M�todo n�o encontrado');
  }
}

function statusPage(status) {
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
</style>
</head>
<body><main>
<h1>Peruzini Roll20</h1>
<p>Diagn�stico privado da conex�o usada pelo plugin no ChatGPT.</p>
<dl>
<div><dt>Servidor MCP</dt><dd class="ok">Operacional</dd></div>
<div><dt>Extens�o Chrome</dt><dd class="disconnected">Desconectada</dd></div>
</dl>
<p>O pareamento da extens�o ainda n�o est� dispon�vel nesta vers�o.</p>
<p>Verificado em <time datetime="${status.verificado_em}">${status.verificado_em}</time></p>
</main></body></html>`;
}

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/mcp') {
      return request.method === 'POST'
        ? handleMcp(request)
        : new Response(null, { status: 405, headers: { Allow: 'POST', ...noCache } });
    }
    if (pathname === '/api/status' && request.method === 'GET') return json(connectionStatus());
    if (pathname === '/' && request.method === 'GET') {
      return new Response(statusPage(connectionStatus()), {
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...noCache },
      });
    }
    return json({ error: 'N�o encontrado' }, 404);
  },
};
