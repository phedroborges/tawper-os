# SM-2026-12-22-001 — Reconciliação do plano mestre com a Revisão 1.0 e fechamento da Fase 0

```text
ID: SM-2026-12-22-001
Data: 22/12/2026
Solicitante: Phedro Borges
Problema observado: PLANO_IMPLEMENTACAO.md mantinha a Fase 0 como EM ANDAMENTO e todas as fases F1–F14 como NÃO INICIADA, enquanto o repositório já acumulou ~55 mil linhas de TypeScript/TSX, 38 migrations aplicadas, produção com deploy automático, WhatsApp ao vivo, IA multiagente, rotas com mapa, indicadores comerciais e duas rodadas de homologação prática (SM-2026-12-20-001 e SM-2026-12-20-002). O acúmulo de entregas antecipadas via SMs isoladas preservou o histórico, mas tirou dos gates a função de indicar com clareza o que está homologado e o que possui dívida estrutural aberta.
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md (seções 9, 10, 19, 20 e 23) — reconciliação documental e operacional sem aprovação retroativa artificial de gates sem evidência.
Fases e dados afetados: Governança de F0–F14. Nenhuma alteração em código de produção, schema ou dados operacionais nesta SM.
Alternativas avaliadas:
  1. Manter o plano congelado em F0 até refazer tudo em sequência linear (descartada: desconectado da operação real já em homologação/produção).
  2. Marcar todos os gates F0–F10 como CONCLUÍDA de uma vez (descartada: violaria a seção 2.2 do plano, pois há pendências reais como CI, backup/restore testado, RLS ativa nas rotas do app, autoria em 55 pontos de escrita e saída do snapshot único).
  3. Reconciliar honestamente o plano (opção escolhida): fechar os entregáveis pendentes da F0 para aprovação do Gate G0, refletir o progresso real evidenciado em F1–F14 e vincular cada dívida técnica aberta a 3 trilhas técnicas estruturadas (Trilha 3: RLS/Autoria, Trilha 2: Snapshot/Escala, Trilha 4: Decomposição de arquivos grandes).
Opção escolhida: Rebaseline documental em Trilha 1, mantendo rigor de gate (só marca o que tem evidência verificável; pendências técnicas ficam explicitamente abertas nos gates correspondentes).
Plano de migration/backfill: Nenhum nesta SM (somente documentação, ADRs e governança).
Plano de teste: Conferência cruzada entre migrations 0001–0034, rotas de auth/Stevo, histórico de SMs/ADRs e checklists do PLANO_IMPLEMENTACAO.md; verificação de integridade de links e tabelas Markdown.
Plano de rollback: Reverter o commit desta documentação; nenhum efeito sobre banco, deploy ou operação.
Aprovador: Phedro Borges (aprovado em 22/12/2026, Gate G0 fechado).
```

---

## Matriz de realidade vs. fases do plano (linha de base em 22/12/2026)

