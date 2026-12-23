# Servidores e processos locais

- Confira se o serviço necessário já está rodando. Valide URL, porta e ambiente antes de reutilizá-lo. Para um arquivo HTML que funciona quando aberto diretamente, abra-o como arquivo.
- Quando precisar iniciar um processo, use o comando do projeto. Se houver outros serviços ou trabalhos em paralelo, confira se o banco, a porta e os diretórios temporários podem ser compartilhados com segurança.
- Confirme que o serviço esperado ficou pronto antes de rodar os testes. Separe falhas de inicialização de falhas da aplicação conferindo a primeira mensagem relevante no log.
- Anote o que você iniciou e encerre esses processos quando terminar. Preserve serviços que já estavam rodando antes de você começar.
