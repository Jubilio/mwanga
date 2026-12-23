# Verificação no navegador com Playwright

## Prepare o cenário

- Confira os scripts, a configuração e as instruções do projeto. Use o comando de teste existente, que pode preparar URL, navegador, autenticação e dados.
- Confirme a URL e a conta de teste. Se o fluxo criar, editar ou excluir dados, use desenvolvimento ou teste com registros próprios para a validação.
- Use o login e as fixtures do projeto. Trate arquivos de estado autenticado como credenciais e mantenha-os fora do repositório. [Documentação do Playwright sobre autenticação](https://playwright.dev/docs/auth)

## Verifique como o usuário faria

- Para um bug, tente observar o problema primeiro e repita os mesmos passos depois do ajuste. Para um recurso novo, percorra a entrada, a ação e o resultado esperado.
- Use seletores por papel e nome acessível quando fizer sentido. Espere por um resultado observável, como um alerta, uma URL ou um botão habilitado. Por exemplo, depois de salvar, confira a mensagem de sucesso e reabra o item para verificar se a mudança persistiu. [Boas práticas do Playwright](https://playwright.dev/docs/best-practices)
- Para mudanças de layout, confira os tamanhos de tela relevantes. Para um ajuste visual pontual, escolha uma verificação proporcional ao impacto. Capture só a região que ajuda a demonstrar o resultado.
- Em falhas, examine mensagens do navegador, requisições que falharam e o trace, se disponível. Use esses sinais para decidir o que testar em seguida. [Documentação do Playwright sobre Trace Viewer](https://playwright.dev/docs/trace-viewer)

Registre a URL ou o ambiente, o fluxo exercitado e o desfecho. Se o navegador estiver indisponível, informe que a verificação ficou limitada aos checks que rodaram.
