# Dicionário de Dados — Tawper OS

> **Referência:** especificação funcional em `docs/adr/talper-especificacao-fluxos.md` e schema versionado em `supabase/migrations/` (conferido contra o SQL das 38 migrations até `0034`, em **22/12/2026**).
>
> **Convenções globais:**
> - Chaves primárias internas: `uuid` gerado pelo banco (nunca ID de fornecedor externo).
> - Isolamento multi-tenant: `organization_id` (`uuid`, obrigatório) em toda tabela de negócio.
> - Datas e horários: `timestamptz` em UTC no banco; exibição em `America/Sao_Paulo`.
> - Valores monetários: `numeric(14,2)` exato (nunca `float`).
> - Telefones: `phone_e164` (`+55...`) e `whatsapp_e164` (`55` + DDD + celular, somente dígitos, migration `0011`).
> - Exclusão comercial: lógica (`status = 'archived'` com motivo; duplicidade usa `status = 'merged'`).

---

## 1. Identidade, organização e acesso (`0001`, `0025`, `0026`, `0027`)

| Tabela | Colunas | Tipo | Obrigatório | Origem | Responsável | Observação |
|---|---|---|---|---|---|---|
| `organizations` | `id`, `name`, `slug`, `code_prefix`, `company_seq`, `quote_seq`, `timezone`, `currency` | `uuid`, `text`, `int`, `char(3)` | Sim | Seed inicial / Admin | Administrador | Organização dona dos dados |
| `organizations` | `settings` | `jsonb` | Não | Painel Configurações | Administrador | Regras de etapas, metas, classes A/B/C, lembretes |
| `profiles` | `id`, `email`, `full_name`, `short_name`, `title`, `phone_e164`, `avatar_color`, `is_active` | `uuid`, `citext`/`text`, `boolean` | `id`, `email`, `full_name`, `is_active` sim | Supabase Auth / Equipe | Administrador / Usuário | Perfil operacional do usuário |
| `profiles` | `avatar_url` | `text` | Não | Minha Conta / Google OAuth | Usuário | Migration `0025` (Data URL 256×256 ou HTTPS) |
| `profiles` | `dashboard_layout` | `jsonb` | Não | Painel / Metas | Usuário | Migration `0026` (ordem dos widgets) |
| `memberships` | `organization_id`, `profile_id`, `role`, `is_active` | `uuid`, `user_role`, `boolean` | Sim | Painel Equipe | Administrador | `role`: `admin`, `gestor`, `vendedor`, `representante` |
| `memberships` | `is_admin` | `boolean` | Sim (default `false`) | Painel Equipe | Administrador | Migration `0027` — permissão admin independente do papel operacional |
| `regions` | `id`, `name`, `states`, `is_active` | `uuid`, `text`, `text[]`, `boolean` | Sim | Seed / Configurações | Administrador | `states` guarda a lista de UFs da região |
| `user_region_assignments` | `profile_id`, `region_id` | `uuid` | Sim | Painel Equipe | Administrador | Vínculo de vendedor/representante a regiões |
| `wallet_grants` | `owner_profile_id`, `grantee_profile_id`, `can_edit`, `granted_by` | `uuid`, `boolean` | Sim | Painel Equipe | Administrador | Compartilhamento explícito de carteira |
| `reference_options` | `list_key`, `value`, `label`, `position`, `is_active` | `text`, `int`, `boolean` | Sim | Seed / Configurações | Administrador | Listas controladas (ramos, motivos, etc.) |

---

## 2. Empresas, contatos e CRM (`0002`, `0011`, `0021`, `0022`, `0028`–`0033`)

### 2.1 Empresas — `companies`

