# Especificações e planos de execução

## Escolha o tamanho do plano pela incerteza

- Se há um caminho claro e o resultado é fácil de conferir, execute e valide.
- Se a dúvida principal é qual caminho escolher, registre o problema, as opções, o motivo da escolha e como conferir o resultado.
- Quando houver dependências, migração, mudanças em várias partes ou risco de entrega parcial, escreva critérios de aceite e ordene as etapas. Registre contexto suficiente para uma pessoa que chegou depois.

## O que registrar

- **Objetivo.** Comportamento que deve existir ao final e restrições do pedido.
- **Escopo.** Áreas e arquivos envolvidos, dependências e decisões que importam para executar.
- **Etapas.** Para cada unidade, indique o resultado esperado, o que precisa estar pronto antes e como verificar. Se houver trabalho em paralelo, defina o contrato entre as frentes e quem pode editar os arquivos compartilhados.
- **Aceite.** Defina resultados observáveis. Em um formulário de cadastro, um critério pode exigir que um e-mail inválido mostre um erro no campo, preserve os dados preenchidos e permita corrigir e reenviar.
- **Andamento.** Atualize por marco. Registre decisões novas e diferencie trabalho implementado, validado e integrado.

## Fechamento

- Releia todos os critérios e confira cada um no código ou na aplicação. Associe a evidência a um teste, a uma observação ou a um arquivo com linha.
- Se um critério estiver parcial, avance até completá-lo ou registre o bloqueio específico. Para comprovar um resultado visível ao usuário, verifique o comportamento na aplicação.
