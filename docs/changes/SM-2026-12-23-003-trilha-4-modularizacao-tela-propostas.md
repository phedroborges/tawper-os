# SM-2026-12-23-003 — Trilha 4 (Parte 2): Decomposição modular de `web/src/app/(app)/propostas/page.tsx`

```text
ID: SM-2026-12-23-003
Data: 23/12/2026
Solicitante: Phedro Borges
Problema observado: `web/src/app/(app)/propostas/page.tsx` concentrava 1.361 linhas misturando carregamento de assets de PDF em canvas, utilitários de nome de arquivo/opções, estado do assistente em 3 passos, seleção de cliente, formulário de orçamento ERP + condições comerciais, palco de apresentação HTML e modal de pré-visualização de PDF.
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Trilha 4 do rebaseline `SM-2026-12-22-001` (decomposição de arquivos > 1.000 linhas em PRs de extração pura). Arquivos de IA (`IaSessionsConsole.tsx`, `ia-sessions.ts`, `ia-sessions/route.ts`) permanecem intocados para não conflitar com as implementações simultâneas de IA do solicitante.
Fases e dados afetados: Manutenibilidade da tela de Propostas (`web/src/app/(app)/propostas/page.tsx` → `web/src/app/(app)/propostas/_components/*`). Nenhuma alteração de comportamento, API, schema ou dado.
Opção escolhida: Extração pura em 6 módulos coesos em pasta privada do App Router (`_components/assets.ts`, `_components/ProposalStepper.tsx`, `_components/ClientSelectStep.tsx`, `_components/ErpBudgetCard.tsx`, `_components/ProposalConfigStep.tsx` e `_components/PresentationStep.tsx`) com testes unitários dedicados para os utilitários puros (`_components/assets.test.ts`), reduzindo `page.tsx` de 1.361 para 647 linhas como orquestrador de estado e ações.
Plano de migration/backfill: Nenhum.
Plano de teste: `npm run typecheck && npm test && npm run lint` (incluindo os novos testes em `assets.test.ts` e toda a suíte).
Plano de rollback: Reverter o commit/PR.
Aprovador: Phedro Borges (autorizado em 23/12/2026).
```
