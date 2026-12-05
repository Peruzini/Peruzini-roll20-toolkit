# R20-MCP-08D — Criação e preenchimento em lote

Nova ferramenta MCP: criar_registros_em_lote. Usa campaignId, characterId e rows. Exemplo de rows:
[{"section":"spell-2","fields":{"spellname":"Aid","spelldescription":"Descrição","spellprepared":false}},{"section":"inventory","fields":{"itemname":"Rope"}}].

Seções: spell-cantrip, spell-1 a spell-9 (spellname), inventory (itemname), attack (atkname), traits e proficiencies (name). Até 3 registros por comando, 20 campos por registro, 32 KiB UTF-8 no lote. Janela de 120 segundos compartilhada. Sem scripts, seletores arbitrários ou campos sensíveis. A execução requer o mesmo alvo e a mesma sessão de escrita local. Utiliza entrada nativa do motor anterior; não chama ferramentas MCP internas nem cria novas entradas de fila por linha. A reserva para retorno compacto é 8 KiB.

Fluxo por registro: leitura seletiva dos nomes; bloqueio de nomes ambíguos ou linha vazia existente; ignora nome igual (normalização NFKC, espaços e caixa) sem sobrescrever; compara IDs observados com IDs nativos da seção antes do clique; cria exatamente uma linha; lê valores iniciais; edita com precondições; relê os campos. O filtro não prova ausência por si só. Conflitos de campo interrompem, sem inventar valores. Não há rollback automático nem replay.

Resultado por índice e seção: filled, skipped_existing, blocked (sem mutação naquela linha), uncertain (pode ter criado/alterado, com rowId se conhecido), not_attempted. outcome complete/partial e mutationPossible informam a execução; status externo ok indica envelope válido, não sucesso integral. persistenceConfirmed permanece false. A coleta usa obter_resultado_escrita e receipt do 08B; consultar antes de confirmar consumo. Não repetir lote parcial sem releitura, especialmente se existe linha vazia conhecida. A deduplicação avançada e recuperação de aliases ficarão em 08E.

Versão empacotada 0.12.4; exige atualização conjunta do servidor e extensão. Nenhuma implantação ou edição de ficha real nesta etapa. Testes sintéticos cobrem contratos, execução mista, duplicados simples, sessão, conflitos, falhas e interrupção. A janela e o tamanho do lote precisam de homologação real posterior.