| Campo funcional | Coluna | Tipo | Obrigatório | Origem | Responsável | Observação |
|---|---|---|---|---|---|---|
| ID único | `id` | `uuid` | Sim (banco) | Sistema | Sistema | Chave primária interna |
| Código interno | `code` | `text` | Sim (trigger) | Sistema | Sistema | Ex.: `TW-0001` |
| Código WinThor | `winthor_code` | `text` | Não | Cadastro / Planilha ERP | Admin / Gestor | Migration `0028` — reconciliação com ERP |
| Nome fantasia | `trade_name` | `text` | Sim (banco) | Cadastro | Vendedor / Admin | Gera `normalized_name` para busca de duplicidade |
| Razão social | `legal_name` | `text` | Não no banco (obrigatório no cadastro mínimo / proposta) | Cadastro | Vendedor / Admin | — |
| CNPJ | `cnpj` | `text` | Não no banco (obrigatório p/ proposta) | Cadastro | Vendedor / Admin | 14 dígitos, único por org quando `status <> 'merged'` |
| CPF (produtor rural) | `cpf` | `text` | Não | Cadastro | Vendedor / Admin | Migration `0030`, 11 dígitos |
| Status | `status` | `company_status` | Sim (default `active`) | Sistema / Fluxos | Vendedor / Gestor | `active`, `standby`, `lost`, `archived`, `merged` |
| Status anterior ao arquivo | `archived_from_status` | `company_status` | Não | Sistema | Sistema | Migration `0029` — usado na restauração |
| Responsável | `owner_id` | `uuid` | Sim (banco) | Cadastro / Transferência | Gestor / Admin | FK `(organization_id, owner_id)` → `memberships` |
| Região / Cidade / UF | `region_id`, `city`, `state` | `uuid`, `text`, `char(2)` | Não no banco (cidade/UF exigidos no cadastro mínimo) | Cadastro / CEP | Vendedor / Admin | — |
| CEP / Endereço | `postal_code`, `address` | `text` | Não no banco (exigidos p/ proposta) | Cadastro / ViaCEP | Vendedor / Admin | `postal_code` incluído na migration `0021` |
| Coordenadas e precisão | `latitude`, `longitude`, `geo_precision`, `geo_checked_at` | `numeric(9,6)`, `text`, `timestamptz` | Não | Geocoding / Ajuste no mapa | Vendedor / Sistema | Migration `0031`; `geo_precision`: `manual`, `address`, `place`, `city` |
| Rota legada | `route_id` | `uuid` | Não | Legado `0030` | Sistema | Substituída por `sales_route_companies` na migration `0031` |
| Já compra? | `purchase_status` | `text` | Sim (default `unknown`) | Cadastro / Venda | Vendedor / Sistema | Migration `0030`: `yes`, `no`, `unknown` |
| Conta foco | `is_focus`, `focus_marked_at` | `boolean`, `timestamptz` | Sim (default `false`) | Ficha da empresa | Gestor / Admin | Migration `0033` — prazo especial sem contato |
| Ramo / Grupo / Origem | `industry`, `economic_group`, `source` | `text` | `source` sim (default `'manual'`) | Cadastro | Vendedor | — |
| Potencial / Urgência / Moeda | `potential`, `monthly_potential`, `urgency`, `currency` | `level_3`, `numeric(14,2)`, `char(3)` | `urgency`/`currency` sim | Cadastro / Qualificação | Vendedor / Gestor | `monthly_potential` define classes A/B/C |
| Dados técnicos | `harvesters_count`, `machine_models`, `press_type`, `current_brand`, `competitor` | `int`, `text`, `press_type` | Não | Qualificação técnica | Vendedor | `press_type`: `own`, `tawper_loan`, `competitor_loan`, `none` |
| Observações / Início | `notes`, `customer_since` | `text`, `timestamptz` | Não | Cadastro / Primeira venda | Vendedor / Sistema | — |
| Perda / Arquivo / Duplicidade | `loss_reason`, `archived_reason`, `archived_at`, `merged_into_company_id` | `text`, `timestamptz`, `uuid` | Condicional (constraints CHECK) | Perda / Arquivamento / União | Admin / Murilo | Motivo obrigatório em `lost` e `archived`; destino obrigatório em `merged` |

**Relacionamentos de empresa:** `company_relationships` (`company_id`, `related_company_id`, `kind`, `condition` — vínculo com empresa influenciadora `depends_on`).

### 2.2 Contatos — `contacts`

