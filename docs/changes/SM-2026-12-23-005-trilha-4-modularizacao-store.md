# SM-2026-12-23-005 — Trilha 4 (Parte 3): Decomposição modular de `web/src/lib/store.ts`

```text
ID: SM-2026-12-23-005
Data: 23/12/2026
Solicitante: Phedro Borges
Problema observado: `web/src/lib/store.ts` concentrava 1.134 linhas misturando contratos de estado/ações, utilitários puros de auditoria/rotas/estado vazio, camada de transporte HTTP/sincronização (`/api/crm/pulse`, `/api/crm/snapshot`, `/api/crm/mutate`, `/api/crm/command`, `/api/config`), ações de empresas/contatos/atividades e ações comerciais/pipeline/rotas/notificações.
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Trilha 4 do rebaseline `SM-2026-12-22-001` (decomposição de arquivos > 1.000 linhas em PRs de extração pura). Com este PR, encerram-se todos os arquivos monolíticos > 1.000 linhas fora do núcleo de IA (os 3 arquivos de IA permanecem intocados até o fim do desenvolvimento paralelo de IA).
Fases e dados afetados: Manutenibilidade do store de cliente (`web/src/lib/store.ts` → `web/src/lib/store-modules/*`). Nenhuma alteração de comportamento, tela, API, schema ou dado.
Opção escolhida: Extração pura em 5 módulos acíclicos sob `web/src/lib/store-modules/` (`types.ts`, `helpers.ts`, `sync.ts`, `slices-core.ts`, `slices-commercial.ts`), mantendo `web/src/lib/store.ts` como fachada/composição (78 linhas) 100% compatível com todos os imports existentes.
Plano de migration/backfill: Nenhum.
Plano de teste: `npm run typecheck && npm test && npm run lint` (incluindo `session-reset.test.ts` e toda a suíte).
Plano de rollback: Reverter o commit/PR.
Aprovador: Phedro Borges (autorizado em 23/12/2026).
```
