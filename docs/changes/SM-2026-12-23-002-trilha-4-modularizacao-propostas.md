# SM-2026-12-23-002 — Trilha 4 (Parte 1): Decomposição modular de `web/src/lib/proposal.ts`

```text
ID: SM-2026-12-23-002
Data: 23/12/2026
Solicitante: Phedro Borges
Problema observado: `web/src/lib/proposal.ts` concentrava 1.200 linhas misturando tipos de domínio, preparação de dados iniciais, primitivas de desenho PDF e os 9 slides comerciais + anexo ERP em uma única função de ~780 linhas.
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Trilha 4 do rebaseline `SM-2026-12-22-001` (decomposição de arquivos > 1.000 linhas em PRs de extração pura). Arquivos de IA (`IaSessionsConsole.tsx`, `ia-sessions.ts`, `ia-sessions/route.ts`) foram mantidos intocados para não conflitar com as implementações simultâneas de IA do solicitante.
Fases e dados afetados: Manutenibilidade do módulo de Propostas (`web/src/lib/proposal.ts` → `web/src/lib/proposals/*`). Nenhuma alteração de comportamento, tela, API, schema ou dado.
Opção escolhida: Extração pura em 6 módulos coesos (`model.ts`, `pdf-primitives.ts`, `slides-intro.ts`, `slides-portfolio.ts`, `slides-commercial.ts`, `pdf-builder.ts`) preservando `web/src/lib/proposal.ts` como fachada de reexportação 100% compatível.
Plano de migration/backfill: Nenhum.
Plano de teste: `npm run typecheck && npm test && npm run lint` (cobrindo integralmente `src/lib/proposal.test.ts` e toda a suíte).
Plano de rollback: Reverter o commit/PR.
Aprovador: Phedro Borges (autorizado em 23/12/2026).
```
