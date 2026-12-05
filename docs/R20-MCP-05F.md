# R20-MCP-05F — Correção local do motor geral 0.10.2

Não altera servidor, ferramentas MCP, plugin, D1 ou pareamento.
- Na versão 0.10.0 o erro precondition_failed não distinguia janela inativa, contexto, permissão e falha de conexão do debugger. Uma janela fora de foco era rejeitada mesmo com autorização válida.
- Ativa exclusivamente a guia e janela do editor vinculadas à sessão, depois de verificar a identidade exata e antes de digitar. Verifica foco, guia, campanha, personagem e frame novamente; interrompe se houver mudança.
- Retorna etapa e motivo restritos a códigos conhecidos; não envia erros brutos nem conteúdo de outras abas. Preflight identifica índice e causa, sem escrita quando qualquer campo inicial está indisponível.
- Busca o campo pelo nome e seção/rowId. Tenta revelar controles pelo seletor real de aba Classic e toggle de opções do registro quando únicos. Não altera um campo de dados para revelar outro. Se os controles reais diferirem, informa a indisponibilidade em vez de adivinhar.
- Entrada nativa continua via Chrome Input; após Tab, observa o valor. O retorno local não confirma persistência. Relê após reabrir a ficha.
- Mantém sessão geral; nenhuma autorização específica por item. A instalação preserva a pasta e pareamento existentes; nova ativação local da sessão após recarregar é necessária porque storage.session é volátil.

## Aceitação
Executar CI, atualizar a extensão local de 0.10.0 para 0.10.2, habilitar edição geral na ficha solicitada. Executar apenas as alterações concretas autorizadas. Conferir persistência por leitura independente. Sem novo Site, Vercel ou piloto isolado.

## Evidência e ajuste adicional
0.10.1 instalado e conectado; o comando de dois campos foi bloqueado antes da mutação por precondition:field_focus:field_focus_lost. 0.10.2 substitui o foco programático por clique nativo no controle exato. Calcula o ponto no iframe identificado, verifica o hit-test do controle e do iframe no documento principal, confirma coordenadas estáveis e valida foco antes de digitar. Checkbox, radio e botão de linha recebem somente um clique nativo, sem dupla ativação. Não altera servidor ou contrato MCP. A confirmação de persistência continua independente.
