# Git em um checkout compartilhado

Leia este guia antes de preparar ou criar um commit quando outras pessoas ou sessões possam estar mexendo no checkout.

1. Inspecione `git status --short`, `git diff` e `git diff --cached`. Identifique tanto as mudanças no diretório quanto as que já estão preparadas para commit.
2. Prepare os caminhos que pertencem à sua unidade de trabalho. Se um arquivo mistura edições suas e de outra pessoa, selecione seus trechos com `git add -p -- caminho/do/arquivo`. [Documentação do Git sobre staging interativo](https://git-scm.com/docs/git-add)
3. Revise `git diff --cached` imediatamente antes do commit. Confirme que o conteúdo preparado corresponde ao trabalho e inclui os arquivos novos de que ele depende. O teste pode passar usando um arquivo que ficou de fora do commit.
4. Se o índice já tiver mudanças de outra pessoa e você não conseguir preparar um commit isolado com segurança, coordene o commit ou use um checkout isolado. Preserve as alterações e o que já foi preparado.
5. Depois do commit, inspecione `git show HEAD` e `git status --short` para ver o que entrou e o que ficou no diretório.

Evite stash geral, reset destrutivo ou reescrita de histórico em checkout compartilhado. Se o Git indicar que outra operação está em andamento, aguarde e confira o estado antes de tentar novamente.
