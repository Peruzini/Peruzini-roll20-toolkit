# Peruzini Roll20 Toolkit

**Gerenciamento de fichas D&D 5e Classic no Roll20 por linguagem natural, integrado ao ChatGPT.**

O projeto combina uma extensão Chrome Manifest V3, um servidor MCP autenticado e operações nativas de leitura e escrita no Journal do Roll20. Foi desenvolvido para reduzir o trabalho repetitivo do mestre de RPG, sem depender da API paga do Roll20.

![Versão candidata](https://img.shields.io/badge/vers%C3%A3o-0.13.28-blue)
![Testes](https://img.shields.io/badge/testes-344%2F344-brightgreen)
![MCP](https://img.shields.io/badge/MCP-13%20ferramentas-blue)
![Status](https://img.shields.io/badge/status-homologa%C3%A7%C3%A3o%20nativa%20pendente-orange)

## Recursos

| Personagens jogadores (PC) | Personagens não jogadores (NPC) |
| --- | --- |
| Leitura e edição de fichas selecionadas | Autorização persistente e revogável por pasta |
| Gerenciamento de campos e registros | Navegação automática e inventário de subpastas |
| Fluxo manual de autorização preservado | Criação de pastas e personagens |
| Verificação de identidade e contexto | Construção de fichas em uma única sessão |
| | Modelos reutilizáveis e gerenciamento de grupos |

O candidato atual suporta atributos, perícias, resistências, pontos de vida, classe de armadura, características, ataques, ações bônus, reações e ações lendárias e míticas. Campos não solicitados são preservados. A duplicação contempla dados suportados da ficha, sem copiar tokens, imagens ou permissões.

## Arquitetura

```mermaid
flowchart TD
    A[ChatGPT / prompts] --> B[Servidor MCP autenticado]
    B --> C[Fila de comandos]
    C --> D[Extensão Chrome]
    D --> E{Modo de operação}
    E --> F[PC: autorização manual]
    E --> G[NPC: escopo de pasta autorizado]
    F --> H[Interface nativa Roll20]
    G --> H
    H --> I[Verificação e resultado]
    I --> B
```

- **JavaScript / Node.js:** motor de comandos, contratos e testes.
- **Chrome Manifest V3:** extensão e painel lateral.
- **MCP:** interface de ferramentas para leitura, escrita, criação e gerenciamento.
- **D1:** armazenamento durável da fila e do pareamento.
- **GitHub Actions:** integração contínua e regressão automatizada.

## Estado do desenvolvimento

| Marco | Situação |
| --- | --- |
| Separação PC/NPC | CI aprovado |
| Autorização persistente | CI aprovado |
| Navegação e inventário | CI aprovado |
| Criação de pastas e NPCs | CI aprovado |
| Construção integral de fichas | CI aprovado |
| Edição em massa e modelos | CI aprovado |
| Implantação candidata 0.13.28 | Extensão atualizada em disco; 13 ferramentas MCP disponíveis |
| Homologação nativa e regressão PC | Pendente |

**Última atualização:** 06/12/2026. O CI consolidado passou em 344/344 testes. A homologação dos novos fluxos no Roll20 real ainda não foi concluída.

## Código e documentação

O desenvolvimento está na branch [feat/r20-01-foundation](https://github.com/Peruzini/Peruzini-roll20-toolkit/tree/feat/r20-01-foundation).

- [Código da extensão](https://github.com/Peruzini/Peruzini-roll20-toolkit/tree/feat/r20-01-foundation/extension)
- [Código do servidor](https://github.com/Peruzini/Peruzini-roll20-toolkit/tree/feat/r20-01-foundation/site)
- [Testes automatizados](https://github.com/Peruzini/Peruzini-roll20-toolkit/tree/feat/r20-01-foundation/tests)
- [CI consolidado](https://github.com/Peruzini/Peruzini-roll20-toolkit/actions/runs/47691130765)

### Build local (branch de desenvolvimento)

Servidor:

```bash
node site/build.mjs
```

Extensão:

```bash
node tools/build-sites-toolkit.cjs <origem-do-site> <novo-diretorio-de-saida>
```

O servidor requer configuração autenticada própria. Não publique credenciais, códigos de pareamento ou dados privados de campanhas.

## Limitações

A operação automatizada depende da interface nativa e da autorização local do usuário. O candidato não deve repetir mutações de resultado incerto. Os limites atuais incluem até 12 registros por construção e quatro NPCs por comando de grupo. A aprovação automatizada não substitui a homologação real.

Projeto independente, sem afiliação oficial ao Roll20.
