# R20-MCP-08F — Homologação integrada 0.12.5

Escopo: validação sintética por GitHub Actions, sem alteração de produção ou fichas reais. Integração real do código de servidor MCP, cliente HTTP, pump/outbox, leitura seletiva, exportador, motor de lote, contratos, confirmação e store D1 sobre SQLite em memória. O adaptador de entrada nativa do Chrome é simulado: não demonstra foco, desempenho real ou persistência do Roll20.

Cenários:
1. Pareamento, leitura completa versus seletiva, alias bilíngue, criação e recuperação no mesmo lote. Perda da resposta após aceitação no servidor, consumo e reenvio idêntico sem nova execução.
2. Falha de preenchimento com linha já criada, perda da entrega antes da aceitação, outbox recuperado, resultado incerto, releitura e recuperação no mesmo rowId. Nenhuma repetição da criação.
3. Carga de 150 snapshots de 120 KB, mesma janela de retenção, confirmação explícita, medição de bytes acumulados, pico e estado final. SQLite em memória usa as mesmas transações CAS do adaptador D1. Não é benchmark de latência de produção nem teste do rate limit HTTP em carga.
4. Regressão de todos os testes existentes, incluindo contrato, pareamento, seleção, edição nativa simulada, segurança e empacotamento.

Evidência: logs dos testes com marcadores 08F_PAYLOAD, 08F_FLOW e 08F_LOAD. A publicação e homologação no Chrome/Roll20 continuam pendentes. Não alterar o servidor privado antes de aprovação do CI.