| Campo funcional | Coluna | Tipo | Obrigatório | Origem | Responsável | Observação |
|---|---|---|---|---|---|---|
| Empresa | `company_id` | `uuid` | Sim | Cadastro | Vendedor / Admin | FK `companies` |
| Nome, cargo, área | `name`, `job_title`, `department` | `text` | `name` sim | Cadastro | Vendedor / Admin | — |
| Telefone / WhatsApp | `phone_e164`, `whatsapp_e164` | `text` | Ao menos um p/ contato | Cadastro | Vendedor / Admin | `whatsapp_e164`: `55` + DDD + número (migration `0011`) |
| E-mail | `email` | `citext` | Não | Cadastro | Vendedor / Admin | Validado em formato de e-mail na tela e servidor |
| Papel / Influência | `role`, `influence` | `contact_role`, `smallint` (1–3) | Sim (defaults `other`, `2`) | Cadastro | Vendedor | Migration `0022` adicionou `financeiro` e `almoxarifado` |
| Canal, permissão e dono | `preferred_channel`, `contact_allowed`, `relationship_owner_id`, `is_active`, `notes` | enum, `boolean`, `uuid`, `text` | Sim nos flags (defaults) | Cadastro / LGPD | Vendedor / Admin | Complementado por `data_consents` |

### 2.3 Funis, oportunidades e estratégia

| Tabela | Principais colunas reais | Obrigatório | Origem | Responsável | Regra / Invariante |
|---|---|---|---|---|---|
| `funnels` / `stages` | `key`, `name`, `short_name`, `objective`, `position`, `sla_days`, `probability`, `is_terminal`, `terminal_outcome`, `is_active` | Sim (exceto opcionais descritivos) | Seed `0009` / Configurações | Administrador | Aquisição (10 etapas) e Recorrência (6 etapas) |
| `stage_requirements` | `stage_id`, `key`, `label`, `kind`, `field_name`, `hint`, `is_required`, `position` | Sim (exceto `field_name`/`hint`) | Seed `0009` / Configurações | Administrador | Critérios de saída por etapa |
| `stage_task_templates` | `stage_id`, `title`, `activity_type`, `due_days`, `priority`, `is_mandatory`, `position` | Sim | Seed `0009` / Configurações | Administrador | Tarefas criadas ao entrar na etapa |
| `opportunities` | `company_id`, `owner_id`, `funnel_id`, `stage_id`, `title`, `status`, `estimated_value`, `realized_value`, `currency`, `probability`, `product_line`, `expected_close_date`, `cycle`, `close_reason`, `objection`, `funnel_entered_at`, `stage_entered_at`, `closed_at` | Sim nos vínculos, status e datas de entrada | CRM / Venda ganha | Vendedor / Sistema | Máximo 1 oportunidade aberta por funil por empresa |
| `opportunity_stage_history` | `opportunity_id`, `stage_id`, `entered_at`, `left_at`, `entered_by`, `actor_type`, `note` | Sim (exceto `left_at`/`note`) | Sistema (transacional) | Sistema | Imutável após fechamento |
| `opportunity_requirement_values` | `opportunity_id`, `requirement_id`, `is_met`, `met_at`, `met_by`, `evidence_path`, `note` | Sim em `is_met` | Avanço de etapa | Vendedor | Conferido no servidor antes de mover etapa |
| `strategies` / `strategy_versions` | `current_version_id`; `version`, `objective`, `diagnosis`, `barrier`, `strategy`, `expected_result`, `origin`, `ai_suggestion_id`, `defined_by`, `reviewed_at`, `next_review_at` | Sim nos textos principais | Ficha / IA aprovada | Gestor / Vendedor | Versionada; origem `manual` ou `ai_approved` |

---

## 3. Execução, rotas e confirmações (`0003`, `0023`, `0030`, `0031`, `0032`, `visit_confirmations`)

