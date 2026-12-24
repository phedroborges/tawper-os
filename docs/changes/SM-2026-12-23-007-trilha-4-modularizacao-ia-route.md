# SM-2026-12-23-007 — Trilha 4 (Parte 5): Decomposição modular de `web/src/app/api/whatsapp/ia-sessions/route.ts`

```text
ID: SM-2026-12-23-007
Data: 23/12/2026
Solicitante: Phedro Borges
Problema observado: `web/src/app/api/whatsapp/ia-sessions/route.ts` concentrava 1.020 linhas misturando tipos/mapeadores de linhas do banco, carregamento paralelo e agregação de sessões/chamadores externos, e os 7 fluxos de mutação do POST.
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Trilha 4 do rebaseline `SM-2026-12-22-001` (decomposição de arquivos > 1.000 linhas em PRs de extração pura).
Fases e dados afetados: Manutenibilidade de `web/src/app/api/whatsapp/ia-sessions/route.ts` → módulos irmãos `mappers.ts`, `loader.ts` e `actions.ts`. Nenhuma alteração de comportamento, contrato HTTP, segurança, schema ou dado.
Opção escolhida: Extração pura em 3 módulos coesos (`mappers.ts`, `loader.ts`, `actions.ts`), mantendo `route.ts` (~85 linhas) focado em autenticação, cache privado, `withAuditActor` e tratamento HTTP.
Plano de migration/backfill: Nenhum.
Plano de teste: `npm run typecheck && npm test && npm run lint` (incluindo os 31 testes de `route.test.ts`, `acoes.test.ts` e `api-idor.test.ts`).
Plano de rollback: Reverter o commit/PR.
Aprovador: Phedro Borges (autorizado em 23/12/2026).
```
