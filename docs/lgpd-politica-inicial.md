# Política Inicial de Privacidade, Consentimento e Retenção (LGPD) — Tawper OS

**Versão:** 1.0 (base operacional para fechamento do Gate G0)  
**Data:** 22/12/2026  
**Responsável operacional:** Phedro Borges / Administração Tawper OS  
**Referências:** `PLANO_IMPLEMENTACAO.md` (seção 15), `supabase/DICIONARIO.md`, `ADR-001` a `ADR-006`.

---

## 1. Escopo e dados tratados

O Tawper OS é um sistema comercial B2B voltado à gestão da carteira da Tawper. Os dados pessoais tratados restringem-se ao contexto profissional e comercial:

- **Usuários internos e representantes:** nome, e-mail corporativo, telefone/WhatsApp profissional, foto de perfil, região e trilha de ações no sistema.
- **Contatos de empresas clientes e prospects:** nome, cargo, departamento, telefone/WhatsApp profissional, e-mail profissional, histórico de interações, confirmações de visita e registros de consentimento.
- **Produtores rurais / pessoas físicas compradoras:** CPF quando aplicável para faturamento e cadastro comercial (`companies.cpf`).
- **Comunicações:** mensagens e anexos trocados no atendimento comercial via WhatsApp e notas registradas pelos vendedores.

O sistema **não** tem como finalidade coletar dados sensíveis (saúde, biometria, religião, filiação política/sindical, etc.). Os vendedores são orientados a não registrar informações pessoais sensíveis em notas livres.

---

## 2. Bases legais e finalidades

| Finalidade | Base legal (LGPD, Lei 13.709/2018) | Controle no sistema |
|---|---|---|
| Cadastro comercial, negociação, propostas, visitas e pós-venda | Execução de contrato ou procedimentos preliminares (art. 7º, V) e legítimo interesse comercial B2B (art. 7º, IX) | Acesso restrito por carteira/papel (`memberships`, `crm-scope.ts`, RLS) |
| Envio proativo de lembretes, confirmações automatizadas ou campanhas por WhatsApp | Consentimento registrado (art. 7º, I) ou execução de compromisso agendado com opt-out imediato | Campo `contacts.contact_allowed` + tabela `data_consents`; confirmações de visita exigem contato autorizado (`ADR-006`); lembretes proativos para clientes bloqueados até API oficial (`docs/fase-2.md`) |
| Auditoria de operações, prevenção a fraudes e obrigações fiscais/comerciais | Cumprimento de obrigação legal/regulatória (art. 7º, II) e exercício regular de direitos (art. 7º, VI) | Tabela `audit_events` append-only e histórico de vendas |
| Assistência por IA (resumos, transcrição, extração de dados comerciais) | Legítimo interesse com minimização de dados e supervisão humana | Envio restrito ao contexto necessário; nenhuma escrita comercial crítica sem confirmação humana (`ADR-004`, `ADR-005`) |

---

## 3. Política inicial de retenção por categoria

| Categoria de dado | Prazo de retenção padrão | Tratamento após o prazo |
|---|---|---|
| Cadastros de empresas, contatos ativos, propostas, vendas e registros comerciais | **5 anos** após a última venda ou interação comercial relevante | Arquivamento ou anonimização de contatos pessoais inativos, mantendo dados fiscais/agregados necessários |
| Trilha de auditoria (`audit_events`) e logs de consentimento (`data_consents`) | **5 anos** | Retenção imutável para rastreabilidade e defesa legal |
| Conversas e anexos de WhatsApp (`whatsapp_live_*` / `messages`, `message_attachments`) | **2 anos** a partir da última mensagem da conversa | Expurgo de anexos/mídias e anonimização do conteúdo bruto, preservando resumos comerciais essenciais |
| Logs técnicos de aplicação, jobs de comunicação e execuções de IA (`ai_agent_runs`, `inbound_events`, `outbox_events`) | **90 dias** (payloads brutos) / **1 ano** (telemetria agregada sem texto livre) | Limpeza periódica automatizada (a agendar na F8/F10) |
| Backups do banco de dados | Conforme retenção do plano Supabase Cloud (backup diário, RPO alvo de 24 h) | Rotação automática com acesso restrito à administração |

---

## 4. Direitos do titular (acesso, correção, exportação e exclusão)

Qualquer pedido de titular (contato ou ex-colaborador) deve ser direcionado à administração do Tawper OS e tratado em até **15 dias**:

1. **Confirmação e acesso / exportação:** administrador localiza o titular por telefone, e-mail ou CPF e exporta os registros vinculados.
2. **Correção:** atualização direta na ficha de contato/empresa com registro automático em `audit_events`.
3. **Revogação de consentimento / oposição a contato:** desmarcar `contacts.contact_allowed`, registrar revogação em `data_consents` e cessar imediatamente envios automatizados.
4. **Exclusão / anonimização:**
   - Quando não houver obrigação legal ou contrato ativo que exija retenção, anonimizar nome, telefone, WhatsApp, e-mail e conteúdo de mensagens do titular, preservando a integridade referencial de vendas/histórico empresarial agregado.
   - Toda execução administrativa de anonimização ou exclusão é registrada em auditoria.

---

## 5. Minimização em IA, segurança e subprocessadores

- **Minimização para IA:** os prompts de IA enviam apenas o recorte necessário à pergunta/carteira autorizada do operador (`SM-2026-12-20-002` reduziu o contexto máximo para < 100 mil caracteres); nunca expor dados de outra carteira a vendedores.
- **Segurança técnica:** tráfego sob HTTPS/TLS (Cloudflare), segredos apenas em variáveis de ambiente no servidor, cookies `HttpOnly`/`Secure`, banco gerenciado fora da VPS (`ADR-001`) e convergência de RLS/IDOR na Trilha 3 (`ADR-002`).
- **Subprocessadores registrados:**
  - **Supabase** (PostgreSQL gerenciado, Auth, Storage, backups);
  - **Hostinger / EasyPanel** (VPS da aplicação Next.js e workers);
  - **Cloudflare** (DNS, TLS/SSL e WAF);
  - **OpenAI** (inferência e transcrição de áudio, via API corporativa);
  - **Google Maps Platform** (geocodificação de endereços comerciais);
  - **Stevo** (provedor temporário de WhatsApp — a ser substituído pela **Meta WhatsApp Cloud API** na Fase 12).

---

## 6. Resposta a incidentes

Em caso de suspeita de acesso indevido, vazamento de credencial ou exposição de dados:

1. **Contenção imediata:** revogar usuário em Equipe (efeito imediato via `withSession`), rotacionar `TAWPER_APP_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `STEVO_API_KEY`/`STEVO_WEBHOOK_TOKEN` e chaves de IA afetadas; desligar feature flags (`STEVO_PROOF_ENABLED`, `TAWPER_COMMUNICATIONS_ENABLED`) se o incidente envolver mensageria.
2. **Investigação:** coletar trilha em `audit_events`, logs da VPS e logs do Supabase.
3. **Comunicação e remediação:** avaliar impacto a titulares e, quando aplicável nos termos da LGPD, notificar titulares afetados e a ANPD, registrando lições aprendidas em nova SM/ADR.

---

## Pendências para fases seguintes

- Revisão jurídica formal dos termos de privacidade antes do corte amplo (Gate G10).
- Rotina automatizada de expurgo/anonimização conforme os prazos da seção 3 (F8/F10).
