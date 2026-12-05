# R20-MCP-09A — Diagnóstico do adaptador NPC Classic

Status: diagnóstico de arquitetura concluído; inspeção DOM real dos controles NPC pendente. Não autoriza mutação, publicação, troca de ficha ou reconfiguração do pareamento.

## Evidência real anterior
Campanha 21274538, personagem -P7spuQP_rrrF95O3zxv (Polvo gigante). Leitura remota 7f149b5a-c0e6-4899-b440-0a953d381165 retornou identidade correta, atributos FOR14 DES12 CON12 INT3 SAB12 CAR5, hp_max 25, ac 11, speed vazio, class Choose, level 1 e nenhuma seção repetida de PC observada. Edições isoladas de hp, speed, ac, race, alignment retornaram preflight[0]:field_not_found; nova leitura 3e34645b-8990-46af-be85-04073142e6b5 confirmou os mesmos campos de combate e perfil. Nenhum novo registro ou alteração confirmado. O reconhecimento da ficha Classic não demonstra qual apresentação PC/NPC está ativa. Os resultados são evidência de incompatibilidade de controles, não prova do valor dos atributos NPC.

## Causa estrutural confirmada no código
- detector.js classify reconhece Classic por nomes comuns de atributos e attr_ac, inclusive campos ocultos. Não discrimina modo NPC.
- detector.js inspectDocument recolhe controles do root identificado, inclusive ocultos. O diagnóstico sheetRoots.fieldNames filtra prefixos de PC e não inclui npc_ / npcd_. O reconhecimento de campos repeating qualificados cobre spell, attack, inventory, traits, proficiencies, resource; descoberta DOM genérica por repcontainer existe, mas não garante exportação de NPC.
- exporter.js mapping limita escalares ao contrato de PC; sectionMap ignora npctrait, npcaction e outras seções NPC. Logo uma leitura bem-sucedida de campos compartilhados/ocultos não é um statblock NPC. Not-observed não significa lista vazia.
- general-write.js exige o nome exato do campo, controle elegível e identidade única; navegação de abas e flags de apresentação foi construída para PC. Não há mecanismo homologado de resolução da engrenagem/painel de edição NPC. Não substituir a validação de foco por gravação em campo oculto.
- read-selection.mjs (site e extension) limita enum a seções atuais; batch-contract.mjs e batch-contract.js só admitem anchors PC. batch-write.js groupFor não conhece NPC. Contratos genéricos de edição/linha aceitam nomes sintaticamente válidos, mas isso não habilita nem prova acesso a controles NPC.
- A trava field_not_found protegeu contra escritas não identificadas. Não contornar com tentativas de nomes às cegas, setAttrs, API Mod, console ou requisições de rede não homologadas.

## Mapa candidato de atributos documentados (não validados no DOM)
Fonte pública: https://wiki.roll20.net/D%26D_5E_by_Roll20/NPC_Attributes e https://wiki.roll20.net/D%26D_5E_by_Roll20 (NPC sheet / attribute reference).
- Modo: npc (1 ativa NPC). Não alterar o modo automaticamente.
- Identidade/tipo: npc_name, npc_type; character_name é a âncora existente, não renomear.
- Defesa: npc_ac e descrição actype/npc_actype (conferir controle real).
- Vida: hp e hp|max compartilhados; npc_hpformula; npcd_hp é representação calculada. Validar o controle de PV corrente e máximo, não presumir attr_hp_max editável.
- Movimento: npc_speed.
- Atributos: strength_base ... charisma_base e respectivos modificadores; separar input de cálculo.
- Salvamentos: npc_str_save_base etc. Perícias: npc_perception_base etc., bônus total, não incremento sobre atributo.
- Sentidos, idiomas, resistências, vulnerabilidades e imunidades: variantes npc_/npcd_ a confirmar no DOM. npc_challenge e npc_xp; não impor ND/XP ausentes no guia.
- Características: repeating_npctrait (name, description/desc a conferir).
- Ações: repeating_npcaction (name, attack_tohit, attack_target, attack_damage, attack_damagetype, campos adicionais a confirmar).
- Grupos documentados: npcreaction, npcbonusaction, npcaction-l, npcaction-m. Não assumir que estão presentes em toda ficha.
- npcd_* é representação exibida/derivada, não destino padrão de edição.

## Próxima entrega — 09B
Inspeção read-only com identificação estrita da ficha e modo NPC: lista limitada a nomes permitidos de controles, tipo de input, visibilidade, editabilidade, quantidade de candidatos, relação de painel/flag e grupos repeating/controles nativos. Sem coletar dados externos ao root identificado, segredos, tokens, cookies ou executar entradas arbitrárias. Registrar se a engrenagem/painel NPC é controlada por flag e confirmar a associação antes de revelar. Usar esses dados para definir o mapa de escrita exata, discriminador PC/NPC, regras de conflitos, leitura seletiva e lotes; preservar PC e oito ferramentas atuais. Regressão e teste de identidade/mode change obrigatórios. Não publicar nesta fase.

## Limite de evidência
A conexão de leitura de guia do navegador não estava disponível nesta sessão. O MCP 0.12.5 não exporta a inspeção estrutural NPC e o painel local existente não inclui os campos npc_ no filtro de fieldNames. Os nomes acima vêm da documentação pública, não de um dump do DOM real. Para homologação, exigir captura estrutural da ficha alvo; o diagnóstico de causa já é suficiente para evitar novos testes cegos.
