# R20-MCP-03A — Integração no Site privado

O Worker usa `DB` (D1) com a migração em `drizzle/`. Uma atualização condicional por revisão evita a troca concorrente do mesmo código, inclusive entre instâncias. As rotas aceitam JSON de até 4 KiB e têm limites por operação, persistidos em D1. A tabela de pareamento guarda somente hashes de credenciais.

Configure `ROLL20_OWNER_EMAIL` e `ROLL20_SITE_ORIGIN` no ambiente privado do Site. A plataforma autentica o visitante ou o cliente MCP e injeta a identidade. Emissão e revogação verificam o proprietário e a origem da página. O status usa a sessão do proprietário e calcula presença a partir do último heartbeat, sem retornar segredos.

O gateway do Site privado pode exigir autenticação própria antes de encaminhar `pair` e `heartbeat`. Códigos e credenciais de dispositivo são emitidos pelo Worker, portanto não autenticam o cliente no gateway. Preserve o Site privado e mantenha a extensão sem configuração de origem até aprovar e verificar um transporte que alcance essas duas rotas. O token de serviço do Sites pertence exclusivamente ao ambiente servidor.
