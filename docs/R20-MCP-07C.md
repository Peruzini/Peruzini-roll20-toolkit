# R20-MCP-07C — Toolkit 0.12.1

A versão 0.12.0 confirmou escrita e releitura de campos existentes de inventário e ataque. As operações de idioma retornaram control_hidden_or_readonly, e a criação de proficiência e magia retornou row_button_not_unique_or_visible. Não houve mutação de dados nessas falhas.

## Correções
- Resolve a flag de apresentação pelo painel ancestral e pela identidade da linha, aceitando nomes com hífen ou sublinhado, simples ou qualificados. Espelhos ocultos sem flag própria não bloqueiam a abertura de um único painel exato.
- Diagnóstico diferencia aba oculta, representação simples, controle readonly, flag não encontrada, flag fechada e painel ainda oculto após abertura. Não muda automaticamente a configuração de representação simples/complexa.
- Localiza repcontrol pelo data-groupname normalizado ou pelo irmão imediatamente seguinte à repcontainer exata sem identificador próprio. Reconhece button, input de botão e anchor sem navegação. Nunca usa posição global ou botão de outra seção.
- O hit-test nativo continua obrigatório. Visibilidade de pseudoelemento do botão não é confundida com autorização para clicar em outro elemento.
- Preserva identidade, precondições, fila e autenticação. Não altera a API, o Site, D1 ou pareamento.

## Aceitação
Testes automatizados incluem flags normalizadas, espelho oculto, controles adjacentes e rejeição de grupo incorreto. São reproduções da estrutura provável; o DOM real da campanha ainda precisa confirmar as hipóteses. Instalar somente general-write.js e manifest 0.12.1 na extensão existente, com backup. Recarregar e reativar sessão geral uma vez. Retomar diretamente a substituição de idiomas e criação de proficiência/magias solicitadas, com leitura antes de repetir qualquer escrita incerta.
