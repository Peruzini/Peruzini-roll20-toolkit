# R20-MCP-02A — Infraestrutura e decisão de hospedagem

Data: 2026-12-04.

## Resultado
- ChatGPT Sites: documentação oficial confirma disponibilidade no Plus e hospedagem incluída, sujeita aos limites de uso. Criação/edição consome a franquia Codex. Um Site com MCP publicado pode provisionar seu plugin privado.
- A ferramenta Sites não está disponível nesta sessão. A disponibilidade efetiva para a conta deve ser confirmada pelo seletor @Sites e pela criação do Site em uma superfície compatível.
- Vercel: acesso autenticado à equipe e listagem de sete projetos confirmados. Nenhum projeto Roll20 existente foi localizado nessa listagem. Plano, franquia restante e armazenamento não foram confirmados pelo conector.
- Vercel suporta MCP e funções HTTP. Porém hospedar um MCP externo não elimina as restrições de conexão MCP convencional na versão web do ChatGPT Plus.
- Não foi provisionado nenhum recurso, implantado servidor, criado plugin, contratado serviço ou alterado projeto existente nesta etapa.

## Decisão
Usar o ChatGPT Sites como ponto de entrada MCP nativo e, se seu backend suportar a fila autenticada e comunicação externa necessárias, hospedar a ponte no próprio Site. Vercel é alternativa de ponte HTTPS, não requisito inicial. Não reutilizar credenciais, banco de dados ou endpoints de outros projetos. Caso Vercel seja necessário, usar projeto separado e conferir limites/custos antes de provisionar.

## Primeiro teste
Criar Site privado Peruzini Roll20, com ferramenta MCP read-only de status que retorne o estado real do serviço e da extensão (desconectada até pareamento), sem dados de campanha, credenciais ou escrita. Publicar com acesso privado, instalar o plugin canônico gerado e verificar chamada real em chat. Não declarar integração Roll20 operacional sem consulta real à extensão. Depois implementar a ponte autenticada e pareamento revogável.

## Referências oficiais
- https://help.openai.com/pt-br/articles/20001339-creating-and-using-chatgpt-sites
- https://help.openai.com/pt-br/articles/20001547-hosting-a-plugin-with-chatgpt-sites
- https://help.openai.com/pt-br/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://vercel.com/docs/mcp/deploy-mcp-servers-to-vercel
- https://vercel.com/docs/limits