| Tabela | Principais colunas reais | Obrigatório | Origem | Responsável | Observação |
|---|---|---|---|---|---|
| `activities` | `company_id`, `opportunity_id`, `owner_id`, `type`, `title`, `description`, `due_at`, `priority`, `status`, `origin`, `completed_at`, `outcome`, `next_activity_id`, `created_by` | Sim (exceto `opportunity_id`, `description`, `completed_at`, `outcome`, `next_activity_id`) | Agenda / Etapa / Cadastro | Vendedor / Gestor / Sistema | Conclusão vincula próximo passo na mesma transação (`ADR-007`); migration `0032` unifica tarefa única de cadastro |
| `activity_results` | `activity_id`, `raw_text`, `summary`, `client_pending`, `evidence_path`, `suggested_stage_id`, `structured`, `recorded_by`, `recorded_at` | `activity_id`, `recorded_by`, `recorded_at` | Conclusão simplificada | Vendedor | Registro estruturado do resultado |
| `interactions` | `company_id`, `opportunity_id`, `contact_id`, `channel`, `kind`, `occurred_at`, `author_id`, `actor_type`, `title`, `content`, `risk_flag` | Sim nos campos base | Ficha / Cobrança / WhatsApp | Vendedor / Gestor / Sistema | Inclui comentários de cobrança do gestor (`kind = 'nudge'`) |
| `standby_periods` | `company_id`, `opportunity_id`, `reason`, `resume_condition`, `responsible_id`, `started_at`, `review_at`, `ended_at`, `end_outcome`, `review_activity_id` | Sim na abertura | Fluxo Em Espera | Vendedor / Gestor | Exige motivo, condição e data futura de revisão |
| `notifications` | `recipient_id`, `type`, `title`, `body`, `link`, `company_id`, `from_profile_id`, `source_kind`, `source_id`, `dedupe_key`, `is_read`, `read_at` | Sim nos campos base | Cobrança / Sistema | Sistema | Sino do usuário, leitura isolada por sessão |
| `sales_routes` / `sales_route_companies` | `owner_id`, `name`; `route_id`, `company_id` | Sim | Rotas › Gerenciar | Gestor / Vendedor | Migrations `0030`–`0031`: N:N empresa ↔ rota, nome único por vendedor |
| `route_plans` / `route_stops` | `owner_id`, `region_id`, `region_label`, `planned_date`, `status`, `estimated_km`, `estimated_cost`, `actual_km`, `actual_cost`; `route_plan_id`, `company_id`, `position`, `objective`, `reason`, `activity_id`, `result`, `scheduled_at` | Sim nos vínculos, data e posição | Planejador de Rotas | Vendedor / Gestor | Migration `0023` adicionou `region_label` e `scheduled_at` |
| `visit_confirmations` / `visit_communication_jobs` | `activity_id`, `contact_id`, `seller_id`, `client_phone`, `seller_phone`, `company_id`, `purpose`, `due_at`, `status`, `requested_at`, `sent_at`, `warned_at`; `confirmation_id`, `dedupe_key`, `kind`, `phone`, `body`, `status`, `claimed_at`, `finished_at`, `external_id`, `error` | Sim na abertura do job | Agendador de Visitas | Sistema / Vendedor | `ADR-006`: fila persistente com `SKIP LOCKED` e índice único por telefone ativo |

---

## 4. Comercial (`0004`, `0016`, `0024`, `0034`)

| Tabela | Principais colunas reais | Obrigatório | Origem | Responsável | Observação |
|---|---|---|---|---|---|
| `quotes` / `quote_items` | `company_id`, `opportunity_id`, `number`, `status`, `discount_pct`, `payment_terms`, `validity_days`, `currency`, `gross_total`, `discount_total`, `net_total`, `monthly_total`, `sent_at`, `expected_decision_at`, `decided_at`, `pdf_path`, `author_id`, `sent_to_contact_id`, `sent_via`, `sent_by`; `quote_id`, `sku`, `description`, `unit`, `quantity`, `unit_price`, `line_total`, `mode`, `months`, `reference_price`, `courtesy_reason` | Sim nos vínculos, número, status e totais | Tela Propostas / PDF ERP | Vendedor | Migration `0024` removeu o catálogo `products`/`product_components` |
| `sales` | `company_id`, `opportunity_id` (opcional), `quote_id`, `seller_id`, `kind`, `cycle`, `amount`, `currency`, `sold_at`, `registered_by`, `source_system`, `external_ref`, `notes` | Sim (exceto `opportunity_id`, `quote_id`, `external_ref`, `notes`) | Ganho no funil ou Importação WinThor | Vendedor / Admin | Migration `0034` tornou `opportunity_id` opcional, adicionou `seller_id` e índice único por `source_system`/`external_ref` |
| `seller_budgets` | `profile_id`, `month`, `amount`, `spent`, `notes` | Sim (exceto `spent`/`notes`) | Configurações › Orçamento RCA | Gestor / Admin | Migration `0034` — restrito a gestor e admin; alimenta CAC/ROI |

