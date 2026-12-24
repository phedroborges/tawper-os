# SM-2026-12-23-008 — Trilha 4 (Parte 6): Decomposição modular de `web/src/components/chat/IaSessionsConsole.tsx`

```text
ID: SM-2026-12-23-008
Data: 23/12/2026
Solicitante: Phedro Borges
Problema observado: `web/src/components/chat/IaSessionsConsole.tsx` concentrava 1.480 linhas misturando estado/ações do console, formatadores/componentes auxiliares, grade de atendimentos da equipe, gestão da lista de acesso e contatos externos, treinamento/qualidade de pedidos e modal de auditoria de conversa e turnos — sendo o último arquivo acima de 1.000 linhas no repositório.
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Trilha 4 do rebaseline `SM-2026-12-22-001` (decomposição de todos os arquivos > 1.000 linhas em PRs de extração pura).
Fases e dados afetados: Manutenibilidade de `web/src/components/chat/IaSessionsConsole.tsx` → 5 módulos coesos em `web/src/components/chat/ia-sessions/` (`shared.tsx`, `SessionsGridTab.tsx`, `AccessAndExternalTab.tsx`, `TrainingAndQualityTab.tsx`, `SessionAuditModal.tsx`). Nenhuma alteração de comportamento visual, contrato HTTP, segurança, modo escuro, schema ou dado.
Opção escolhida: Extração pura dos blocos de apresentação e utilitários locais em `web/src/components/chat/ia-sessions/`, mantendo `IaSessionsConsole.tsx` como orquestrador enxuto (~370 linhas) com exportação idêntica.
Plano de migration/backfill: Nenhum.
Plano de teste: `npm run typecheck && npm test && npm run lint` (incluindo `dark-mode.test.ts` em todos os novos `.tsx`) + conferência de que restam 0 arquivos acima de 1.000 linhas em `web/src/`.
Plano de rollback: Reverter o commit/PR.
Aprovador: Phedro Borges (autorizado em 23/12/2026).
```
