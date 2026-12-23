# SM-2026-12-23-004: corrige a proteção de troca de responsável (migration 0036)

- **ID:** SM-2026-12-23-004
- **Data:** 23/12/2026
- **Solicitante:** Phedro Borges
- **Problema observado:** ao testar a 0036 no banco local, antes de aplicar na produção, um vendedor autenticado conseguiu passar o próprio cliente para outro vendedor. A função do gatilho é `security definer`, então `current_user` nunca é `authenticated` e a checagem não acontece. A regra antiga (0008) barrava isso; a 0036 sozinha pioraria.
- **Decisão anterior afetada:** SM-2026-12-22-003. O objetivo dela é mantido.
- **Fases e dados afetados:** regras do banco para `companies`. Nenhum dado muda.
- **Opção escolhida:** migration `20261223170000_0039_corrige_protecao_responsavel.sql`, que muda a função para `security invoker`. A 0036 não é editada.
- **Plano de migration/backfill:** aplicar 0036 e 0039 na mesma transação. A 0036 não deve ir sozinha para a produção.
- **Plano de teste:** `rls-matrix.test.ts` com as duas migrations e o caso novo (4b). No banco local: vendedor barrado; vendedor edita observação; gestora e servidor transferem.
- **Plano de rollback:** voltar as funções e policies para as definições da 0008/0027.
- **Aplicação:** 0036 e 0039 aplicadas juntas na produção em 23/12/2026. Carteira visível por pessoa comparada antes e depois: só mudou a de Murilo Louis (administrador), de 97 para 456 clientes.
- **Aprovador:** Phedro Borges (autorizado em 23/12/2026).
