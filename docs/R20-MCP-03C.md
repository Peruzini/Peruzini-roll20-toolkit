# R20-MCP-03C — Transporte direto autenticado
## Evidência real R20-MCP-03B1
O proprietário executou o diagnóstico Chrome: GET /api/status com omit => 401, include => 200 e worker_status. Conclusão authenticated_read_confirmed. Isso comprova GET, não POST. Não provisionar Vercel.
## Extensão 0.9.0
A versão de implantação é gerada a partir da extensão principal, sem substituir os módulos Roll20.
node tools/build-sites-toolkit.cjs "<origem HTTPS exata do Site>" "<nova pasta fora do repo>"
A origem é fixada no pacote local; o manifesto do repositório permanece genérico. Permissões adicionais: storage, alarms e permissão opcional somente para a origem verificada; Chrome >=120.
O pacote inclui bridge-runtime.js no service worker, bridge-panel.js e seção Conexão com ChatGPT. POST pair usa cookies da sessão do Sites (include); POST heartbeat usa a sessão e o Bearer do dispositivo. Nenhum cookie é lido ou exportado. O service worker recebe apenas mensagens do sidepanel da própria extensão. Credencial de dispositivo permanece em storage.local restrito a contextos confiáveis. A credencial não é descartada automaticamente em 401/403 (pode ser gateway ou revogação); expiração ou desconexão local removem-na. Revogação efetiva no servidor é realizada no Site privado.
## Aceite real
1. Atualizar a pasta da extensão principal de forma controlada (preservar instalação anterior e ID se possível), recarregar somente o Toolkit. Não instalar cópia permanente adicional. Remover apenas Auth Probe temporária.
2. Abrir o Site privado no mesmo perfil Chrome autenticado. Gerar código uma vez e colar diretamente no campo de senha do painel (não no chat nem em logs). Autorizar somente a origem indicada.
3. Verificar POST pair e heartbeat, depois MCP status_conexao: pareado, conectada, ultimo_contato preenchido. Confirmar avanço do timestamp por alarme automático sem clique. O campo legado transporte_extensao ainda é fixo no Site; não usá-lo isoladamente como evidência de falha/sucesso.
4. Se pair falhar por gateway, verificar sessão e resposta HTTP sem revelar dados; se heartbeat falhar com Bearer, investigar compatibilidade do cabeçalho Authorization no gateway. Não mudar Site nem transportar credencial por URL. Qualquer ajuste no Site requer republicação pelo editor Sites.
5. Confirmar revogação e sessão expirada de modo controlado, sem alterar ficha. Reparear para uso normal se necessário. Não declarar conexão até confirmação real no MCP.
## Limite
Este commit prepara o pacote local e testes. Não instala extensão, não modifica o Site publicado e não comprova POST real. Nenhum comando de leitura ou escrita de fichas é transmitido nesta etapa.
