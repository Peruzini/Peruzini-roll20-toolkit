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
  return { ...await pairing.status(owner), transporte_extensao: 'bloqueado_gateway_privado' };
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
      return result({ tools: [tool] });
    case 'tools/call': {
      if (message.params?.name !== tool.name) return error(-32602, 'Ferramenta desconhecida');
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
<p>O gateway privado bloqueia o acesso direto do Chrome. O pareamento depende de um transporte autorizado.</p>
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
