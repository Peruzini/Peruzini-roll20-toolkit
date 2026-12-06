# R20-MCP-05C — Motor geral de edição 0.10.0
Substitui o comando de escrita específico da Mochila; a arquitetura não limita a edição a campos predefinidos. Mantém Site privado, D1, autenticação e pareamento. Não usa Worker como transporte permanente nem Vercel.

## MCP
- status_conexao, solicitar_leitura_ficha, obter_leitura_ficha permanecem.
- editar_campos_ficha(campaignId, characterId, edits): lote de 1–20 alterações. Cada alteração tem section, rowId (ambos null para escalar), field (sem attr_), before, after (string ou boolean). Controle real, visível, habilitado, sem ambiguidade, valor anterior exato. Se qualquer pré-condição inicial falha, o lote não inicia. Se o contexto muda durante execução, interromper; pode haver efeitos parciais. Não reenviar automaticamente.
- gerenciar_linhas_ficha(campaignId, characterId, rowAction): action create/remove, section sem repeating_, rowId, anchorField e anchorValue (null na criação; todos preenchidos na remoção). Usa somente os controles nativos inequívocos da seção. Retorna ID criado ou removido; preencher a linha nova com editar_campos_ficha.
- obter_resultado_escrita coleta os dois tipos de resultados.
- Uma sessão geral de edição habilitada para a ficha exata; não existe autorização por item. Desabilitar edição/leitura, desconectar ou reiniciar a sessão invalida o grant. Sem comandos arbitrários ou acesso a sites alheios.
- Para uma alteração de identidade (nome do personagem) e edição de macros/abilities fora dos controles normais da ficha, é necessário adaptador de interface correspondente. Campos derivados ou controles ocultos/ambíguos são bloqueados; abrir a aba/seção adequada. Não se deve alterar campos de credenciais nem injetar código. 
## Persistência
A versão 0.9.2 alterou o DOM da Mochila mas não persistiu. 0.10.0 usa Chrome DevTools Protocol, somente Input.insertText/Input.dispatchKeyEvent, na guia do editor exatamente identificada; não lê cookies, rede, armazenamento do site ou credenciais. A permissão debugger é ampla no Chrome e exige consentimento explícito no navegador. Desconecta debugger após a operação. Não promete persistência por resultado local: reler a ficha depois de fechar/reabrir ou recarregar e comparar os valores/IDs. A edição nativa ainda precisa ser comprovada no Roll20 real; criação/remoção também depende dos controles visíveis de cada seção.
## Publicação
1. CI final PASS; publicar código site/ no Site privado existente, preservando plugin, D1, sessão e origem. Descobrir seis ferramentas, duas mutáveis genéricas; não expor solicitar_preenchimento_mochila.
2. Gerar Toolkit 0.10.0 com build-sites-toolkit.cjs na origem privada existente; backup da 0.9.2, manter pasta e ID, aceitar conscientemente a nova permissão debugger. Não gerar novo pareamento.
3. Habilitar edição geral uma vez na ficha aberta. Executar pedidos concretos de edição autorizados pelo usuário e verificar persistência após reabertura. Não criar alterações de teste em fichas sem pedido.
## Situação
Código implementado; CI e publicação/instalação precisam ser verificados. Nenhuma ficha modificada nesta etapa. Não confundir a cobertura do contrato com compatibilidade real de todos os controles do Roll20.
