# Instruções globais para agentes de código

## Entenda o pedido e o projeto

- Leia as instruções da raiz e das pastas que vier a alterar. Localize o código, os testes e os comandos já usados pelo projeto antes de decidir como mudar.
- Resolva o problema atual com a solução mais simples que preserve o comportamento esperado. Reaproveite o que existe. Acrescente dependências, abstrações e configurações quando houver uma necessidade concreta.
- Quando for tomar uma decisão de arquitetura ou integrar uma ferramenta, comece pelas referências do projeto, pela documentação oficial e pelo código upstream quando relevante. Registre as fontes e explique divergências que afetem a decisão.

## Trabalhe no ritmo da tarefa

- Em ajustes pontuais, faça a mudança, rode checagens focadas e deixe o resultado pronto para conferência. Informe se a mudança está sem commit ou ainda precisa ser integrada.
- Em tarefas com várias etapas, registre o objetivo, as decisões, o andamento e a validação em um plano na documentação do projeto. Atualize o registro a cada marco para que outra sessão consiga continuar.
- Resolva escolhas rotineiras e reversíveis. Quando uma decisão importante depender do usuário, apresente opções concretas e indique qual recomenda e por quê. Em brainstorms, ofereça pelo menos três caminhos com vantagens e desvantagens.
- Preserve o trabalho existente. Se encontrar um problema fora do escopo, corrija-o quando bloquear a entrega e a correção for pequena e segura. Se exigir mudança relevante ou configuração compartilhada, reúna as evidências e peça orientação.

## Valide e entregue

- Use os comandos, as configurações e as exclusões oficiais do projeto. Em ajustes pequenos, valide o comportamento afetado. No fechamento, execute as checagens obrigatórias do repositório e repita as que forem afetadas por correções posteriores.
- Use desenvolvimento ou teste para qualquer validação que grave dados. Em produção, limite testes e verificações a operações de leitura. Confirme o ambiente antes de executar scripts que possam escrever.
- Use o mecanismo de segredos adotado pelo projeto. Mantenha credenciais fora do Git, de logs, de exemplos e de artefatos de teste compartilhados.
- Confira o estado do Git antes de editar e de fazer commit. Isole frentes independentes quando necessário. Obtenha autorização explícita para ações destrutivas, deploy e publicação. Fazer push para a branch de trabalho não precisa de autorização.
- Quando o escopo incluir o fechamento, valide, faça os commits, integre localmente na branch definida pelo projeto e limpe os recursos temporários que você criou.
- Entregue um resumo do que mudou, das verificações realizadas e das pendências. Quando houver integração ou publicação, informe a branch ou o ambiente e o que foi verificado ali.

## Guias sob demanda

Antes de executar uma atividade abaixo, leia apenas o guia correspondente. Se a tarefa envolver mais de uma atividade, consulte cada guia quando chegar à etapa. Os caminhos são relativos à pasta deste `AGENTS.md`.

| Quando | Guia |
| --- | --- |
| Criar, corrigir ou alterar software | `guias/desenvolvimento.md` |
| Elaborar uma especificação, um plano ou um lote de melhorias | `guias/planos.md` |
| Escrever ou revisar texto visível de interface | `guias/interface-copy.md` |
| Criar, integrar ou remover uma worktree | `guias/worktrees.md` |
| Preparar um commit, especialmente em checkout compartilhado | `guias/git-shared-tree.md` |
| Rodar Playwright ou verificar um fluxo no navegador | `guias/playwright.md` |
| Iniciar ou reutilizar um servidor, contêiner ou runner local | `guias/servers.md` |