---

## 5. Comunicação, WhatsApp e IA (`0005`, `0012`–`0015`, `ai_*`)

| Camada | Tabelas | Origem | Responsável | Observação |
|---|---|---|---|---|
| **Canônica (alvo F7/F12)** | `integration_accounts`, `conversations`, `conversation_participants`, `messages`, `message_attachments`, `conversation_summaries`, `external_identities`, `inbound_events`, `outbox_events`, `job_attempts` | Webhooks / Outbox | Sistema | Modelo independente de provedor; `inbound_events` tem chave única `(provider, external_event_id)` |
| **Operacional temporária Stevo** | `whatsapp_live_conversations` (`peer`, `owner_id`, `owner_name`, `assigned_at`, `unread`, `last_message_at`), `whatsapp_live_messages` (`id`, `peer`, `direction`, `body`, `contact_name`, `external_id`, `sent_at`, `author_id`, `author_name`, `media_kind`, `media_mime`, `media_file_name`, `media_payload`, `revoked_at`, `hidden_at`) | Webhook Stevo / Central `/conversas` | Sistema / Atendentes | Migrations `0012`–`0015`; serão migradas para a camada canônica no Gate G7 (`ADR-003`) |
| **Plataforma IA Multiagente (`ADR-004`/`005`)** | `ai_model_policies`, `ai_agent_sessions`, `ai_agent_runs`, `ai_agent_steps`, `ai_memories`, `ai_knowledge_documents`, `ai_knowledge_chunks`, `ai_evaluation_cases`, `ai_channel_messages`, `ai_suggestions` | Orquestrador IA / Agente WhatsApp | Sistema / Admin | Fundação antecipada da F13; políticas de modelo, memória, RAG híbrido e trilha de execução |

---

## 6. Governança e LGPD (`0006`)

| Tabela | Principais colunas reais | Obrigatório | Origem | Responsável | Observação |
|---|---|---|---|---|---|
| `audit_events` | `organization_id`, `occurred_at`, `actor_id`, `actor_type`, `entity_type`, `entity_id`, `company_id`, `field`, `old_value`, `new_value`, `request_id`, `metadata` | Sim (exceto `old_value`, `new_value`, `company_id`, `request_id`) | Triggers SQL / `app.crm_begin` | Sistema | Append-only (sem `UPDATE`/`DELETE`); autoria em ~55 pontos via `supabase-js` está mapeada para correção na Trilha 3 |
| `import_batches` | `source`, `file_name`, `checksum`, `storage_path`, `status`, `started_by`, `started_at`, `finished_at`, `total_rows`, `created_count`, `updated_count`, `skipped_count`, `rejected_count`, `notes` | Sim nos metadados do lote | Importadores | Administrador | Rastreabilidade e idempotência por checksum |
| `import_rows` | `batch_id`, `row_number`, `external_id`, `raw`, `status`, `target_entity_type`, `target_entity_id`, `duplicate_score`, `reason`, `processed_at` | Sim em `batch_id`, `row_number`, `raw`, `status` | Importadores | Administrador | Relatório por linha (criada, atualizada, ignorada ou rejeitada) |
| `data_consents` | `contact_id`, `channel`, `purpose`, `legal_basis`, `granted`, `granted_at`, `revoked_at`, `source`, `evidence`, `recorded_by` | Sim na concessão | Cadastro / Confirmação | Vendedor / Admin | Base de comprovação LGPD (`docs/lgpd-politica-inicial.md`) |

---

## Aprovação

- **Revisado tecnicamente em:** 22/12/2026 (conferido diretamente contra o DDL das 38 migrations em `supabase/migrations/`).
- **Aprovação de produto (Gate G0):** aprovado por Phedro Borges em 22/12/2026.
