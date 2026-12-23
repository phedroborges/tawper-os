# SM-2026-12-23-006 — Trilha 4 (Parte 4): Decomposição modular de `web/src/lib/ia-sessions.ts`

```text
ID: SM-2026-12-23-006
Data: 23/12/2026
Solicitante: Phedro Borges
Problema observado: `web/src/lib/ia-sessions.ts` concentrava 1.184 linhas misturando contratos/tipos de atendimento IA, regras de avaliação de qualidade de pedido e IA Avaliadora, classificação/sumarização de sessões e geradores de dados de demonstração.
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Trilha 4 do rebaseline `SM-2026-12-22-001` (decomposição de arquivos > 1.000 linhas em PRs de extração pura), retomada nos arquivos de IA após a conclusão dos PRs de IA anteriores (0 PRs abertos em conflito).
Fases e dados afetados: Manutenibilidade de `web/src/lib/ia-sessions.ts` → `web/src/lib/ia-sessions-modules/*`. Nenhuma alteração de comportamento, tela, API, schema ou dado.
Opção escolhida: Extração pura em 4 módulos coesos (`types.ts`, `evaluation.ts`, `summary.ts`, `demo.ts`) mantendo `web/src/lib/ia-sessions.ts` como fachada de reexportação 100% compatível.
Plano de migration/backfill: Nenhum.
Plano de teste: `npm run typecheck && npm test && npm run lint`.
Plano de rollback: Reverter o commit/PR.
Aprovador: Phedro Borges (autorizado em 23/12/2026).
```
