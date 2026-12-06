# R20-MCP-08B — Consumo explícito e reserva proporcional

Escopo: servidor MCP, sem alteração de extensão, autenticação, D1 schema ou pareamento. Sem edição de fichas reais. Publicação é etapa separada.

- A coleta continua repetível por 30 minutos. Resultados concluídos incluem receipt (SHA-256 da representação JSON do resultado).
- Após receber e registrar os dados, chamar confirmar_consumo_resultado com requestId e receipt. A operação é autenticada pelo mesmo proprietário; não confirma persistência no Roll20.
- A confirmação substitui comando e payload por metadados compactos, hash e estado até o prazo de retenção original. Repetição idêntica do POST da extensão permanece aceita, sem reexecução. Hash diferente é rejeitado.
- Coleta posterior retorna acknowledged, sem payload; confirmação repetida é idempotente. Comandos não concluídos, inclusive expired_claimed, não são liberados.
- O limite de 1.500.000 bytes permanece. Reserva: leitura 136 KiB, operação de linha 8 KiB, edição tamanho UTF-8 da entrada mais 8 KiB (limitada a 136 KiB). Comprovantes compactos não contam no limite de 128 comandos completos, mas contam no limite de bytes.
- Diagnóstico separa retained, acknowledged, reservedBytes e availableBytes.

Testes de fila cobrem pressão de armazenamento, confirmação explícita, digest incorreto, repetição, expiração e incerteza. Testes MCP verificam descoberta, autenticação e coleta posterior. CI deve confirmar antes da publicação. Leitura seletiva e criação em lote são etapas posteriores.
