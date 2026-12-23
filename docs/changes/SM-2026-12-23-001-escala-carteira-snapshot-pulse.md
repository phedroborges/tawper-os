# SM-2026-12-23-001 — Trilha 2: Performance da Carteira, snapshot enxuto e pulso leve de sincronização

```text
ID: SM-2026-12-23-001
Data: 23/12/2026
Solicitante: Phedro Borges
Problema observado: Na rodada 2 de homologação (SM-2026-12-20-002), com 528 empresas:
  1. A Carteira desenhava todas as linhas no DOM de uma vez (~20 mil nós) e executava `inSupport` por linha.
  2. `CrmSync` chamava `GET /api/crm/snapshot` a cada 15 s por aba aberta; como `SNAPSHOT_TTL_MS` era de apenas 5 s, toda checagem de 15 s disparava 23 consultas no banco e remontava ~750 KB de JSON apenas para responder `304`.
  3. `loadDealDetailRows` trazia 800 linhas de `audit_events` com `SELECT *` em todo snapshot, mesmo com `/auditoria` já usando consulta paginada por cursor (`/api/auditoria`).
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Fase 1 segue `EM ANDAMENTO`; esta SM autoriza a entrega incremental da Trilha 2 (escala de F5/F9) sem alterar schema de banco nem fechar gates antecipadamente.
Fases e dados afetados: F5 (Carteira e sync do front) e camada de leitura em `web/src/server/crm.ts`. Nenhuma migration ou alteração de dados no banco.
Alternativas avaliadas:
  1. Reescrever todas as telas para Server Components + paginação de API num único pacote grande (descartada nesta etapa: alto risco de regressão em 15+ telas).
  2. Estratégia incremental (*strangler fig*, opção escolhida): (a) renderização progressiva/virtualizada na Carteira (50 itens iniciais + `IntersectionObserver` + `content-visibility: auto` + pré-indexação de suporte), (b) projeções explícitas e redução de `audit_events` no snapshot para 150 linhas recentes, (c) endpoint leve `GET /api/crm/pulse` (~150 bytes) substituindo o polling de snapshot completo a cada 15 s.
Opção escolhida: Opção 2.
Plano de migration/backfill: Nenhum.
Plano de teste:
  - Testes unitários de `window-slice.ts` (paginação progressiva, reset ao mudar filtros/ordenação, limites).
  - Testes unitários de `/api/crm/pulse` e `syncIfChanged` (304/sem mudança não dispara `/api/crm/snapshot`; mudança de `rev` dispara `refreshCrm`; sessão inválida retorna 401 e redireciona).
  - Suíte completa `npm run typecheck && npm test && npm run lint`.
Plano de rollback: Reverter o commit/PR; nenhuma tabela ou contrato externo muda.
Aprovador: Phedro Borges (autorizado em 23/12/2026).
```
