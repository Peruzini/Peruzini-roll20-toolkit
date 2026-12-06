# Peruzini Roll20 Toolkit

Integração privada entre ChatGPT e Roll20, com extensão Chrome, servidor MCP e operações nativas sobre fichas D&D 5e Classic. Compatível com a proposta de operação no Roll20 Free, sem depender da API paga.

## Estado atual — 06/12/2026

- **Versão candidata:** 0.13.28, atualizada em disco na extensão existente.
- **CI consolidado:** [344/344 testes aprovados](https://github.com/Peruzini/Peruzini-roll20-toolkit/actions/runs/47691130765).
- **MCP:** 13/13 ferramentas disponíveis na conversa; servidor conectado e pareado.
- **Próximo:** R20-MCP-11G2, autorização persistente de Peruzini NPC e confirmação da extensão ativa. Homologação nativa 11G3–11G6 e regressão PC 11H ainda pendentes.

## Modos de operação

| PC | NPC |
|---|---|
| Autorização individual e fluxo manual preservados | Autorização local persistente e revogável da árvore Peruzini NPC |
| Leitura e edição de ficha explicitamente selecionada | Inventário, criação de pastas/NPCs, construção por sessão e gerenciamento de grupos |
| Sem armamento automático | Escopo de campanha e pasta verificados, modo NPC confirmado antes de edição |

O código candidato suporta até 12 registros de habilidades por construção e quatro NPCs por comando de grupo. Modelos são reutilizáveis por comando; duplicação contempla apenas campos e registros suportados, não arte, tokens, permissões ou seções nativas de magia não homologadas. Campos omitidos são preservados. Operações incertas não são repetidas automaticamente.

## Documentação

- [R20-MCP-11 — arquitetura, etapas e checkpoint de implantação](docs/R20-MCP-11.md)
- [R20-MCP-10 — operações NPC e histórico de homologação](docs/R20-MCP-10.md)

## Build

Servidor: `node site/build.mjs` (saída `dist/server/`).

Extensão: `node tools/build-sites-toolkit.cjs <origem-do-site> <novo-diretorio-de-saida>`.

Manter o Site privado existente, D1, autenticação, plugin e pareamento. Nunca incluir credenciais, códigos de pareamento ou dados privados das fichas no repositório.

**A aprovação automatizada não equivale à homologação no Roll20 real.** Consulte o checkpoint para os limites e evidências disponíveis.