| Fase | Estado real no código | O que já está entregue e evidenciado | Dívidas / bloqueios reais para fechar o Gate |
|---|---|---|---|
| **F0 — Produto e riscos** | Pronta para aceite (`EM VALIDAÇÃO`) | Especificação funcional, funis/etapas, matriz de acesso, `ADR-001`, `ADR-002`, `ADR-003` (capacidades/limites), `ADR-004`–`ADR-007`, `DICIONARIO.md` até 0034, política LGPD inicial e decisões da seção 20 fechadas. | Revisão e assinatura formal do **Gate G0** por Phedro Borges. |
| **F1 — Fundação de engenharia** | Parcialmente entregue | Next.js 16 + Supabase, 38 migrations versionadas, scripts `lint`/`typecheck`/`test`/`build`/`db:push`, Vitest (298 testes registrados na `SM-2026-12-20-002`), `Dockerfile`, `/api/health`, deploy automático. | Criar pipeline de CI (`.github/workflows/`), executar ensaio real de backup/restore, auditar segredos e formalizar ambientes separados (homologação vs. produção). |
| **F2 — Banco e modelo canônico** | Majoritariamente entregue | 38 migrations aplicadas cobrindo CRM, execução, comercial, comunicação, governança, rotas, conta foco, orçamento RCA, visitas e IA; testes em PostgreSQL local (`test-crm-postgres.sh`). | Atualizar diagrama ERD do banco, revisar planos de query/índices para listas paginadas e validar aderência integral ao `DICIONARIO.md` atualizado. |
| **F3 — Auth e segurança** | Parcialmente entregue | Login por Supabase Auth + Google OAuth, cookie HMAC `tawper_session`, revalidação de membro ativo/papel em `withSession`, impersonação bloqueada (`/api/auth/switch`), `crm-scope.ts`, RLS escrita em `0008_rls.sql`. | **Trilha 3:** ativar RLS como 2ª linha de defesa nas operações do app (hoje 73 chamadas de produção a `getSupabaseAdmin()`), eliminar `"Sistema"` em ~55 pontos de auditoria e rodar suíte automatizada RLS allow/deny + IDOR/BOLA. |
| **F4 — Núcleo transacional** | Parcialmente entregue | Comandos críticos já atômicos com `app.crm_begin` (rotas, conclusão + próximo passo, avanço de etapa, cobrança/notificações, arquivamento com encerramento de tarefas — ver `ADR-007` e `SM-2026-12-20-001/002`). | **Trilha 3:** convergir o restante das mutações de `supabase-js` para a camada transacional única com contexto de autor e idempotência. |
| **F5 — Interface real** | Entregue com dívida de escala | Todas as telas principais ligadas ao banco real (Meu Dia, Carteira, Empresa 360°, Funis, Propostas, Rotas, Gestão, Painel, Metas, Auditoria, Ajuda) e homologadas em desktop e 375 px. | **Trilha 2:** sair do snapshot completo (`/api/crm/snapshot`, ~750 KB, polling 15s, ~20 mil nós DOM na Carteira) para leituras fatiadas/paginadas e Zustand só para UI; adicionar testes E2E automatizados. |
| **F6 — Migração piloto** | Escopo alterado | Decisão de 10/10/2026 de iniciar sem migração do Moskit; posteriormente criado importador validado de vendas com conferência (`SM-2026-12-18-001`). | Formalizar ajuste de escopo do Gate G6 para cobrir a qualidade das importações reais de clientes/vendas. |
| **F7 — WhatsApp não oficial** | Operando em camada temporária | Stevo (instância única, multiatendente) em uso com texto, mídia (até 16 MB + ffmpeg OGG/Opus), exclusão/revogação, fila/carteira e confirmações de visita (`ADR-003`, `ADR-006`). | Migrar das tabelas temporárias `whatsapp_live_*` para o modelo canônico (`conversations`/`messages`) atrás de adaptador `WhatsAppProvider` + feature flag por número + outbox dedicada. |
| **F8 — Automações** | Parcialmente entregue | Confirmações de visita com agendador (`SKIP LOCKED`), cobranças/notificações no sino (`server/nudges.ts`), lembretes diários prontos (desligados por padrão por risco de bloqueio na API não oficial). | Escalonamento configurável ao gestor, resumos semanais, testes temporais completos e religamento seguro dos lembretes após API oficial. |
| **F9 — Dashboard e gestão** | Entregue com pendência de reconciliação | Painel operacional, drill-down, Modo TV, Metas com mês de início, orçamento RCA (só gestor) e indicadores CAC/ROI/LTV (`SM-2026-12-18-001`). | Reconciliação formal de fórmulas/consultas de referência e migração das agregações pesadas para consultas no servidor (Trilha 2). |
| **F10 — UAT e corte** | Em homologação prática | Duas rodadas completas de homologação prática registradas (`SM-2026-12-20-001` e `SM-2026-12-20-002`, 298 testes passando). | Runbook de incidentes, teste formal de rollback/restore e fechamento dos gates anteriores (`G1`–`G9`). |
| **F11 — Piloto e estabilização** | Não formalizada | Produção ativa com ~456 empresas e ~1.369 atividades (conforme `SM-2026-12-20-002`). | Estabilização medida de 30 dias com métricas de observabilidade, alertas e zero P0/P1. |
| **F12 — WhatsApp oficial** | Não iniciada | Planejada na Fase 2 operacional (`docs/fase-2.md`). | Conta Meta Business verificada, templates aprovados e adaptador `MetaCloudWhatsAppProvider`. |
| **F13 — IA assistiva** | Fundação antecipada (`ADR-004`/`005`) | 14 agentes registrados, RAG híbrido, agente interno de WhatsApp com confirmação explícita e controle de contexto (< 100k chars). | Conjunto de avaliação anonimizado, métricas de qualidade/custo e monitoramento de quota OpenAI (hoje sujeita a `insufficient_quota`). |
| **F14 — Gestão avançada** | Parcialmente antecipada | Rotas + Google Maps, Modo TV e CAC/ROI/LTV iniciais entregues via `SM-2026-12-18-001`. | Fontes oficiais de margem/custos, integração direta WinThor e Google Places API (`docs/fase-2.md`). |

---

## Trilhas técnicas vinculadas após esta reconciliação

1. **Trilha 1 (esta SM):** fechar F0 / Gate G0 e alinhar o plano mestre à realidade.
2. **Trilha 3 (próxima):** unificar escrita transacional (`app.crm_begin`), fechar autoria de auditoria nos ~55 pontos `"Sistema"`, ativar RLS como 2ª linha de defesa (`ADR-002`) e cobrir com testes negativos/IDOR.
3. **Trilha 2:** substituir gradualmente `/api/crm/snapshot` + polling de 15s por virtualização da Carteira, leituras sob demanda, paginação por cursor e Zustand restrito a estado de UI.
4. **Trilha 4:** decompor arquivos acima de 1.000 linhas (`store.ts`, bloco `IaSessions*`, bloco `propostas`/`proposal.ts`) em PRs de extração pura protegidos pela suíte Vitest.
