# Desenvolvimento de software

## Antes de editar

- Localize a entrada real do recurso, de onde vêm os dados, quem chama o código e quais testes já cobrem o comportamento. Use os exemplos e decisões existentes como ponto de partida.
- Para corrigir um bug, tente reproduzi-lo antes. Prefira um teste de regressão quando ele capturar a falha com clareza. Se a reprodução for manual, anote os passos, o resultado atual e o resultado esperado.

## Durante a implementação

- Trabalhe em incrementos pequenos. Preserve contratos, compatibilidade com dados existentes e comportamentos dos quais outros fluxos dependem.
- Cubra os casos que a mudança pode afetar. Por exemplo, se um formulário ganha envio assíncrono, confira sucesso, falha e clique repetido. Se uma rotina passa a reprocessar registros, confira o efeito de executá-la duas vezes.
- Se tocar em permissões ou integridade de dados, verifique essas condições desde a primeira mudança relevante. Inclua um caso em que a operação deve ser recusada ou em que uma falha parcial deve ser recuperável.
- Para uma mudança de maior risco, derive casos de teste a partir dos requisitos antes de olhar a solução pronta. Quando houver revisão independente disponível, forneça os exemplos e contratos públicos e peça que o revisor procure casos que a implementação possa ter deixado de fora.

## Antes de concluir

- Rode os testes relevantes, confira o diff e verifique o recurso pelo ponto de entrada habitual. Atualize testes existentes somente quando a expectativa anterior estava errada ou o pedido mudou o comportamento.
- Para a entrega, use evidências que alguém possa repetir, como o nome do teste, o comando executado ou os passos de reprodução no aplicativo.
