# Trabalhar com Git worktrees

Uma worktree é outro diretório de trabalho ligado ao mesmo repositório Git. Ela permite manter mudanças e branches em diretórios distintos. [Documentação do Git sobre worktrees](https://git-scm.com/docs/git-worktree)

## Antes de criar

- Confira o estado do checkout atual e as worktrees existentes com `git status` e `git worktree list`. Reuse uma worktree adequada para a mesma tarefa.
- Identifique a branch de base e a de integração pelo fluxo do projeto. Use uma worktree quando precisar isolar mudanças concorrentes ou preservar um checkout que já tem alterações.
- Liste as áreas que cada frente vai tocar. Planeje em sequência etapas que disputam os mesmos arquivos, o mesmo banco ou um contrato ainda em mudança.
- Verifique também estado compartilhado, como portas, bancos, serviços e caches. Dê a cada execução o isolamento de que ela precisa.

## Exemplo de criação

No exemplo, a branch de base é `main` e a nova worktree fica em uma pasta irmã do repositório. Substitua os nomes conforme o projeto.

```sh
git worktree list
git worktree add -b ajuste/formulario ../meu-projeto-formulario main
```

## Integração e limpeza

- Faça as edições e os testes dentro da worktree. Use os scripts e o ambiente definidos pelo projeto.
- Antes de integrar, confira a branch de destino e o estado do checkout que vai receber a mudança. Se a base avançou, atualize sua branch conforme o fluxo do projeto, revise o resultado e repita as checagens afetadas.
- Depois da integração, confira se o commit está na branch esperada. Saia da pasta da worktree e remova-a pelo Git quando estiver limpa e o trabalho estiver preservado. Se o Git recusar a remoção, investigue o estado antes de qualquer ação adicional.
