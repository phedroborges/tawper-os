# SM-2026-12-22-003: Otimização de código

- **ID:** SM-2026-12-22-003
- **Data:** 22/12/2026
- **Solicitante:** Phedro Borges
- **Problema observado:** trechos repetidos, código sem uso e contas refeitas várias vezes por tela.
- **Decisão anterior afetada:** nenhuma.
- **Fases e dados afetados:** só código em `web/src`. Nenhuma tela, texto, permissão, regra, rota de API, migration ou dado muda.
- **Alternativas:** dividir os arquivos grandes, paginar e virtualizar listas. São das Trilhas 2 e 4, ainda não autorizadas.
- **Opção escolhida:** remover o que não é usado, juntar repetições e calcular uma vez só.
- **Plano de migration/backfill:** não se aplica.
- **Plano de teste:** `tsc`, `eslint`, `vitest` e `build`; comparação do resultado antigo e novo de seletores, metas, contexto da IA, datas, avaliação da IA e PDF; comparação do HTML das telas em modo demonstração, com três usuários.
- **Plano de rollback:** reverter o commit.
- **Aprovador:** pendente.

O bloco do chat antigo do WhatsApp (sem acesso pela interface desde `91c05da`) foi mantido: guarda a única tela de reconexão por QR Code e depende de decisão.
