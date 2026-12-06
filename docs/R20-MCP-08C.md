# R20-MCP-08C — Leitura seletiva

O comando solicitar_leitura_ficha mantém os IDs obrigatórios e aceita selection opcional. Sem selection, o contrato integral permanece inalterado.

Exemplos do objeto selection:
- {"section":"spell-2","fields":["spellname","spellprepared"]} — nomes e preparo do segundo nível.
- {"section":"spell-2","rowId":"-id","fields":["spellname","spelldescription"]} — uma linha existente.
- {"section":"inventory","fields":["itemname","itemcount"]} — inventário.
- {"section":"abilities","fields":["wisdom","wisdom_mod"]} — seção escalar.

Seções escalares: profile, abilities, combat, skills, savingThrows, currency, spellcasting, personality, biography, notes. Seções repetidas: attack, inventory, traits, proficiencies, resource, spell, spell-cantrip, spell-1 a spell-9. Uma seção por comando; rowId somente em seção repetida; até 40 nomes de campos únicos. Campos escalares fora do mapeamento não são exportados. Campos fora do escopo não têm seus valores lidos pelo detector (a identificação estrutural continua global); o exportador aplica defesa adicional. A cobertura inclui selection e mantém status partial. Seções omitidas não foram solicitadas; not-observed não significa lista vazia confirmada. O servidor rejeita resposta fora do escopo, inclusive de extensão desatualizada.

Preservados: alvo exato, checagens antes/depois, autorização remota, leitura integral, fila e receipt do 08B. Mantido o teto de 128 KiB e reserva de leitura de 136 KiB, pois um filtro ainda pode selecionar um campo longo ou muitas linhas. A redução real ocorre no payload armazenado e transmitido.

A versão empacotada da extensão passa a 0.12.3. Requer publicar servidor e atualizar extensão para usar selection; leitura integral continua compatível. Sem implantação ou alterações em fichas reais nesta etapa. Os testes cobrem seleção, identidade, ausência de dados, conflitos, limites e rejeição de respostas fora do escopo.
