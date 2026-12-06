# R20-MCP-02B - Site privado Peruzini Roll20

O Worker em `site/status-worker.mjs` exp�e `POST /mcp`, com descoberta MCP e uma �nica ferramenta de leitura. O ChatGPT Sites autentica visitantes e chamadas MCP antes de encaminh�-los ao Site privado. Nenhum dado de campanha, ficha ou identidade � inclu�do na resposta.

`status_conexao` retorna o hor�rio UTC gerado a cada chamada. A extens�o permanece desconectada porque esta vers�o ainda n�o oferece um canal de pareamento. O estado n�o indica que o Chrome est� fechado ou que o Roll20 est� inacess�vel localmente. A pr�xima etapa fornece a ponte autenticada, preservando o protocolo e a extens�o existentes.

`node --test tests/site-status.test.cjs` verifica descoberta, chamada e rejei��o de ferramentas e par�metros fora do escopo. `node site/build.mjs` produz o Worker em `dist/server/index.js` para o ChatGPT Sites.

O reposit�rio p�blico cont�m apenas fonte e testes. A configura��o do projeto privado pertence ao reposit�rio de publica��o do Sites.
