# R20-MCP-07B — Legacy Sheet Adapter 0.12.0

## Escopo
Motor geral de edição da extensão, sem alteração do Site v6, D1, fila durável, ferramentas MCP, permissões ou pareamento. Não há autorização por item.

## Evidência técnica
Fonte de referência: Roll20/roll20-character-sheets, DD5thEditionLegacy, arquivos src/html/pc/core.html, src/html/pc/spells.html, 5th Edition Legacy.css, 5th Edition Legacy.pug, src/js/sheetworkers.js. O código público pode diferir da implantação real. A versão 0.11.0 retornou field_control_pointer_obstructed antes de qualquer entrada de dados. O motivo específico da sobreposição ainda depende de execução real.

## Adaptador
- Resolve cada campo pela identidade, nome, seção e rowId. Deduz aba pelo ancestral .page/.sheet-page, em vez de lista fixa de atributos. Ambiguidade interrompe o comando.
- Abre apenas flags de apresentação que controlam o painel ancestral do campo solicitado: inventorysubflag/subitem, options-flag/options, details-flag/details ou wrapper. Aceita classes com prefixo sheet- e nomes de atributo qualificados da mesma linha. Não abre controles de outra linha. As flags da interface podem ser armazenadas pelo próprio Roll20.
- Avalia 11 pontos no interior visível de cada controle via elementsFromPoint. Aceita apenas o controle exato como primeiro elemento. Não retira sobreposições nem força CSS. Diagnóstico sanitizado identifica inventorysubflag, options_flag, details_flag, outro controle, viewport ou sobreposição genérica. Último diagnóstico local aparece no painel ao consultar Testar conexão.
- Valida pontos e contexto de TODOS os campos antes da primeira escrita; revalida a cada campo. Falha posterior pode deixar alterações parciais; não repete comandos incertos.
- Criação/remoção de linhas usa botões nativos, aba derivada do DOM, modo de edição da seção para remoção quando necessário, identificação exata e diferença dos IDs.
- Entrada nativa Chrome, validação do foco antes de digitar, commit por Tab nos campos de texto/select, e duas observações posteriores. Checkbox/radio recebe apenas clique. Não modifica valores por setter JS nem usa API privada do Roll20.
- As observações DOM e os testes de fixture não demonstram gravação persistente. O protocolo mantém persistenceConfirmed:false. Para confirmar, fechar/reabrir exclusivamente a ficha alvo e solicitar leitura independente do MCP, comparar todos os campos acessíveis; campos não exportados exigem verificação adicional. Sheet Workers podem modificar valores derivados, portanto não presumir que salvar campo = cálculo confirmado.

## Testes
tests/legacy-adapter.test.cjs reproduz sobreposição central e total, linha vizinha, flags de inventário com nomes simples e qualificados, navegação entre abas e valores divergentes. tests/general-write.test.cjs preserva o contrato genérico, controle de identidade, criação/remoção e cancelamento. Testes são simulados, não homologação de produção.

## Instalação e aceitação
Atualizar apenas general-write.js, bridge-runtime.js, bridge-panel.js e manifest na pasta existente, com backup da 0.11.0. Recarregar a extensão (a autorização de sessão é volátil), reativar edição geral na ficha desejada, confirmar comunicação. Reconciliar os campos da última operação por leitura. Prosseguir com operações reais autorizadas e confirmar após reabrir a ficha. Não republicar o Site. Não adicionar API/Mod ou assinatura sem confirmação do usuário.
