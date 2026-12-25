# Tawper OS — Plano mestre de implementação

> Documento operacional e fonte de verdade para transformar a demonstração atual em um sistema de produção.
>
> **Versão:** 1.2  
> **Criado em:** 23/09/2026  
> **Atualizado em:** 22/12/2026  
> **Fase atual:** Fase 1 — Fundação de engenharia  
> **Estado geral:** EM ANDAMENTO (Gate G0 aprovado em 22/12/2026)  
> **Responsável por aprovar os gates:** a própria equipe de implementação, representada por Phedro Borges

---

## 1. Finalidade deste documento

Este plano existe para que o Tawper OS seja construído na ordem correta, respeitando as dependências entre produto, dados, segurança, regras comerciais, integrações e interface.

Ele deve impedir quatro problemas:

1. começar telas ou integrações antes de definir os dados dos quais elas dependem;
2. considerar pronta uma funcionalidade que só funciona visualmente ou com dados simulados;
3. acoplar o produto a um fornecedor externo, especialmente ao provedor temporário de WhatsApp;
4. avançar com dúvidas ou defeitos que obriguem a reconstruir fases posteriores.

O objetivo não é afirmar que nunca haverá evolução. Sistemas reais sempre evoluem. O objetivo é garantir que uma fase aprovada tenha contratos, dados e comportamentos estáveis o bastante para que as próximas fases sejam construídas sobre ela sem refazer a fundação.

---

## 2. Regra máxima de execução

> **Só existe uma fase ativa por vez. A próxima fase só pode começar quando o gate da fase atual estiver formalmente aprovado e suas evidências estiverem registradas neste documento.**

Trabalhos exploratórios podem ocorrer antecipadamente somente quando estiverem explicitamente autorizados na seção “Trabalho antecipado permitido”. Código de produção pertencente a uma fase futura não deve ser implementado antes do gate correspondente.

### 2.1 Estados permitidos

Cada fase deve estar em exatamente um destes estados:

- `NÃO INICIADA`: ainda não pode receber implementação.
- `PRONTA PARA INICIAR`: dependências concluídas e equipe disponível.
- `EM ANDAMENTO`: única fase que pode receber trabalho de produção.
- `BLOQUEADA`: existe impedimento externo ou decisão pendente registrada.
- `EM VALIDAÇÃO`: implementação terminada, aguardando testes e aceite.
- `CONCLUÍDA`: gate aprovado, evidências anexadas e nenhuma pendência bloqueante.

### 2.2 O que não conta como conclusão

Uma fase não está concluída quando:

- funciona apenas com seed, mock, `localStorage` ou resposta simulada;
- funciona apenas para administrador;
- foi testada somente pelo desenvolvedor que a implementou;
- há migração de banco não reproduzível;
- existe autorização somente na interface, mas não no servidor ou no banco;
- erros importantes estão escondidos em `TODO`, planilha, conversa ou memória;
- não existe forma de diagnosticar falhas em produção;
- a documentação e os testes não refletem o comportamento entregue;
- o rollback ou a recuperação dos dados não foram definidos;
- alguma caixa obrigatória do gate permanece desmarcada.

### 2.3 Procedimento para concluir uma fase

1. Terminar todos os entregáveis obrigatórios.
2. Executar todos os testes do gate.
3. Corrigir falhas encontradas.
4. Registrar links, comandos, relatórios e decisões em “Evidências”.
5. Fazer a demonstração de aceite para o responsável do produto.
6. Registrar nome e data da aprovação.
7. Alterar o estado para `CONCLUÍDA`.
8. Alterar a fase seguinte para `PRONTA PARA INICIAR`.

---

## 3. Como usar o plano em toda sessão de desenvolvimento

Antes de editar código, toda pessoa ou agente deve:

1. ler este documento;
2. localizar a fase marcada como `EM ANDAMENTO`;
3. confirmar que a tarefa pertence aos entregáveis dessa fase;
4. verificar decisões e ADRs já aprovados;
5. não implementar escopo de fase futura;
6. ao finalizar, atualizar checklist, evidências e registro de mudanças.

Se uma tarefa não pertencer à fase ativa, ela deve ir para o backlog da fase correta. Se revelar uma falha estrutural de fase já concluída, deve seguir o processo de controle de mudança da seção 18.

---

## 4. Estado atual do repositório

A base atual é uma demonstração navegável em Next.js, TypeScript, Tailwind e Zustand.

### 4.1 O que já pode ser reaproveitado

- identidade visual e estrutura geral das telas;
- modelo conceitual presente em `web/src/lib/types.ts`;
- definição inicial de funis e critérios em `web/src/lib/constants.ts`;
- regras derivadas e indicadores em `web/src/lib/selectors.ts`;
- fluxos de interação e experiência já demonstrados;
- dados fictícios como fixtures para testes e homologação;
- especificação funcional em `talper-especificacao-fluxos.md`.

### 4.2 O que ainda é demonstração

- persistência em `localStorage`;
- troca de perfil sem autenticação real;
- regras críticas executadas no navegador;
- WhatsApp simulado;
- IA simulada;
- notificações e automações simuladas;
- orçamento e envio de PDF simulados;
- rotas e quilometragem simuladas;
- auditoria alterável pelo cliente;
- ausência de banco, webhooks, filas, observabilidade e testes automatizados.

### 4.3 Baseline técnica em 23/09/2026

- `npm run lint`: aprovado;
- `npm run build`: aprovado;
- testes unitários: inexistentes;
- testes de integração: inexistentes;
- testes end-to-end: inexistentes;
- backend de produção: inexistente.

Essa baseline comprova a saúde do protótipo, não a conclusão de uma fase de produção.

### 4.4 Linha de base real em 22/12/2026 (`SM-2026-12-22-001`)

Entre outubro e dezembro de 2026, entregas antecipadas autorizadas via solicitações de mudança (`docs/changes/SM-*`) levaram a Revisão 1.0 a produção:

- **Código e banco:** ~55 mil linhas TypeScript/TSX em `web/src/`, 38 migrations versionadas em `supabase/migrations/` (até `0034`), deploy automático ativo na VPS/EasyPanel com Supabase Cloud;
- **Qualidade atual:** 56 arquivos de teste (298 testes aprovados registrados na `SM-2026-12-20-002`) + testes de PostgreSQL local (`web/scripts/test-crm-postgres.sh`); duas rodadas de homologação prática registradas (`SM-2026-12-20-001` e `SM-2026-12-20-002`);
- **Produção observada:** ~456 empresas e ~1.369 atividades reais, autenticação via Supabase Auth + cookie HMAC, WhatsApp multiatendente (Stevo), IA multiagente, rotas com Google Maps, Modo TV e indicadores CAC/ROI/LTV;
- **Dívidas estruturais que mantêm os gates `G1`–`G14` abertos:** ausência de pipeline CI (`.github/workflows/`) e ensaio formal de restore (F1); 73 chamadas de produção a `getSupabaseAdmin()` contornando RLS e ~55 pontos gravando `"Sistema"` na auditoria (Trilha 3 / F3–F4); leitura via snapshot único de ~750 KB + polling de 15 s + ~20 mil nós DOM na Carteira (Trilha 2 / F5); arquivos acima de 1.000 linhas (Trilha 4); Stevo ainda sobre tabelas temporárias `whatsapp_live_*` (F7).

---

## 5. Escopo por marco

### 5.1 Marco A — V1 operacional

O primeiro sistema utilizável em produção deve conter:

- autenticação e recuperação de acesso;
- perfis e acesso por carteira;
- empresas, contatos e oportunidades;
- funis de aquisição e recorrência;
- critérios de avanço e histórico de etapa;
- atividades e próximo passo obrigatório;
- estado de espera com revisão obrigatória;
- Meu Dia, Carteira, Empresa 360° e Kanban;
- estratégia manual da conta;
- auditoria confiável;
- propostas básicas;
- WhatsApp por API não oficial, isolada por adaptador;
- automações operacionais essenciais;
- dashboard operacional básico com drill-down;
- importação validada;
- uso responsivo no celular;
- monitoramento, backup, documentação e treinamento.

### 5.2 Marco B — Estabilização e API oficial

- migração gradual para a API oficial do WhatsApp;
- coexistência controlada de provedores durante a transição;
- templates, consentimento e regras da janela de atendimento;
- desligamento seguro do provedor não oficial.

### 5.3 Marco C — Inteligência e gestão avançada

- resumo de conversa com IA;
- extração de compromissos, datas e dados técnicos;
- sugestão de próximo passo;
- copiloto estratégico com aprovação humana;
- rotas e mapas;
- modo TV avançado;
- indicadores financeiros;
- integrações de agenda, e-mail, custos e faturamento.

Os Marcos B e C não bloqueiam a entrada em produção do Marco A, salvo se o responsável do produto alterar formalmente o escopo.

---

## 6. Princípios arquiteturais que não podem ser violados

1. **PostgreSQL é a fonte de verdade.** O navegador não é a fonte oficial de nenhum dado de negócio.
2. **Regras críticas são aplicadas no servidor.** A interface pode orientar, mas não decide autorização nem integridade.
3. **Toda tabela de negócio possui `organization_id`.** Mesmo com uma única empresa inicialmente, o isolamento nasce na fundação.
4. **Toda alteração crítica é auditável.** Auditoria é append-only e não pode depender do cliente.
5. **Operações compostas são transacionais.** Etapa, histórico, tarefas e auditoria mudam juntas ou não mudam.
6. **Integrações são substituíveis.** WhatsApp, IA, armazenamento e notificações entram por contratos internos e adaptadores.
7. **Webhooks são idempotentes.** Repetir o mesmo evento não pode repetir seus efeitos.
8. **Chamadas externas não ficam dentro de transações longas.** Usar outbox/fila quando houver efeito externo.
9. **IDs externos não são chaves primárias internas.** Cada provedor possui seu próprio mapeamento.
10. **Datas são armazenadas em UTC com `timestamptz`.** A exibição usa `America/Sao_Paulo`, salvo decisão diferente.
11. **Telefones são normalizados em E.164.** A formatação visual é separada do valor canônico.
12. **Valores monetários usam tipo decimal exato e moeda explícita.** Nunca `float`.
13. **Exclusão comercial é lógica.** Registros de negócio são arquivados; exclusão física exige política específica.
14. **Migrations aplicadas nunca são reescritas.** Correções entram em novas migrations.
15. **Interfaces autenticadas não usam cache compartilhado.** Dados de uma sessão nunca podem vazar para outra.
16. **Segredos nunca chegam ao cliente.** Chaves administrativas e sessões de provedor ficam apenas no servidor.
17. **RLS e grants são explícitos e testados.** Autenticação sem autorização não é suficiente.
18. **Zustand fica restrito ao estado efêmero de interface.** Dados comerciais vêm do servidor.

---

## 7. Arquitetura alvo

```text
Navegador
  ├── Server Components: leituras iniciais e páginas
  ├── Client Components: interação, filtros, modais e estado visual
  └── Server Actions: mutações originadas pela interface
                         │
                         ▼
Camada de aplicação / casos de uso
  ├── autenticação e autorização
  ├── validação de entrada
  ├── invariantes comerciais
  ├── transações
  ├── auditoria
  └── publicação de eventos/outbox
                         │
                         ▼
PostgreSQL / Supabase
  ├── schema transacional
  ├── constraints e índices
  ├── RLS e grants
  ├── storage
  └── backups

Route Handlers
  ├── webhooks de WhatsApp
  ├── callbacks externos
  └── APIs que precisem ser consumidas fora da interface
                         │
                         ▼
Adaptadores externos
  ├── WhatsApp não oficial
  ├── WhatsApp Cloud API oficial
  ├── provedor de IA
  └── serviços futuros
```

### 7.1 Divisão de responsabilidades no Next.js

- Server Components fazem leituras diretamente pela camada de dados.
- Server Actions tratam mutações iniciadas na interface.
- Route Handlers recebem webhooks e chamadas externas.
- Client Components não recebem segredos nem executam regras críticas.
- Toda Server Action e Route Handler verifica autenticação, autorização e input novamente.

### 7.2 Estrutura lógica esperada

Os nomes podem ser ajustados na Fase 1, mas as responsabilidades devem permanecer separadas:

```text
web/src/
  app/                    rotas, páginas, actions e webhooks
  components/             apresentação e interação
  modules/
    companies/            domínio, casos de uso, queries e schemas
    deals/
    activities/
    conversations/
    quotes/
    audit/
  server/
    auth/                 sessão e autorização
    db/                   cliente e queries compartilhadas
    integrations/         contratos e adaptadores
    jobs/                 tarefas assíncronas
    observability/        logs, métricas e erros
  lib/                    utilitários sem regra de negócio específica
```

---

## 8. Mapa de dependências

```text
F0 Produto e riscos
 └── F1 Fundação de engenharia
      └── F2 Banco e modelo canônico
           └── F3 Autenticação, autorização e segurança
                └── F4 Núcleo transacional
                     └── F5 Conversão da interface
                          └── F6 Migração piloto
                               └── F7 WhatsApp não oficial
                                    └── F8 Automações
                                         └── F9 Dashboard e gestão
                                              └── F10 UAT e migração final
                                                   └── F11 Piloto, produção e estabilização
                                                        ├── F12 WhatsApp oficial
                                                        ├── F13 IA assistiva
                                                        └── F14 Gestão avançada
```

F12, F13 e F14 podem avançar separadamente depois da estabilização, mas cada uma continua submetida ao seu próprio gate.

### 8.1 Caminho crítico

O caminho crítico do Marco A é:

`F0 → F1 → F2 → F3 → F4 → F5 → F6 → F7 → F8 → F9 → F10 → F11`

### 8.2 Trabalho antecipado permitido

Somente estas atividades podem ocorrer antes da fase correspondente:

- na Fase 0, realizar prova técnica descartável dos provedores de WhatsApp;
- o banco de dados está sendo criado sem autenticação de usuários de login. A Fase 3 — Autenticação, autorização e segurança será alinhada por último com o Murilo; até essa decisão, o schema e o uso local não dependem de login;
- durante F2–F4, preparar dados brutos de migração sem importá-los no banco final;
- durante F5–F6, solicitar acessos, verificações e documentos necessários à API oficial;
- durante F7–F10, preparar conjunto anonimizado de avaliações de IA, sem integrar IA à produção.

Protótipos antecipados não podem virar dependência de produção sem passar pela fase e pelo gate apropriados.

---

## 9. Quadro mestre de fases

| Fase | Estado de gate | Situação real no código (22/12/2026) | Estimativa | Dependência obrigatória | Marco |
|---|---|---|---:|---|---|
| F0 — Produto e riscos | CONCLUÍDA | Gate G0 aprovado em 22/12/2026 (`SM-2026-12-22-001`) | 1–2 semanas | Nenhuma | A |
| F1 — Fundação de engenharia | EM ANDAMENTO | CI criado (`.github/workflows/ci.yml`), Vitest, scripts, `/api/health`, Docker; faltam CI verde no GitHub, restore e ambientes | 1 semana | G0 | A |
| F2 — Banco e modelo canônico | NÃO INICIADA | Antecipada (38 migrations aplicadas); faltam ERD e revisão de índices | 2 semanas | G1 | A |
| F3 — Autenticação e segurança | NÃO INICIADA | Parcial (`ADR-002`); falta **Trilha 3** (RLS ativa no app, autoria e testes IDOR) | 1–2 semanas | G2 | A |
| F4 — Núcleo transacional | NÃO INICIADA | Parcial (`ADR-007`, `crm_begin`); falta **Trilha 3** nos ~55 pontos `supabase-js` | 2–3 semanas | G3 | A |
| F5 — Conversão da interface | NÃO INICIADA | Telas no banco real; falta **Trilha 2** (sair do snapshot único) + E2E | 2–3 semanas | G4 | A |
| F6 — Migração piloto | NÃO INICIADA | Escopo alterado (início do zero + importador de vendas validado) | 1–2 semanas | G5 | A |
| F7 — WhatsApp não oficial | NÃO INICIADA | Operando em `whatsapp_live_*` (`ADR-003`); falta adaptador `WhatsAppProvider` | 2 semanas | G6 | A |
| F8 — Automações | NÃO INICIADA | Parcial (visitas `ADR-006`, cobranças, lembretes prontos mas desligados) | 1–2 semanas | G7 | A |
| F9 — Dashboard e gestão | NÃO INICIADA | Painel, Modo TV e CAC/ROI/LTV no ar; falta reconciliação formal e **Trilha 2** | 1–2 semanas | G8 | A |
| F10 — UAT e migração final | NÃO INICIADA | 2 rodadas de homologação prática (`SM-2026-12-20-001/002`); faltam runbook e `G1`–`G9` | 2 semanas | G9 | A |
| F11 — Piloto e estabilização | NÃO INICIADA | Produção em uso (~456 empresas); falta janela medida de 30 dias | 1 semana + 30 dias | G10 | A |
| F12 — WhatsApp oficial | NÃO INICIADA | Não iniciada (prioridade de Fase 2 em `docs/fase-2.md`) | 2–4 semanas | G11 | B |
| F13 — IA assistiva | NÃO INICIADA | Fundação antecipada (`ADR-004`/`005`, 14 agentes); falta eval e gestão de quota | 3–5 semanas | G11 e dados reais | C |
| F14 — Gestão avançada | NÃO INICIADA | Parcialmente antecipada (rotas/mapa, Modo TV, CAC/ROI/LTV); faltam WinThor/Places | 3–5 semanas | G11 e fontes definidas | C |

As estimativas medem duração provável, não substituem os gates. Uma fase atrasada continua ativa até estar realmente concluída.

---

## 10. Fases detalhadas e gates

### Fase 0 — Fechamento de produto e riscos

**Estado:** CONCLUÍDA  
**Objetivo:** eliminar decisões ambíguas antes que elas virem schema, permissão ou integração errada.

#### Entradas obrigatórias

- demonstração atual;
- especificação funcional;
- acesso a uma amostra real da planilha;
- exportação ou documentação do Moskit;
- identificação do provedor não oficial de WhatsApp pretendido;
- disponibilidade do responsável comercial para decisões.

#### Entregáveis

- [x] Nome, e-mail, telefone, perfil e região dos usuários iniciais. Decisão de Phedro Borges em 10/10/2026: a V1 começa com um único usuário, `dev@tawper.com.br` (desenvolvedor), perfil administrador, sem região restrita. A senha inicial foi definida fora do repositório. Os vendedores entram depois, pelo cadastro de usuários. A criação da conta no Supabase Auth pertence à Fase 3.
- [x] Matriz de acesso: quem vê, cria, edita, transfere, exporta e arquiva cada tipo de dado. Definida na seção 4 de `docs/adr/talper-especificacao-fluxos.md`: administrador e gestor veem toda a carteira; vendedor e representante veem só a própria; transferência, importação, exportação, união e arquivamento são do administrador. Refletida em `supabase/migrations/20261007200700_0008_rls.sql`.
- [x] Definição final dos dois funis e suas etapas. Seção 6 de `docs/adr/talper-especificacao-fluxos.md`: aquisição com 10 etapas e recorrência com 6; gravados em `supabase/migrations/20261007200800_0009_seed_config.sql`.
- [x] Campos obrigatórios de entrada e saída por etapa. Seção 6 de `docs/adr/talper-especificacao-fluxos.md`, gravados como `stage_requirements` no seed.
- [x] Prazos, alertas e escalonamentos por etapa. Regras nas seções 7.5 e 8.1 de `docs/adr/talper-especificacao-fluxos.md`; os limites são configuráveis por etapa e partem dos valores do seed (`sla_days`): aquisição 14, 21, 21, 21, 20, 45, 30, 10 e 15 dias; recorrência 10, 45, 60, 10 e 15 dias.
- [x] Definição de urgência, estagnação, espera, retomada, ganho, perda e arquivamento. Em `docs/adr/talper-especificacao-fluxos.md`: urgência (6.4, calor da conta × tempo sem contato), estagnação (7.5), espera e retomada (6.3), ganho e perda (6.1, etapas 9 e 10) e arquivamento (7.10).
- [x] Decisão sobre múltiplas oportunidades simultâneas por empresa. Seção 5.3 de `docs/adr/talper-especificacao-fluxos.md`: a empresa pode ter mais de uma oportunidade, com visão consolidada da conta; o banco limita a uma oportunidade aberta por funil.
- [x] Definição da fonte oficial de venda e faturamento. Decisão de Phedro Borges em 10/10/2026: a fonte é o próprio Tawper OS (seção 11.3 de `docs/adr/talper-especificacao-fluxos.md`).
- [x] Dicionário de dados com tipo, obrigatoriedade, origem e responsável por cada campo. Atualizado em 22/12/2026 em `supabase/DICIONARIO.md` cobrindo todas as tabelas/colunas até a migration `0034`; aguarda assinatura final no Gate G0.
- [x] Estratégia de migração: planilha, Moskit, coexistência, corte e histórico necessário. Decisão de Phedro Borges em 10/10/2026: o sistema começa do zero, sem migração do Moskit nem da planilha agora; os dados antigos ficam apenas como consulta.
- [x] Inventário de números do WhatsApp, proprietários e vendedores responsáveis. Decisão de Phedro Borges em 10/10/2026: dispensado nesta fase; já existe uma instância conectada e em uso no sistema.
- [x] Prova técnica descartável do provedor não oficial com um número secundário. Feita com a Stevo em `web/src/server/integrations/stevo-proof/`, publicada em `/prova-whatsapp` (ver `docs/easypanel-teste.md`); instância conectada e em uso, confirmada por Phedro Borges em 10/10/2026.
- [x] Registro dos recursos do provedor: texto, mídia, status, webhook, QR, reconexão e limites. Documentado em 22/12/2026 na matriz de capacidades e limites de `docs/adr/ADR-003-whatsapp-stevo-instancia-unica.md` (inclui mídia até 16 MB + ffmpeg OGG/Opus, revogação, cache de status, reconexão de webhook e teto planejado de 1.000 msgs/dia útil).
- [x] Plano inicial de consentimento, retenção e exclusão para LGPD. Redigido em 22/12/2026 em `docs/lgpd-politica-inicial.md` (bases legais, retenção de 5 anos comercial/auditoria e 2 anos conversas/anexos, direitos do titular e subprocessadores).
- [x] Critérios de aceite escritos para os cinco cenários principais. Seções 16 (critérios de aceite) e 17 (cinco cenários e o que cada demonstração deve mostrar) de `docs/adr/talper-especificacao-fluxos.md`.
- [x] Nomeação do responsável por aprovar cada gate. Decisão de Phedro Borges em 10/10/2026: a própria equipe de implementação aprova, com registro simples de nome e data no gate.
- [x] ADR-001: stack e hospedagem aprovadas. `docs/adr/ADR-001-stack-e-hospedagem.md`, aprovada por Phedro Borges em 10/10/2026.
- [x] ADR-002: estratégia de autenticação aprovada. Redigida em 22/12/2026 em `docs/adr/ADR-002-autenticacao-e-autorizacao.md` (documenta Supabase Auth + cookie HMAC + `withSession` e fixa a convergência de RLS/autoria na Trilha 3); aguarda aprovação formal no Gate G0.
- [x] ADR-003: estratégia temporária e futura do WhatsApp aprovada. Atualizada em 22/12/2026 em `docs/adr/ADR-003-whatsapp-stevo-instancia-unica.md` com capacidades, limites e riscos da Stevo; aguarda aprovação formal no Gate G0.
- [x] ADR-004: fundação multiagente, RAG híbrido e automações controladas aceita em 19/10/2026 por Phedro Borges, via `SM-2026-10-19-001`. A F13 continua NÃO INICIADA e a ativação produtiva permanece condicionada aos gates.
- [x] Governança visual/documental do plano mestre. O painel `/implementacao` foi removido na evolução da interface; a fonte de verdade operacional permanece neste arquivo, em `docs/changes/` e em `docs/adr/` (`SM-2026-12-22-001`).

#### Testes e validações

- [x] Workshop de regras realizado com os responsáveis. Reunião de 17/11/2026 com Murilo e Phedro Borges (registrada em `SM-2026-12-18-001`) e revisão da especificação em 10/10/2026.
- [x] Pelo menos cinco registros reais percorridos do início ao fim nos funis. Validado em duas rodadas completas de homologação prática (`SM-2026-12-20-001` e `SM-2026-12-20-002`, 22 jornadas de ponta a ponta).
- [x] Amostra de dados classificada em: importável, corrigível e não importável. Dispensado formalmente em 22/12/2026 (`SM-2026-12-22-001`) por força da decisão de 10/10/2026 de iniciar sem migração do Moskit.
- [x] Provedor não oficial recebeu e enviou mensagem em ambiente de prova. Envio e recebimento reais pela Stevo em 09/10/2026 (commits `f8a4a40` a `a870abc`), confirmados por Phedro Borges em 10/10/2026.
- [x] Riscos comerciais e técnicos documentados com responsável e mitigação. Consolidados na seção 17 deste plano, em `docs/adr/ADR-003-whatsapp-stevo-instancia-unica.md` e em `docs/fase-2.md`.

#### Gate G0 — Produto fechado para fundação

- [x] Nenhuma decisão estrutural está marcada como “a definir”.
- [x] Dicionário de dados aprovado.
- [x] Matriz de permissões aprovada.
- [x] Funis e invariantes aprovados.
- [x] Escopo do Marco A assinado.
- [x] Riscos do WhatsApp não oficial aceitos explicitamente.

**Aprovado por:** Phedro Borges  
**Data:** 22/12/2026  
**Evidências:** `docs/changes/SM-2026-12-22-001-reconciliacao-plano-v1.md`, `supabase/DICIONARIO.md`, `docs/adr/ADR-001-stack-e-hospedagem.md`, `docs/adr/ADR-002-autenticacao-e-autorizacao.md`, `docs/adr/ADR-003-whatsapp-stevo-instancia-unica.md`, `docs/lgpd-politica-inicial.md`, `docs/changes/SM-2026-12-20-001-homologacao-pratica.md`, `docs/changes/SM-2026-12-20-002-homologacao-rodada-2.md`

---

### Fase 1 — Fundação de engenharia

**Estado:** EM ANDAMENTO  
**Objetivo:** criar uma base repetível de desenvolvimento, teste, implantação e diagnóstico.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001`):** pipeline de CI criado em `.github/workflows/ci.yml` (typecheck, lint, Vitest, build, comandos em PostgreSQL efêmero e guardas de segurança), Vitest configurado (298 testes registrados na `SM-2026-12-20-002`), scripts `lint`/`typecheck`/`test`/`build`/`db:push`, `/api/health`, `Dockerfile` e deploy automático; **bloqueios reais para G1:** validar o CI verde no GitHub após push, separar formalmente homologação e produção, auditar segredos, adicionar E2E e comprovar restauração de backup.

#### Dependência

- Gate G0 aprovado. *(Aprovado em 22/12/2026)*

#### Entregáveis

- [x] Estratégia de branches, revisão e releases definida (`docs/governanca-engenharia.md`).
- [ ] Ambientes local, homologação e produção separados.
- [x] Variáveis de ambiente documentadas sem segredos no repositório (`web/.env.example`; guarda de `.env` no CI).
- [ ] Projeto Supabase local e remoto configurado por ambiente.
- [x] CLI e bibliotecas com versões fixadas no lockfile (`web/package-lock.json`, `npm ci` no `Dockerfile` e CI).
- [x] Migrations versionadas e reproduzíveis desde banco vazio (`supabase/migrations/`, 43 migrations até `0039` e `web/scripts/apply-migrations.mjs`; `0035`–`0039` aplicadas em produção em 24/12/2026).
- [x] Pipeline de CI com instalação, lint, typecheck, testes e build (`.github/workflows/ci.yml` publicado no PR #21; 3/3 jobs verdes em PR e `push` na `main` em 24/12/2026).
- [x] Framework de testes unitários configurado (`web/vitest.config.mts`, 83 arquivos de teste).
- [ ] Framework de testes end-to-end configurado.
- [x] Logs estruturados, correlação de requisição e captura de erros configurados (`web/src/middleware.ts` com `x-request-id` + `web/src/server/observability/logger.ts`).
- [x] Health check da aplicação e dependências (`web/src/app/api/health/route.ts`).
- [x] Estratégia de backup, restauração e retenção documentada (`docs/governanca-engenharia.md` + `docs/lgpd-politica-inicial.md`).
- [x] Feature flags para integrações externas (`STEVO_PROOF_ENABLED`, `TAWPER_COMMUNICATIONS_ENABLED`, `TAWPER_MULTI_AGENT_ENABLED`, `TAWPER_WHATSAPP_AGENT_ENABLED`, `NEXT_PUBLIC_TAWPER_GOOGLE_LOGIN`, `TAWPER_ENFORCE_DB_RLS`).
- [x] Convenção de módulos e fronteiras server/client documentada (`docs/governanca-engenharia.md` + `import "server-only"` em `admin.ts`).
- [x] Páginas de erro, acesso negado, não encontrado e loading base (`error.tsx`, `not-found.tsx`, `(app)/error.tsx`, `(app)/loading.tsx`, `(app)/acesso-negado/page.tsx`).

#### Testes e validações

- [ ] Um novo ambiente pode ser criado apenas com documentação e scripts versionados.
- [x] Uma migration sobe do zero e pode ser aplicada novamente sem divergência (job `postgres-commands` no GitHub Actions aplicando `0001`–`0039` do zero + `0035`–`0039` idempotentes em produção).
- [x] CI bloqueia lint, tipos, testes ou build quebrados (validado no PR #21 e `push` na `main`).
- [ ] Um erro intencional aparece no monitoramento com correlation ID.
- [ ] Backup de teste é restaurado em ambiente descartável.

#### Gate G1 — Fundação reproduzível

- [x] CI completamente verde (PR #21 e `push` na `main` em 24/12/2026: `quality`, `postgres-commands` e `security-guards`).
- [ ] Homologação publicada automaticamente.
- [x] Banco reproduzível por migrations (`0001`–`0039` validados do zero em PostgreSQL efêmero no CI).
- [x] Segredos auditados (guarda automática no CI + `server-only` em `admin.ts` + zero `.env` versionado).
- [ ] Restauração comprovada.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 2 — Banco e modelo canônico

**Estado:** NÃO INICIADA  
**Objetivo:** criar a fonte de verdade que sustentará todo o sistema.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001`):** antecipada desde `SM-2026-10-07-001`, com 38 migrations aplicadas até `0034` e validação local via `web/scripts/test-crm-postgres.sh`; **bloqueios reais para G2:** atualizar diagrama do banco, revisar índices/planos das queries críticas e conferir aderência ao `supabase/DICIONARIO.md` atualizado.

#### Dependência

- Gate G1 aprovado.

#### Entidades mínimas

**Identidade e organização**

- [ ] `organizations`
- [ ] `profiles`
- [ ] `memberships`
- [ ] `regions`
- [ ] `user_region_assignments`

**CRM**

- [ ] `companies`
- [ ] `company_relationships`
- [ ] `contacts`
- [ ] `opportunities`
- [ ] `funnels`
- [ ] `stages`
- [ ] `stage_requirements`
- [ ] `opportunity_stage_history`
- [ ] `opportunity_requirement_values`
- [ ] `strategies`
- [ ] `strategy_versions`

**Execução**

- [ ] `activities`
- [ ] `activity_results`
- [ ] `interactions`
- [ ] `standby_periods`
- [ ] `notifications`

**Comercial**

- [ ] `quotes`
- [ ] `quote_items`
- [ ] `sales`

**Comunicação e integrações**

- [ ] `integration_accounts`
- [ ] `conversations`
- [ ] `conversation_participants`
- [ ] `messages`
- [ ] `message_attachments`
- [ ] `external_identities`
- [ ] `inbound_events`
- [ ] `outbox_events`
- [ ] `job_attempts`

**Governança**

- [ ] `audit_events`
- [ ] `import_batches`
- [ ] `import_rows`
- [ ] `data_consents`

#### Regras de modelagem obrigatórias

- [ ] Chaves primárias internas independentes de fornecedores.
- [ ] `organization_id` em todas as tabelas de negócio.
- [ ] Chaves estrangeiras com comportamento de exclusão explícito.
- [ ] Índice em toda chave estrangeira usada em filtros ou joins.
- [ ] Unicidade de CNPJ normalizado por organização, quando disponível.
- [ ] Estratégia documentada para empresas sem CNPJ.
- [ ] Telefone canônico e índice para busca de duplicidade.
- [ ] Constraints de status e coerência temporal.
- [ ] No máximo uma etapa atual válida por oportunidade.
- [ ] Histórico de etapa imutável após fechamento, salvo correção administrativa auditada.
- [ ] Auditoria append-only.
- [ ] Payload bruto de integração separado dos dados canônicos.
- [ ] Chave única `(provider, external_event_id)` para idempotência de webhook.
- [ ] Chave idempotente para comandos externos e eventos de outbox.
- [ ] Índices alinhados aos filtros de Carteira, Meu Dia, Kanban e Dashboard.
- [ ] Paginação por cursor para listas potencialmente grandes.

#### Testes e validações

- [ ] Testes de constraints com casos válidos e inválidos.
- [ ] Testes de unicidade e duplicidade.
- [ ] Testes de deleção e arquivamento.
- [ ] Testes de concorrência em operações sensíveis.
- [ ] Plano de queries das telas críticas revisado.
- [ ] Migrations aplicam em banco vazio e em cópia da versão anterior.
- [ ] Schema comparado com todo o dicionário de dados da Fase 0.

#### Gate G2 — Fonte de verdade aprovada

- [ ] Todas as entidades do Marco A têm representação canônica.
- [ ] Nenhuma tela futura depende de JSON opaco para dado que será filtrado ou relatado.
- [ ] Constraints impedem estados estruturalmente inválidos.
- [ ] Índices básicos revisados.
- [ ] Migrations reproduzíveis e testadas.
- [ ] Diagrama do banco atualizado.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 3 — Autenticação, autorização e segurança

**Estado:** NÃO INICIADA  
**Objetivo:** garantir identidade real e acesso correto antes de expor dados comerciais.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001` / `ADR-002`):** login via Supabase Auth + Google OAuth, cookie HMAC `tawper_session`, revalidação de membro ativo em `withSession`, impersonação bloqueada e RLS escrita em `0008_rls.sql`; **bloqueios reais para G3 (Trilha 3):** ativar RLS nas operações do app (hoje 73 chamadas de produção a `getSupabaseAdmin()`), fechar auditoria de autor nos ~55 pontos `"Sistema"` e rodar suíte automatizada RLS allow/deny + IDOR/BOLA.

#### Dependência

- Gate G2 aprovado.

#### Entregáveis

- [ ] Login, logout, convite e recuperação de acesso.
- [ ] Sessão SSR por cookies seguros.
- [ ] Renovação de sessão compatível com Next.js 16.
- [ ] Perfis `admin`, `gestor`, `vendedor` e `representante` implementados.
- [ ] Escopo por organização, carteira e região implementado.
- [ ] Verificação de autorização em Server Actions e Route Handlers.
- [ ] RLS habilitada em toda tabela exposta.
- [ ] Grants explícitos por tabela e operação.
- [ ] Policies separadas para leitura, inserção, alteração e exclusão.
- [ ] Nenhuma decisão de autorização baseada em `user_metadata` editável.
- [ ] Chave administrativa restrita ao servidor.
- [ ] Views acessíveis configuradas com `security_invoker` ou isoladas.
- [ ] Storage privado com policies para anexos.
- [ ] Logs sem tokens, senhas ou conteúdo sensível desnecessário.
- [ ] Proteção contra acesso direto por ID de registro de outra carteira.

#### Matriz mínima de testes

- [ ] Usuário não autenticado não acessa páginas ou dados protegidos.
- [ ] Vendedor acessa somente sua carteira autorizada.
- [ ] Representante não acessa carteira de outro representante.
- [ ] Gestor acessa as carteiras definidas na matriz.
- [ ] Administrador executa apenas ações administrativas previstas.
- [ ] Usuário não pode trocar `owner_id` para obter acesso indevido.
- [ ] Policies testadas para `select`, `insert`, `update` e `delete`.
- [ ] Testes negativos existem para todas as tabelas expostas.

#### Gate G3 — Segurança antes dos dados reais

- [ ] Matriz de permissões da Fase 0 está integralmente coberta por testes.
- [ ] Testes RLS allow/deny estão verdes.
- [ ] Testes de IDOR/BOLA estão verdes.
- [ ] Nenhum segredo foi enviado ao bundle do navegador.
- [ ] Rotas autenticadas não usam cache compartilhado.
- [ ] Auditoria de segurança da configuração não possui achados críticos.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 4 — Núcleo transacional e regras comerciais

**Estado:** NÃO INICIADA  
**Objetivo:** transformar as regras do protótipo em casos de uso seguros, atômicos e testáveis.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001` / `ADR-007`):** comandos críticos (rotas, conclusão + próximo passo, avanço de etapa, cobranças, arquivamento) já operam em transação PostgreSQL com `app.crm_begin`; **bloqueios reais para G4 (Trilha 3):** unificar os ~55 pontos remanescentes em `supabase-js` sob a camada transacional única e cobrir concorrência/rollback em toda a superfície de escrita.

#### Dependência

- Gate G3 aprovado.

#### Casos de uso obrigatórios

- [ ] Criar empresa, contato, oportunidade e primeiro próximo passo.
- [ ] Pesquisar possíveis duplicidades por CNPJ, telefone e nome normalizado.
- [ ] Unir empresas preservando contatos, negócios, mensagens e histórico.
- [ ] Atualizar cadastro com auditoria de antes/depois.
- [ ] Criar, reagendar, concluir e cancelar atividade.
- [ ] Concluir atividade e criar próximo passo na mesma transação.
- [ ] Validar critérios de saída no servidor antes de mudar etapa.
- [ ] Mudar etapa, fechar histórico, abrir histórico e criar tarefas atomicamente.
- [ ] Colocar em espera com motivo, condição e revisão obrigatórios.
- [ ] Retomar conta em espera.
- [ ] Registrar perda com motivo obrigatório.
- [ ] Registrar primeira venda, fechar aquisição, abrir recorrência e criar pós-venda atomicamente.
- [ ] Registrar recompra e iniciar novo ciclo.
- [ ] Criar e versionar estratégia.
- [ ] Criar, revisar, enviar e decidir proposta.
- [ ] Registrar comentário/cobrança interna.
- [ ] Registrar auditoria pelo servidor para todas as ações críticas.

#### Invariantes obrigatórias

- [ ] Empresa ativa tem responsável.
- [ ] Oportunidade aberta tem funil, etapa, responsável e histórico coerente.
- [ ] Empresa ativa com oportunidade aberta possui próximo passo ou espera válida.
- [ ] Atividade concluída possui resultado.
- [ ] Espera possui data de reavaliação futura no momento da criação.
- [ ] Ganho possui valor, data e responsável.
- [ ] Perda possui motivo.
- [ ] Mudança de etapa inválida nunca pode ser forçada pela interface.
- [ ] Toda operação recebe uma chave de idempotência quando puder ser repetida por rede.
- [ ] Concorrência não cria duas recorrências ou duas atividades obrigatórias iguais.

#### Estratégia de transação e efeitos externos

- [ ] Transações contêm apenas leitura/validação e escrita no banco.
- [ ] Envio de WhatsApp, IA ou outro HTTP nunca ocorre dentro da transação.
- [ ] Efeitos externos são gravados em `outbox_events` na mesma transação do negócio.
- [ ] Worker processa a outbox com tentativas, backoff e dead-letter.

#### Testes e validações

- [ ] Testes unitários das regras puras.
- [ ] Testes de integração dos casos de uso contra banco real local.
- [ ] Testes de rollback: falha no meio não deixa estado parcial.
- [ ] Testes de concorrência e idempotência.
- [ ] Testes de auditoria: autor, origem, antes e depois.
- [ ] Fixtures cobrem os cinco cenários da especificação.

#### Gate G4 — Domínio confiável

- [ ] Todos os casos de uso obrigatórios estão cobertos.
- [ ] Todas as invariantes estão protegidas no servidor ou banco.
- [ ] Operações compostas são atômicas.
- [ ] Auditoria é gerada sem depender do navegador.
- [ ] Suíte unitária e de integração está verde.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 5 — Conversão da interface para dados reais

**Estado:** NÃO INICIADA  
**Objetivo:** preservar a experiência validada substituindo o store de demonstração pelo sistema real.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001`):** todas as telas essenciais já operam sobre o banco real em desktop e 375 px; **bloqueios reais para G5 (Trilha 2 e Trilha 4):** eliminar o carregamento monolítico via `/api/crm/snapshot` (~750 KB, polling de 15 s) e a renderização de ~20 mil nós na Carteira, restringir `store.ts` a estado efêmero de UI e automatizar as 5 jornadas E2E.

#### Dependência

- Gate G4 aprovado.

#### Ordem obrigatória de conversão

1. [ ] Shell autenticado, sessão e navegação.
2. [ ] Cadastro, edição, busca de duplicidade e união de empresa.
3. [ ] Carteira e filtros.
4. [ ] Empresa 360°.
5. [ ] Atividades e Meu Dia.
6. [ ] Kanban e mudança validada de etapa.
7. [ ] Espera, ganho, perda e recorrência.
8. [ ] Estratégia da conta.
9. [ ] Propostas.
10. [ ] Auditoria.
11. [ ] Gestão básica por exceção.

#### Regras da conversão

- [ ] Leituras iniciais ocorrem em Server Components sempre que adequado.
- [ ] Mutações da interface usam Server Actions.
- [ ] Componentes cliente recebem somente dados serializáveis.
- [ ] Zustand mantém apenas filtros temporários, modais, toasts e estados similares.
- [ ] `localStorage` não guarda dados comerciais.
- [ ] Cada tela tem loading, vazio, erro, acesso negado e sucesso.
- [ ] Filtros relevantes aparecem na URL ou em estado persistente controlado.
- [ ] Listas grandes usam paginação.
- [ ] Experiência mobile cobre as tarefas essenciais do vendedor.

#### Testes end-to-end obrigatórios

- [ ] Administrador cria e atribui uma empresa sem duplicar cadastro.
- [ ] Vendedor registra contato, resultado e próximo passo pelo celular.
- [ ] Oportunidade avança apenas após cumprir critérios.
- [ ] Primeira venda cria recorrência e pós-venda.
- [ ] Gestor vê exceções e chega ao registro de origem.
- [ ] Usuário não acessa uma empresa fora de sua carteira alterando a URL.

#### Gate G5 — CRM real utilizável

- [ ] As telas essenciais não dependem mais do store de demonstração.
- [ ] Cinco jornadas end-to-end estão verdes.
- [ ] Desktop e celular foram validados.
- [ ] Erros são apresentados de maneira recuperável.
- [ ] A demonstração original continua disponível apenas como fixture ou ambiente isolado, se necessário.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 6 — Migração piloto e qualidade dos dados

**Estado:** NÃO INICIADA  
**Objetivo:** provar que dados reais cabem no modelo antes de construir relatórios e integrações sobre eles.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001`):** escopo alterado pela decisão de 10/10/2026 de iniciar sem migração do Moskit; a importação validada e idempotente de vendas foi entregue em `SM-2026-12-18-001`. O Gate G6 deve ser reavaliado antes do fechamento de F5 para refletir apenas importações reais necessárias.

#### Dependência

- Gate G5 aprovado.

#### Pipeline obrigatório

1. [ ] Extrair fontes sem alterar os originais.
2. [ ] Armazenar arquivo e checksum do lote.
3. [ ] Normalizar responsáveis, regiões, etapas, marcas, prensas, telefones e CNPJ.
4. [ ] Separar observação, estratégia, histórico e tarefa.
5. [ ] Detectar duplicidades com score e motivo.
6. [ ] Mapear IDs de origem para IDs internos.
7. [ ] Validar linhas antes de gravar.
8. [ ] Importar de forma idempotente em homologação.
9. [ ] Produzir relatório por linha: criada, atualizada, ignorada ou rejeitada.
10. [ ] Reconciliar totais e registros críticos.

#### Amostra mínima

- [ ] 20–50 empresas reais.
- [ ] Pelo menos um caso de cada etapa principal.
- [ ] Pelo menos cinco duplicidades reais ou simuladas de forma representativa.
- [ ] Empresas com e sem CNPJ.
- [ ] Empresas com múltiplos contatos.
- [ ] Histórico, estratégia, tarefas abertas e responsáveis.

#### Gate G6 — Dados reais compatíveis

- [ ] Nenhuma perda silenciosa de dado.
- [ ] Toda rejeição possui motivo legível.
- [ ] Reprocessar o mesmo lote não duplica registros.
- [ ] Totais reconciliados com as fontes.
- [ ] Amostra aprovada pelos responsáveis comerciais.
- [ ] Ajustes necessários ao modelo foram feitos antes do WhatsApp e dashboard.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 7 — WhatsApp por API não oficial, isolada por adaptador

**Estado:** NÃO INICIADA  
**Objetivo:** disponibilizar comunicação real sem tornar o produto dependente do fornecedor temporário.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001` / `ADR-003`):** Stevo operando em produção sobre tabelas temporárias `whatsapp_live_*` com texto, mídia, revogação e fila multiatendente; **bloqueios reais para G7:** migrar para o modelo canônico (`conversations`/`messages`) atrás de contrato interno `WhatsAppProvider`, com outbox dedicada, feature flag por número e testes de contrato.

#### Dependência

- Gate G6 aprovado.
- Prova técnica da Fase 0 aprovada.

#### Contrato interno obrigatório

O restante do Tawper OS conhece apenas um contrato interno equivalente a:

- [ ] conectar e desconectar conta;
- [ ] consultar saúde da conexão;
- [ ] enviar texto;
- [ ] enviar mídia/documento;
- [ ] normalizar webhook recebido;
- [ ] mapear status de mensagem;
- [ ] obter ou baixar mídia;
- [ ] identificar capacidades e limitações do provedor.

Nenhuma tela ou regra comercial importa o SDK do provedor diretamente.

#### Entregáveis

- [ ] Adaptador do provedor não oficial.
- [ ] Route Handler de webhook com validação disponível no provedor.
- [ ] Persistência do payload bruto antes do processamento.
- [ ] Deduplicação por evento externo.
- [ ] Normalização para conversa e mensagem canônicas.
- [ ] Vínculo assistido por telefone com contato e empresa.
- [ ] Atribuição por número e vendedor.
- [ ] Fila/outbox para mensagens de saída.
- [ ] Retentativas com backoff e dead-letter.
- [ ] Status enviado, entregue, lido e falhou quando suportados.
- [ ] Armazenamento privado de anexos.
- [ ] Monitor de sessão, QR/reconexão e alerta de queda.
- [ ] Feature flag por número.
- [ ] Fallback manual para contato quando a API estiver indisponível.
- [ ] Limites de envio conservadores e bloqueio de disparo em massa.
- [ ] Política de retenção e acesso ao conteúdo.
- [ ] Painel mínimo de saúde da integração.

#### Testes obrigatórios

- [ ] Mensagem de entrada cria apenas uma mensagem, mesmo com webhook repetido.
- [ ] Mensagem de saída repetida com a mesma chave não é duplicada.
- [ ] Falha temporária é reenviada dentro do limite.
- [ ] Falha permanente vai para dead-letter e gera alerta.
- [ ] Reconexão não perde nem duplica mensagens.
- [ ] Mídia indisponível não bloqueia o restante da conversa.
- [ ] Número desconhecido permanece desvinculado até decisão do usuário.
- [ ] Usuário sem permissão não acessa conversa de outra carteira.
- [ ] Credenciais e sessão não aparecem no cliente ou nos logs.

#### Piloto obrigatório

- [ ] Um número secundário por pelo menos cinco dias úteis.
- [ ] Volume e falhas registrados.
- [ ] Plano de desconexão e recuperação testado.
- [ ] Expansão número por número, nunca todos simultaneamente.

#### Gate G7 — Comunicação temporária controlada

- [ ] Histórico fica preservado no Tawper, não apenas no provedor.
- [ ] Integração pode ser desligada por feature flag.
- [ ] Nenhuma dependência do provedor vazou para o domínio ou a interface.
- [ ] Idempotência e recuperação passaram nos testes.
- [ ] Piloto foi aceito com riscos documentados.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 8 — Automações e notificações

**Estado:** NÃO INICIADA  
**Objetivo:** automatizar somente regras que já foram comprovadas com dados e usuários reais.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001` / `ADR-006`):** confirmações de visita com fila persistente (`SKIP LOCKED`), notificações de cobrança no sino (`server/nudges.ts`) e lembrete diário de vendedores (desligado por padrão) já existem; **bloqueios reais para G8:** escalonamentos configuráveis ao gestor, resumos semanais, testes temporais completos e ativação segura dos lembretes após a API oficial.

#### Dependência

- Gate G7 aprovado.

#### Entregáveis

- [ ] Atividade vencida.
- [ ] Conta ativa sem próximo passo.
- [ ] Oportunidade estagnada conforme limite da etapa.
- [ ] Cliente sem interação dentro do período definido.
- [ ] Espera com reavaliação vencida.
- [ ] Orçamento próximo do vencimento ou vencido.
- [ ] Escalonamento ao gestor após prazo configurado.
- [ ] Resumo diário por vendedor.
- [ ] Resumo semanal para o gestor.
- [ ] Central de notificações com leitura e link de origem.
- [ ] Agendador, worker, tentativas, dead-letter e observabilidade.
- [ ] Configuração por organização e regra.

#### Regras obrigatórias

- [ ] Jobs são idempotentes.
- [ ] Reexecutar uma janela não duplica alertas.
- [ ] Toda automação registra versão da regra e evidência de origem.
- [ ] Horário e timezone são explícitos.
- [ ] Mensagem externa automática continua desabilitada no Marco A, salvo decisão formal.

#### Gate G8 — Automação confiável

- [ ] Todas as regras têm testes temporais.
- [ ] Reexecução não duplica efeitos.
- [ ] Falhas geram alerta operacional.
- [ ] Usuários confirmaram utilidade e frequência.
- [ ] Não existe automação externa sem autorização explícita.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 9 — Dashboard e gestão por exceção

**Estado:** NÃO INICIADA  
**Objetivo:** produzir indicadores auditáveis apenas sobre dados transacionais estabilizados.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001`):** Painel, Gestão por exceção, Modo TV, Metas com mês de início, orçamento RCA (só gestor) e indicadores CAC/ROI/LTV já operam sobre o banco real; **bloqueios reais para G9:** reconciliação formal por consulta de referência e migração das agregações pesadas para consultas no servidor (**Trilha 2**).

#### Dependência

- Gate G8 aprovado.

#### Indicadores mínimos

- [ ] Contas ativas por vendedor.
- [ ] Empresas por etapa.
- [ ] Contas sem próximo passo.
- [ ] Atividades criadas, concluídas, vencidas e no prazo.
- [ ] Tempo médio por etapa.
- [ ] Estagnação por faixa de dias.
- [ ] Avanço entre etapas.
- [ ] Ganhos e perdas.
- [ ] Conversão geral.
- [ ] Propostas abertas.
- [ ] Recorrentes sem compra na janela.
- [ ] Qualidade cadastral.

#### Regras obrigatórias

- [ ] Fórmula, período, timezone e filtros documentados por indicador.
- [ ] Todo cartão abre exatamente os registros que formam o número.
- [ ] Permissões dos detalhes são iguais às permissões do agregado.
- [ ] Consultas usam índices adequados e paginação.
- [ ] Nenhum indicador financeiro sem fonte oficial aprovada.
- [ ] Dados de teste e produção nunca são misturados.

#### Gate G9 — Números confiáveis

- [ ] Cada indicador foi reconciliado com consulta de referência.
- [ ] Drill-down corresponde ao total exibido.
- [ ] Filtros de período, vendedor, região e funil foram testados.
- [ ] Desempenho atende aos limites definidos na Fase 0/F1.
- [ ] Gestor aprovou as fórmulas.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 10 — UAT, migração final e preparação do corte

**Estado:** NÃO INICIADA  
**Objetivo:** comprovar o sistema completo do Marco A e ensaiar a entrada em produção.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001`):** duas rodadas completas de homologação prática registradas (`SM-2026-12-20-001` e `SM-2026-12-20-002`); **bloqueios reais para G10:** fechamento dos gates anteriores (`G1`–`G9`), runbook de incidentes, teste de carga e ensaio formal de backup/restore e rollback.

#### Dependência

- Gate G9 aprovado.

#### Entregáveis

- [ ] Plano de UAT com responsáveis e massa de teste.
- [ ] Execução dos critérios de aceite da especificação.
- [ ] Ensaio completo de migração em homologação.
- [ ] Relatório de reconciliação por entidade e responsável.
- [ ] Correção de duplicidades e rejeições.
- [ ] Teste de carga proporcional ao volume esperado.
- [ ] Teste de segurança e revisão de permissões.
- [ ] Teste de backup e restauração final.
- [ ] Plano de congelamento das fontes antigas.
- [ ] Plano de corte com horários e responsáveis.
- [ ] Plano de rollback com limite de decisão.
- [ ] Runbook de incidentes.
- [ ] Material de treinamento e suporte.
- [ ] Termos e política de privacidade aplicáveis.

#### Critérios de severidade

- `P0`: perda/vazamento de dados ou sistema indisponível — impede o corte.
- `P1`: fluxo essencial bloqueado — impede o corte.
- `P2`: fluxo possui alternativa segura — pode cortar apenas com aceite registrado.
- `P3`: melhoria visual ou de conveniência — vai para backlog.

#### Gate G10 — Autorização de produção

- [ ] Nenhum defeito P0 ou P1 aberto.
- [ ] Defeitos P2 aceitos e com prazo.
- [ ] Migração ensaiada e reconciliada.
- [ ] Rollback testado.
- [ ] Usuários-chave treinados.
- [ ] Go/no-go aprovado formalmente.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 11 — Piloto, produção e estabilização

**Estado:** NÃO INICIADA  
**Objetivo:** colocar o Marco A em uso real de forma gradual e observável.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001`):** ambiente de produção já opera com ~456 empresas e ~1.369 atividades; **bloqueios reais para G11:** aprovação de `G10`, observabilidade com alertas ativos e janela medida de 30 dias sem P0/P1 recorrentes.

#### Dependência

- Gate G10 aprovado.

#### Sequência

1. [ ] Congelar fontes antigas conforme plano.
2. [ ] Executar migração final.
3. [ ] Reconciliar totais antes de liberar acesso.
4. [ ] Liberar dois usuários e um número de WhatsApp.
5. [ ] Acompanhar por cinco dias úteis.
6. [ ] Corrigir problemas críticos.
7. [ ] Expandir usuários e números gradualmente.
8. [ ] Manter acompanhamento intensivo por 30 dias.

#### Métricas de estabilização

- [ ] Disponibilidade.
- [ ] Erros por fluxo.
- [ ] Latência das páginas e ações essenciais.
- [ ] Filas pendentes e dead-letter.
- [ ] Saúde das conexões de WhatsApp.
- [ ] Mensagens duplicadas ou perdidas.
- [ ] Atividades sem próximo passo.
- [ ] Divergências de permissão.
- [ ] Adoção por usuário.

#### Gate G11 — Marco A estabilizado

- [ ] Trinta dias sem defeito P0 aberto.
- [ ] Nenhum P1 recorrente.
- [ ] Backups e restauração continuam válidos.
- [ ] Filas e webhooks estão saudáveis.
- [ ] Operação consegue trabalhar sem planilha paralela para o escopo migrado.
- [ ] Responsável comercial aceita o Marco A.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 12 — Migração para WhatsApp oficial

**Estado:** NÃO INICIADA  
**Objetivo:** substituir o provedor temporário sem reconstruir o CRM ou perder o histórico interno.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001`):** ainda não iniciada (prioridade de Fase 2 operacional em `docs/fase-2.md`); depende de verificação da conta Meta Business, aprovação de templates e adaptador `MetaCloudWhatsAppProvider`.

#### Dependência

- Gate G11 aprovado.
- Empresa, números e conta Meta aptos para a API oficial.

#### Entregáveis

- [ ] Revisão da documentação e changelog oficiais no início da fase.
- [ ] Cadastro empresarial, números e permissões aprovados.
- [ ] Consentimentos e categorias de mensagem formalizados.
- [ ] Templates necessários aprovados.
- [ ] Adaptador `MetaCloudWhatsAppProvider` implementado no mesmo contrato interno.
- [ ] Mapeamento de status e erros oficiais para estados canônicos.
- [ ] Validação de assinatura dos webhooks.
- [ ] Controle da janela de atendimento e uso de templates.
- [ ] Caminho de escalonamento para atendimento humano.
- [ ] Feature flag de provedor por número.
- [ ] Plano de migração e rollback número por número.
- [ ] Desligamento e revogação das credenciais do provedor antigo.

#### Testes obrigatórios

- [ ] Mesma suíte de contrato executada contra os dois adaptadores.
- [ ] Histórico anterior permanece acessível.
- [ ] Troca de provedor não altera empresa, contato ou conversa canônica.
- [ ] Mensagens em trânsito são conciliadas no corte.
- [ ] Templates e janela de atendimento bloqueiam envio inválido.
- [ ] Rollback foi ensaiado antes do primeiro número real.

#### Gate G12 — Provedor oficial estabilizado

- [ ] Todos os números planejados foram migrados.
- [ ] Provedor temporário está sem tráfego e sem credenciais ativas.
- [ ] Métricas e alertas oficiais estão operacionais.
- [ ] Nenhuma perda de histórico ou vínculo.
- [ ] Operação aceitou a nova conexão.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 13 — IA assistiva

**Estado:** NÃO INICIADA  
**Objetivo:** adicionar inteligência somente depois de existir contexto real, governado e avaliável.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001` / `ADR-004` / `ADR-005`):** fundação antecipada com 14 especialistas registrados, RAG híbrido, agente interno no WhatsApp com confirmação explícita e contexto limitado (< 100k chars); **bloqueios reais para G13:** conjunto de avaliação anonimizado, métricas de qualidade/custo e gestão estável de quota da OpenAI.

#### Dependências

- Gate G11 aprovado.
- Volume mínimo de conversas e atividades reais definido e atingido.
- Política de dados e fornecedor de IA aprovados.

#### Ordem obrigatória

1. [ ] Conjunto de avaliação anonimizado e aprovado.
2. [ ] Resumo de conversa sem escrita automática.
3. [ ] Extração de compromissos, datas e dados técnicos com confirmação.
4. [ ] Sugestão de próximo passo com confirmação.
5. [ ] Resumo diário e semanal.
6. [ ] Copiloto estratégico com fontes exibidas.
7. [ ] Somente depois, avaliar mensagens externas autorizadas.

#### Controles obrigatórios

- [ ] Prompt e modelo versionados.
- [ ] Input e output estruturados e validados.
- [ ] Confirmação humana para alterações comerciais.
- [ ] Evidências utilizadas exibidas ao usuário.
- [ ] Proteção contra invenção de dados ausentes.
- [ ] Métricas de qualidade, latência, custo e rejeição.
- [ ] Redação/minimização de dados conforme política.
- [ ] Feature flag e fallback sem IA.

#### Gate G13 — IA confiável para assistência

- [ ] Avaliação atinge limites acordados por caso de uso.
- [ ] Nenhuma escrita crítica ocorre sem aprovação humana.
- [ ] Custos e limites estão monitorados.
- [ ] Usuários entendem que a saída é uma sugestão.
- [ ] Desligar a IA não interrompe o CRM.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

### Fase 14 — Gestão avançada e ecossistema

**Estado:** NÃO INICIADA  
**Objetivo:** evoluir recursos que dependem de fontes e operação estabilizadas.

> **Situação real em 22/12/2026 (`SM-2026-12-22-001`):** parcialmente antecipada com Rotas + Google Maps, Modo TV e CAC/ROI/LTV iniciais (`SM-2026-12-18-001`); **bloqueios reais para G14:** fontes oficiais de margem/custo real, integração direta WinThor e ativação da Google Places API (`docs/fase-2.md`).

#### Dependências

- Gate G11 aprovado.
- Fonte oficial de cada indicador adicional definida.

#### Entregas possíveis, cada uma com subgate próprio

- [ ] Rotas, mapas e sequência de visitas.
- [ ] Custos de quilometragem e viagem.
- [ ] Modo TV avançado.
- [ ] Receita, margem e recorrência financeira.
- [ ] CAC, ROI e LTV.
- [ ] Agenda e e-mail.
- [ ] Rastreamento de veículos.
- [ ] Aplicativo móvel dedicado, se ainda necessário.

Nenhum indicador financeiro será implementado antes de definir fonte, periodicidade, reconciliação e proprietário do dado.

#### Gate G14 — Visão completa

- [ ] Cada módulo possui fonte confiável, testes, observabilidade e aceite.
- [ ] Indicadores reconciliam com os sistemas de origem.
- [ ] Custos operacionais estão documentados.
- [ ] Documentação final e treinamento estão atualizados.

**Aprovado por:** —  
**Data:** —  
**Evidências:** —

---

## 11. Definition of Done global

Além do gate específico, toda entrega deve satisfazer:

- [ ] Requisito e critério de aceite identificados.
- [ ] Input validado no servidor.
- [ ] Autenticação e autorização verificadas no servidor.
- [ ] RLS/grants revisados quando houver acesso a dados.
- [ ] Regras críticas cobertas por teste unitário ou de integração.
- [ ] Jornada crítica coberta por teste end-to-end quando aplicável.
- [ ] Migração de banco reproduzível quando houver alteração de schema.
- [ ] Índices e planos das queries relevantes revisados.
- [ ] Estados de loading, vazio, erro e acesso negado tratados.
- [ ] Logs e métricas suficientes para diagnosticar falha.
- [ ] Nenhum segredo ou dado sensível indevido em logs/cliente.
- [ ] Acessibilidade e uso mobile verificados quando houver interface.
- [ ] Documentação atualizada.
- [ ] Rollback ou mitigação descritos.
- [ ] `lint`, typecheck, testes e build aprovados.
- [ ] Aceite funcional registrado.

---

## 12. Estratégia de testes

### 12.1 Pirâmide mínima

- **Unitários:** datas, normalização, critérios, cálculos e regras puras.
- **Banco:** constraints, funções, migrations, RLS e grants.
- **Integração:** casos de uso contra PostgreSQL real local.
- **Contrato:** todos os adaptadores de WhatsApp obedecem ao mesmo contrato.
- **End-to-end:** jornadas do vendedor, gestor e administrador.
- **Carga:** Carteira, Meu Dia, Kanban, dashboard, webhooks e workers.
- **Recuperação:** backup, restore, reprocessamento e rollback.

### 12.2 Cenários permanentes de regressão

1. Lead desconhecido vira empresa sem duplicidade e recebe primeiro próximo passo.
2. Cliente em homologação aguarda medidas e não avança sem critério.
3. Produto aprovado recebe orçamento e follow-up.
4. Primeira venda abre recorrência e pós-venda.
5. Cliente estagnado gera alerta e aparece para o gestor.
6. Cliente em espera reaparece na data de revisão.
7. Vendedor não acessa carteira alheia.
8. Webhook duplicado não duplica mensagem.
9. Job repetido não duplica atividade ou notificação.
10. Importação repetida não duplica empresa.

---

## 13. Estratégia de migrations e compatibilidade

1. Toda alteração de schema nasce em migration versionada.
2. Migration aplicada em ambiente compartilhado nunca é editada.
3. Mudanças destrutivas usam expandir → migrar → validar → contrair.
4. Colunas novas entram opcionais ou com default seguro antes de se tornarem obrigatórias.
5. Código compatível com schema antigo e novo é publicado antes da remoção.
6. Backfill é observável, reiniciável e idempotente.
7. Constraints pesadas são validadas de modo seguro para o volume existente.
8. Toda chave estrangeira relevante recebe índice.
9. Cada release registra versão do app e versão das migrations.
10. Produção nunca é o primeiro ambiente a executar uma migration.

---

## 14. Estratégia de WhatsApp sem aprisionamento

### 14.1 Modelo canônico

O Tawper guarda sua própria representação de:

- conta/número conectado;
- conversa;
- participantes;
- mensagem;
- anexo;
- status de entrega;
- evento recebido;
- tentativa de envio;
- consentimento;
- vínculo com empresa, contato e responsável.

### 14.2 Dados específicos do provedor

Devem ficar restritos a `integration_accounts`, `external_identities`, `inbound_events` e metadados técnicos controlados:

- nome do provedor;
- ID da instância;
- ID externo da mensagem;
- ID externo da conversa;
- payload bruto;
- capacidades;
- credenciais criptografadas ou referência ao cofre de segredos.

### 14.3 Regra de migração

Trocar de provedor só pode exigir:

1. adicionar um novo adaptador;
2. configurar contas e credenciais;
3. executar a mesma suíte de contrato;
4. migrar número por feature flag;
5. reconciliar mensagens em trânsito;
6. desativar o adaptador anterior.

Se a troca exigir alterar telas, contatos, empresas ou regras comerciais, a abstração da Fase 7 foi considerada incorreta e o gate não deve ser aprovado.

---

## 15. Segurança e LGPD

- [ ] Base legal e finalidades documentadas.
- [ ] Consentimento de contato registrado quando aplicável.
- [ ] Política de retenção por categoria de dado.
- [ ] Processo de acesso, correção, exportação e exclusão.
- [ ] Minimização de conteúdo enviado para IA e integrações.
- [ ] Criptografia em trânsito e proteção de segredos.
- [ ] Menor privilégio em banco, storage e provedores.
- [ ] Auditoria de acesso administrativo.
- [ ] Plano de resposta a incidente.
- [ ] Contratos e subprocessadores registrados.
- [ ] Backup com acesso restrito e retenção definida.

---

## 16. Observabilidade mínima

O sistema não entra em produção sem conseguir responder:

- a aplicação está disponível?
- o banco está saudável?
- autenticação está falhando?
- qual usuário e correlation ID executaram a ação?
- há migrations pendentes?
- webhooks estão chegando?
- eventos estão duplicando?
- mensagens estão presas na fila?
- qual número de WhatsApp caiu?
- jobs executaram no horário?
- existem dead-letters?
- qual release introduziu o erro?
- o backup mais recente é restaurável?

Alertas devem ter responsável, canal e procedimento de resposta.

---

## 17. Riscos permanentes

| Risco | Impacto | Responsável | Mitigação obrigatória |
|---|---|---|---|
| Bloqueio ou instabilidade da API não oficial (Stevo) | Alto | Phedro Borges / Engenharia | adaptador `WhatsAppProvider`, feature flag, teto de 1.000 msgs/dia útil, lembretes desligados por padrão, STProxy e migração para API oficial na F12 |
| Dados inconsistentes de planilhas/importações | Alto | Administrador / Engenharia | pipeline idempotente, conferência antes de gravar, relatório por linha e reconciliação |
| Permissão aplicada apenas na camada Node (`service_role`) | Crítico | Engenharia | convergência da Trilha 3 (`ADR-002`): RLS ativa no app, autoria completa e testes negativos/IDOR |
| Gargalo do snapshot completo + polling de 15 s | Alto | Engenharia | convergência da Trilha 2: virtualização da Carteira, paginação por cursor e leituras sob demanda |
| Regressões em arquivos monolíticos (> 1.000 linhas) | Médio | Engenharia | convergência da Trilha 4: extrações puras cobertas por testes e CI |
| Duas ações simultâneas criarem registros duplicados | Alto | Engenharia | constraints, transação (`app.crm_begin`), idempotência e testes de concorrência |
| Dashboard divergir da operação | Alto | Gestor / Engenharia | fonte transacional, fórmula documentada e drill-down |
| IA inventar dados, estourar contexto ou ficar sem quota | Alto | Phedro Borges / Engenharia | contexto limitado (< 100k chars), output estruturado, confirmação humana e monitoramento de quota OpenAI |
| Escopo da demo ou antecipações confundidos com gate aprovado | Alto | Phedro Borges | rebaseline `SM-2026-12-22-001` e gates rigorosos deste documento |
| Dependência de uma pessoa | Médio | Phedro Borges | runbooks, documentação, CI e ambientes reproduzíveis |
| Falha sem diagnóstico | Alto | Engenharia | logs, métricas, correlation ID, filas e alertas |
| Migration destrutiva | Crítico | Engenharia | expand/migrate/contract, backup, ensaio e rollback |

---

## 18. Controle de mudanças e prevenção de retrabalho

Não é permitido alterar silenciosamente uma decisão de fase concluída.

### 18.1 Quando abrir uma solicitação de mudança

- nova necessidade contradiz uma invariante aprovada;
- alteração de provedor modifica contrato interno;
- dados reais não cabem no modelo aprovado;
- regra comercial aprovada estava incorreta;
- requisito legal ou de segurança exige mudança;
- uma fase futura revela ausência estrutural anterior.

### 18.2 Conteúdo obrigatório

```text
ID:
Data:
Solicitante:
Problema observado:
Decisão anterior afetada:
Fases e dados afetados:
Alternativas avaliadas:
Opção escolhida:
Plano de migration/backfill:
Plano de teste:
Plano de rollback:
Aprovador:
```

### 18.3 ADRs

Decisões arquiteturais duráveis devem ser registradas em `docs/adr/` com contexto, decisão, consequências e alternativas. O número do ADR deve ser citado neste plano e no pull request correspondente.

---

## 19. Registro de execução

Atualizar esta tabela sempre que uma fase mudar de estado.

| Data | Fase | Estado anterior | Estado novo | Responsável | Evidência/observação |
|---|---|---|---|---|---|
| 23/09/2026 | F0 | NÃO INICIADA | PRONTA PARA INICIAR | — | Plano mestre criado |
| 24/09/2026 | F0 | PRONTA PARA INICIAR | EM ANDAMENTO | Codex | Painel visual do plano concluído e validado em `/implementacao`; F0 permanece aberta até o Gate G0 |
| 10/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Ágato (Brain) | Revisão do estado real. Nenhum entregável novo pôde ser marcado: os rascunhos existentes (funis, dicionário, prova da Stevo, ADR-001) aguardam aprovação ou evidência. Trabalho fora da F0 encontrado no repositório: schema da F2 (coberto pela `supabase/SOLICITACAO_MUDANCA.md`, SM-2026-10-07-001); app ligado ao Supabase (commit `2c7e798`) e Central de Conversas com WhatsApp real (commit `a870abc`), ambos sem solicitação de mudança registrada |
| 10/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Ágato (Brain) | Phedro Borges confirmou `docs/adr/talper-especificacao-fluxos.md` como fonte das regras de produto e decidiu: sistema começa do zero, sem migração do Moskit agora; inventário de números do piloto dispensado; prova da Stevo dada como feita; indicadores do primeiro dashboard são os da especificação. Fechados 9 entregáveis, 1 validação e 10 decisões pendentes. A decisão de não migrar afeta a Fase 6 (migração piloto) e o item "importação validada" do Marco A, a rever antes do G5 |
| 10/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Ágato (Brain) | Decisões de Phedro Borges: usuário inicial único `dev@tawper.com.br` (administrador); regra de urgência por calor e tempo sem contato (especificação 6.4); fonte oficial de venda e faturamento é o próprio sistema (11.3); gates aprovados pela própria equipe. ADR-001 aprovada. Fechados mais 5 entregáveis e 3 decisões pendentes |
| 14/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Carlos Lisboa | SM-2026-10-14-001 e ADR-003: um número Stevo para vários atendentes. Central de Conversas ganhou responsável por conversa, fila, assumir/liberar/transferir, atribuição pela carteira, autor e assinatura nas mensagens enviadas e cache do status da Stevo. Migration 0013. Lint e build aprovados; teste com a Stevo real pendente no EasyPanel. Regulariza a Central de Conversas ao vivo (commit `a870abc`) |
| 14/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Carlos Lisboa | Envio e atribuição confirmados em produção. `DATABASE_URL` trocada para o pooler IPv4 do Supabase (o host direto só tem IPv6). Complemento da SM-2026-10-14-001: áudio, imagem, vídeo e documento recebidos aparecem na conversa; grupos fora do atendimento. Migration 0014 |
| 14/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Carlos Lisboa | Complemento da SM-2026-10-14-001: envio de documento, imagem, vídeo e áudio gravado pela Central de Conversas, com ffmpeg na imagem para converter o áudio. Envio de imagem e PDF testado contra a Stevo real; áudio gravado pendente de teste no EasyPanel |
| 15/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Carlos Lisboa | Complemento da SM-2026-10-14-001: apagar mensagem (para mim e para todos) e apagar conversa na Central de Conversas; "apagar para todos" feito no celular espelhado pelo webhook. Migration 0015. Typecheck e build aprovados; teste contra a Stevo pendente no EasyPanel |
| 19/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | SM-2026-10-19-001 e ADR-004: fundação multiagente antecipada sem iniciar formalmente a F13. Assistente com blocos visuais e comparativos; copiloto reconciliado com contatos canônicos; roteamento multi-provedor; schema de runs, passos, memória, RAG híbrido, avaliação e custo; outbox com claim, backoff e dead-letter para IA/automações aprovadas. Testes unitários, lint dos arquivos alterados, typecheck e build aprovados. Migration pendente de homologação porque o Supabase local/Docker não está disponível. |
| 19/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | SM-2026-10-19-002 / ADR-004: dez recursos restantes migrados para especialistas registrados, versionados, com contratos determinísticos, fallback, telemetria e política de modelo própria. Conversas não executa efeitos externos; Operações exige aprovação humana e idempotência na outbox. Testes e validações registrados em `docs/evidencias/2026-10-19-agentes-ia-restantes.md`; migrations seguem pendentes de homologação local. |
| 19/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | Complemento de validação da SM-2026-10-19-002: 14 agentes revisados; 35 testes, typecheck, lint e build aprovados; OpenAI real respondeu JSON válido; migrations reaplicadas do zero no Supabase local; RLS, busca híbrida, claim, backoff, recuperação de lease e dead-letter aprovados. Corrigidos contratos permissivos, roteamento de automação, ativação insegura por ausência de flag, lease da outbox e dependências de produção vulneráveis. Evidência consolidada em `docs/evidencias/2026-10-19-agentes-ia-restantes.md`. F0 permanece ativa e F13 não foi iniciada. |

| 19/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | SM-2026-10-19-003 / ADR-005: Agente Geral interno de leitura preparado para o WhatsApp dedicado. Allow-list por ambiente, escopo por carteira, sessão própria, resposta visual, outbox com idempotência/retentativa e worker protegido. Reset integral do banco, RLS/privilégios, 51 testes, typecheck, lint, build e fluxo ponta a ponta com Stevo simulada aprovados. Evidência em `docs/evidencias/2026-10-19-agente-geral-whatsapp-leitura.md`. Ativação externa depende do QR code e dos segredos na Stevo/EasyPanel; F0 permanece ativa. |
| 19/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | SM-2026-10-19-004 / ADR-005: validação real identificou que a instância SM v2 mantém um único webhook e que a renovação da Central de Conversas substituía a rota exclusiva do agente. Entrada de transporte unificada, com autorização, sessão, memória e outbox do agente ainda isoladas. Nenhuma migration ou reprocessamento de mensagens antigas; F0 permanece ativa. |
| 19/10/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | SM-2026-10-19-005 / ADR-004 / ADR-005: Agente Geral passou a propor e, após confirmação explícita, executar mudança de etapa, conclusão e criação de tarefa no sistema e WhatsApp. Requisitos, carteira, autor, prazo e estado são revalidados no servidor; WhatsApp consome a proposta uma única vez. Sem migration; evidência em `docs/evidencias/2026-10-19-acoes-confirmadas-agente.md`. F0 permanece ativa. |

| 16/11/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | SM-2026-11-16-001: manutenção da demo autorizada por Phedro; corrigido seletor instável do Zustand que derrubava Meu Dia (React #185), consultas do CRM em paralelo e seed aditivo. 221 testes, typecheck, lint e build aprovados; leitura real sem escrita; carga e repetição verificadas em PostgreSQL embutido (PGlite), preservando cliente existente. Nenhum gate concluído. |

| 16/11/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | SM-2026-11-16-002: confirmações de visitas e agendador de lembretes autorizados por Phedro; ADR-006. 227 testes, typecheck, lint e build aprovados. Migration aditiva validada em PGlite e aplicada ao banco; acesso anônimo recusado nas duas novas tabelas. Teste real autorizado: Carlos Lisboa, visita comercial em 17/11 às 15h. Aceite ponta a ponta após publicação; nenhum gate concluído. |

| 16/11/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | Manual operacional solicitado por Phedro: `docs/manual/manual-tawper.html`, 22 capítulos, exemplos, 18 ferramentas, permissões e limites conferidos no código local. Guia de atualização e verificador sem navegador incluídos. Estrutura, links internos e comportamento de busca/apresentação/navegação verificados; sem nova validação visual ou de produção, alteração de banco ou envio de mensagens nesta etapa. Nenhum gate concluído. |

| 16/11/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | Manual v1.1: identidade corrigida conforme a pasta de apresentação indicada por Phedro. Fonte Manrope, logo e fotografia originais incorporados, cores e composição editorial aplicadas; navegação e conteúdo mantidos. Assets conferidos por hash, HTML e comportamentos verificados sem navegador. Sem alteração do aplicativo/banco ou conclusão de gate. |

| 16/11/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | Manual v2.0 solicitado por Phedro: 22 aulas com reconstruções didáticas de interfaces, diagramas, exemplos preenchidos e controles locais. Referência operacional preservada por capítulo. Renderização local desktop/celular, imagens, arraste com requisitos, abas, roteiro, cálculos, conversas, cenários e impressão verificados; requisições HTTP(S) bloqueadas. Sem ações no CRM ou conclusão de gate. |

| 16/11/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | Manual v3.0 corrigido após orientação de Phedro: removidos apêndice técnico, nomes internos e interfaces recriadas. Incorporadas 34 capturas do próprio aplicativo, mantendo os componentes, gráficos, Poppins, logo e cores do projeto. Capturas locais com base demonstrativa e integrações isoladas; mapa ativo de captura anterior do sistema. Galerias, ampliação, busca, apresentação, impressão, desktop/celular e integridade das imagens validados. Sem alteração do aplicativo, escrita no banco ou conclusão de gate. |

| 16/11/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | Central de ajuda reformulada conforme orientação de Phedro: 44 artigos de uso em 10 categorias, busca, links por assunto, passos, fluxos conceituais em HTML, exemplos anônimos, dúvidas e resultado esperado. Capturas e materiais anteriores separados da pasta de entrega; sem telas simuladas, nomes/contatos da equipe ou clientes, credenciais ou documentação técnica no conteúdo visível. Verificações de privacidade, navegação de todos os artigos, celular, desktop e impressão aprovadas. Arquivo independente; não publicado e sem alteração da aplicação ou conclusão de gate. |

| 16/11/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | Ajuda integrada por solicitação de Phedro: rota /ajuda no layout autenticado, item acima de Configurações nos menus desktop e celular, disponível aos quatro perfis. Mesmo conteúdo HTML editorial, sem iframe, imagens de telas ou dados operacionais; estilos isolados e ouvintes removidos ao sair. Geração sincroniza central independente e aplicação. Build, tipos, lint dos arquivos alterados e teste local de navegação, perfis, busca, links diretos, menu recolhido, celular, reentrada e impressão aprovados. Lint geral mantém cinco erros preexistentes em cadastro/mapa e avisos de outros módulos. Sem publicação em produção ou conclusão de gate. |

| 16/11/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | Ajuda sincronizada com as atualizações da main antes do envio solicitado por Phedro. Conteúdo ajustado à permissão adicional de administrador e às apresentações Executiva (9 slides) e Completa (34 slides). Build, tipos, lint dos arquivos alterados, verificação de privacidade e integração desktop/celular com quatro perfis revalidados. Evidência local anterior de visitas preservada fora do commit da ajuda. Nenhum gate concluído. |

| 18/12/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Claude | [SM-2026-12-18-001](docs/changes/SM-2026-12-18-001-entrega-revisao-1-0.md): entrega da revisão 1.0 pedida por Phedro (reunião de 17/11 com o Murilo). Rotas com várias empresas e local real, cadastro mínimo de 8 itens com tarefa única, classes A/B/C e conta foco, lembrete dos vendedores desligado por padrão, importação de vendas com conferência, orçamento dos RCAs (só gestor) e indicadores CAC/ROI/LTV no Painel; meta com mês de início. Migrations 0031 a 0034 aplicadas em 18/12 com autorização de Phedro (68 tarefas de CNPJ juntadas, rotas Goiás e Espírito Santo padronizadas). Deploy automático da produção ligado (webhook do GitHub). 237 testes, typecheck, lint e build aprovados; revisão visual em 375 px e 1440 px. Fase 2 listada em `docs/fase-2.md`. Nenhum gate concluído. |
| 19/12/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Codex | [SM-2026-12-19-001](docs/changes/SM-2026-12-19-001-correcao-crm.md) · Manutenção isolada da revisão 1.0. [Evidências locais](docs/evidencias/2026-12-19-correcao-crm.md) e [ADR-007 proposta](docs/adr/ADR-007-comandos-crm-e-auditoria.md). Sem publicação ou aprovação de gate. |
| 20/12/2026 | F0 | EM ANDAMENTO | EM ANDAMENTO | Claude | [SM-2026-12-20-001](docs/changes/SM-2026-12-20-001-homologacao-pratica.md) e [SM-2026-12-20-002](docs/changes/SM-2026-12-20-002-homologacao-rodada-2.md): duas rodadas de homologação prática ponta a ponta (528 empresas fictícias, 8 perfis). Corrigidos MoneyInput pt-BR, `geo_precision`, data local de rota, encerramento de tarefas ao arquivar, `server/nudges.ts` (Cobrar + sino), limite de contexto da IA (< 100k chars), dias úteis (`relUtil`), validação de e-mail e CEP geral. 298 testes aprovados; bloqueio externo de quota OpenAI e pendências registradas para Fase 2. Nenhum gate concluído. |
| 22/12/2026 | F0 | EM ANDAMENTO | EM VALIDAÇÃO | Antigravity | [SM-2026-12-22-001](docs/changes/SM-2026-12-22-001-reconciliacao-plano-v1.md): Trilha 1 de reconciliação do plano com a Revisão 1.0. Atualizado `supabase/DICIONARIO.md` até migration `0034`, criada `ADR-002`, completada `ADR-003` (capacidades/limites da Stevo), criada `docs/lgpd-politica-inicial.md`, fechadas as 3 decisões restantes da seção 20 (1.000 msgs/dia útil, retenção 5/2 anos, telas < 2 s / RTO 4 h / RPO 24 h) e mapeadas dívidas das fases `F1`–`F14` para as Trilhas 2, 3 e 4. F0 aguarda aprovação formal do Gate G0 por Phedro Borges. |
| 22/12/2026 | F0 | EM VALIDAÇÃO | CONCLUÍDA | Phedro Borges | Gate G0 aprovado formalmente por Phedro Borges após conferência cruzada do `DICIONARIO.md` contra o DDL das 38 migrations e validação dos documentos de governança (`ADR-001`–`ADR-003`, `lgpd-politica-inicial.md`, `SM-2026-12-22-001`). |
| 22/12/2026 | F1 | NÃO INICIADA | EM ANDAMENTO | Antigravity | Fase 1 iniciada após Gate G0. Criado pipeline de CI em `.github/workflows/ci.yml` (Node 22, typecheck, lint, Vitest, build, comandos em PostgreSQL efêmero e guardas contra vazamento de segredos/admin no cliente). Próximo passo: validar CI verde no GitHub e avançar nos bloqueios restantes da F1 / Trilha 3. |
| 22/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-22-002](docs/changes/SM-2026-12-22-002-autoria-auditoria-trilha-3.md): Etapa 3.1 da Trilha 3 (antecipação controlada de F3/F4). Criada migration aditiva `0035` (`app.actor_uid()` e `app.current_actor_type()` lendo `x-tawper-actor` somente sob `service_role`, com precedência de `auth.uid()` e `app.crm_begin`), blindado `web/src/lib/supabase/admin.ts` com `server-only`, criado `actor-context.ts` (`AsyncLocalStorage`) ligado às 12 rotas autenticadas de gravação (incluindo `withSession` no `POST /api/whatsapp/ia-sessions`) e adicionados testes unitário e SQL (`actor-context.test.ts`, `audit-actor-sql.test.ts`). Validado localmente: `typecheck` aprovado, `302` testes aprovados / `8` ignorados (0 falhas), `lint` com 0 erros e guarda `server-only` aprovada; `next build` (Turbopack) falhou no ambiente local por panic no worker CSS (`globals.css`), pendente confirmação no Docker/CI (Node 22) e aplicação da migration `0035` no banco. Nenhum gate concluído. |
| 22/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-22-003](docs/changes/SM-2026-12-22-003-rls-e-seguranca-trilha-3.md): Etapa 3.2 da Trilha 3 (alinhamento de RLS, `withActorTx` e correção de brechas IDOR/cache). Criada migration aditiva `0036` (alinha `app.is_admin`/`app.is_manager` a `memberships.is_admin`, estende `app.can_see_company`/`app.can_edit_company` a `sales_route_companies` e `opportunities.owner_id`, e impede troca de `owner_id` por não-gestor), criado `web/src/server/db/actor-tx.ts` (`TAWPER_ENFORCE_DB_RLS=true` pós-0036) adotado em `nudges.ts` e `audit-query.ts`, corrigido vazamento por cache antes de auth e falta de `requireManager` em `/api/whatsapp/ia-sessions`, aplicado filtro de carteira/fila no servidor em `/api/whatsapp/live` (`live-scope.ts`) e `Cache-Control: private, no-store` nas rotas sensíveis. Validado: `typecheck` aprovado, `308` testes aprovados / `9` ignorados (`api-idor.test.ts` + `rls-matrix.test.ts` pronto no `test-crm-postgres.sh`), `lint` com 0 erros. Nenhum gate concluído. |
| 23/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-23-001](docs/changes/SM-2026-12-23-001-escala-carteira-snapshot-pulse.md): Trilha 2 (performance da Carteira, snapshot enxuto e pulso leve de sincronização). Carteira convertida para fatiamento progressivo de 50 contas (`window-slice.ts`, `IntersectionObserver`, `content-visibility: auto` e pré-indexação de `supportIds`), snapshot em `crm.ts` enxugado com projeções explícitas + `audit_events` reduzido de 800 para 150 linhas recentes + TTL de 30 s, e criado endpoint leve `GET /api/crm/pulse` (~150 bytes) ligado ao `CrmSync` para eliminar leituras completas do CRM a cada 15 s quando nada mudou. Nenhum gate concluído. |
| 23/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-23-002](docs/changes/SM-2026-12-23-002-trilha-4-modularizacao-propostas.md): Trilha 4 (Parte 1) — decomposição pura de `web/src/lib/proposal.ts` (1.200 linhas) em 6 módulos coesos em `web/src/lib/proposals/` (`model.ts`, `pdf-primitives.ts`, `slides-intro.ts`, `slides-portfolio.ts`, `slides-commercial.ts`, `pdf-builder.ts`), preservando `proposal.ts` como fachada compatível e mantendo arquivos de IA intocados durante trabalho paralelo. Nenhum gate concluído. |
| 23/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-23-003](docs/changes/SM-2026-12-23-003-trilha-4-modularizacao-tela-propostas.md): Trilha 4 (Parte 2) — `web/src/app/(app)/propostas/page.tsx` (1.361 linhas) decomposto em componentes coesos sob `web/src/app/(app)/propostas/_components/` + testes unitários dos utilitários puros (`assets.test.ts`). Refatoração pura sem alterar comportamento, banco ou arquivos de IA. Nenhum gate concluído. |
| 23/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | Entregáveis de código e governança da Fase 1 concluídos: páginas base (`error.tsx`, `not-found.tsx`, `(app)/error.tsx`, `(app)/loading.tsx`, `(app)/acesso-negado/page.tsx`), correlação `x-request-id` no `middleware.ts`, logger estruturado com redação de segredos (`server/observability/logger.ts` + testes) e `docs/governanca-engenharia.md`. Gate G1 segue aberto aguardando CI verde no GitHub (`workflow` scope), homologação dedicada e ensaio prático de restore. |
| 23/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-23-005](docs/changes/SM-2026-12-23-005-trilha-4-modularizacao-store.md): Trilha 4 (Parte 3) — decomposição pura de `web/src/lib/store.ts` (1.134 linhas) em 5 módulos coesos em `web/src/lib/store-modules/` (`types.ts`, `helpers.ts`, `sync.ts`, `slices-core.ts`, `slices-commercial.ts`), preservando `store.ts` como composição/fachada compatível (78 linhas). Encerra todos os arquivos > 1.000 linhas fora do núcleo de IA. Nenhum gate concluído. |
| 23/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-23-006](docs/changes/SM-2026-12-23-006-trilha-4-modularizacao-ia-sessions.md): Trilha 4 (Parte 4) — decomposição pura de `web/src/lib/ia-sessions.ts` (1.184 linhas) em 4 módulos coesos em `web/src/lib/ia-sessions-modules/` (`types.ts`, `evaluation.ts`, `summary.ts`, `demo.ts`), preservando `ia-sessions.ts` como fachada compatível. Nenhum gate concluído. |
| 23/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-23-007](docs/changes/SM-2026-12-23-007-trilha-4-modularizacao-ia-route.md): Trilha 4 (Parte 5) — decomposição pura de `web/src/app/api/whatsapp/ia-sessions/route.ts` (1.020 linhas) em 3 módulos irmãos (`mappers.ts`, `loader.ts`, `actions.ts`), preservando `route.ts` como borda HTTP enxuta (~85 linhas). Nenhum gate concluído. |
| 23/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-23-008](docs/changes/SM-2026-12-23-008-trilha-4-modularizacao-ia-console.md): Trilha 4 (Parte 6 — encerramento da Trilha 4) — decomposição pura de `web/src/components/chat/IaSessionsConsole.tsx` (1.480 linhas) em 5 módulos coesos sob `web/src/components/chat/ia-sessions/` (`shared.tsx`, `SessionsGridTab.tsx`, `AccessAndExternalTab.tsx`, `TrainingAndQualityTab.tsx`, `SessionAuditModal.tsx`), zerando arquivos acima de 1.000 linhas em todo `web/src/`. Nenhum gate concluído. |
| 24/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Phedro Borges / Antigravity | Encerramento integral das 4 trilhas de remediação estrutural: PR #21 (`c0aaf77`) ativou `.github/workflows/ci.yml` com 3/3 jobs verdes em PR e na `main` (`quality`, `postgres-commands` aplicando `0001`–`0039` + matriz RLS, e `security-guards`); migrations `0035`–`0039` aplicadas em produção no Supabase e `TAWPER_ENFORCE_DB_RLS=true` ativado no EasyPanel por Phedro Borges. Gate G1 mantém pendentes apenas homologação dedicada e ensaio de restauração de backup. |
| 24/12/2026 | F1 | EM ANDAMENTO | EM ANDAMENTO | Antigravity | [SM-2026-12-24-003](docs/changes/SM-2026-12-24-003-onda-s1-seguranca-borda-rate-limit-ci.md): Onda S1 do Plano de Segurança (7,5 → 8,2/10) — cabeçalhos HTTP (`HSTS`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `CSP-Report-Only`) em `next.config.ts`/`middleware.ts`, guarda CSRF por `Origin`/`Host`, rate limit em login/Google/PDF/locais/WhatsApp/auto-evaluate (`rate-limit.ts`), correção de Open Redirect (`safeNextPath`) e `Content-Disposition` de PDF, teste sentinela cobrindo 100% das rotas `/api/*` (`route-auth-guard.test.ts`), `npm audit fix` (zerando vulnerabilidades altas de produção) e guarda `npm audit` no `.github/workflows/ci.yml`. Nenhum gate concluído. |

---

## 20. Decisões pendentes da Fase 0

Estas decisões impedem o Gate G0:

- [x] Quem aprova formalmente cada fase? A própria equipe de implementação, representada por Phedro Borges, com registro de nome e data.
- [x] Quais são os usuários, e-mails, telefones e regiões corretos? Um único usuário inicial: `dev@tawper.com.br`, administrador.
- [x] Quem enxerga a carteira de quem? Administrador e gestor veem tudo; vendedor e representante veem só a própria carteira (especificação, seção 4).
- [x] Uma empresa pode ter oportunidades simultâneas? Sim, com visão consolidada da conta; uma aberta por funil (especificação 5.3).
- [x] Quais campos e evidências são obrigatórios por etapa? Os da seção 6 da especificação.
- [x] Quais limites definem atenção e estagnação? Limite de dias por etapa, configurável, partindo dos valores do seed (especificação 7.5).
- [x] Quando e por quanto tempo uma conta pode ficar em espera? Com motivo, responsável, condição de retomada e data obrigatória de reavaliação; sem prazo máximo fixo (especificação 6.3).
- [x] Quais critérios formais definem ganho, perda e arquivamento? Ganho exige valor e data, perda exige motivo, arquivamento exige motivo e substitui a exclusão (especificação 6.1 e 7.10).
- [x] Qual é a fonte oficial de venda e faturamento? O próprio Tawper OS.
- [x] O Moskit será migrado integralmente ou haverá convivência? Nenhum dos dois agora: o sistema começa do zero. Decisão de Phedro Borges em 10/10/2026.
- [x] Qual provedor não oficial será utilizado primeiro? Stevo, já conectada e em uso; falta apenas registrar no ADR-003.
- [x] Quais números entram no piloto e quem é proprietário deles? Dispensado nesta fase; já há uma instância conectada. Decisão de Phedro Borges em 10/10/2026.
- [x] Qual volume diário esperado de mensagens? Teto inicial planejado de até **1.000 mensagens/dia útil** (7 pessoas na equipe reportando para a IA + atendimento comercial, com folga para dimensionamento). Decisão de 22/12/2026 (`ADR-003` e `SM-2026-12-22-001`).
- [x] Quais dados e históricos precisam ser retidos? **5 anos** para cadastros comerciais, vendas e auditoria; **2 anos** para conversas e anexos de WhatsApp; **90 dias** para payloads brutos técnicos (`docs/lgpd-politica-inicial.md`, 22/12/2026).
- [x] Qual será a hospedagem do Next.js e dos workers? Respondida no ADR-001: Supabase Cloud para o banco; VPS com EasyPanel para o restante, compartilhada nos testes e duas VPS dedicadas em produção; Cloudflare na frente.
- [x] Quais indicadores são indispensáveis no primeiro dashboard? Os das seções 10.8 e 11.1 da especificação, já presentes no dashboard.
- [x] Quais tempos máximos de resposta e indisponibilidade são aceitáveis? Telas principais `< 2 s`, janela máxima de indisponibilidade (**RTO**) de até **4 h** e perda máxima de dados (**RPO**) de até **24 h** via backup diário do Supabase Cloud (confirmado em 22/12/2026, `SM-2026-12-22-001`).

---

## 21. Checklist para iniciar qualquer fase

- [ ] Fase anterior está `CONCLUÍDA`.
- [ ] Gate anterior possui aprovador, data e evidências.
- [ ] Dependências externas estão disponíveis.
- [ ] Critérios de aceite da fase estão compreendidos.
- [ ] Riscos específicos foram revisados.
- [ ] Responsável técnico e responsável de produto estão definidos.
- [ ] Ambiente e dados de teste estão prontos.
- [ ] Não há decisão estrutural pendente para esta fase.

Se qualquer item estiver desmarcado, a fase permanece `NÃO INICIADA` ou `BLOQUEADA`.

---

## 22. Referências obrigatórias

- Especificação funcional: `talper-especificacao-fluxos.md`
- Apresentação/especificação visual: `tawper-os-especificacao.html`
- Estado atual da demo: `web/README.md`
- Modelo conceitual atual: `web/src/lib/types.ts`
- Funis e critérios atuais: `web/src/lib/constants.ts`
- Regras derivadas atuais: `web/src/lib/selectors.ts`
- Ações simuladas atuais: `web/src/lib/store.ts`
- Documentação Next.js instalada: `web/node_modules/next/dist/docs/`
- Supabase Auth SSR: <https://supabase.com/docs/guides/auth/server-side>
- Supabase RLS: <https://supabase.com/docs/guides/database/postgres/row-level-security>
- Supabase Database Testing: <https://supabase.com/docs/guides/database/testing>
- Supabase changelog: <https://supabase.com/changelog?types=breaking-change>
- WhatsApp Business Policy: <https://business.whatsapp.com/policy/preview?lang=pt_BR>

Antes de implementar Next.js, Supabase ou WhatsApp, revisar a documentação e o changelog atuais. Este plano fixa princípios e dependências; APIs externas podem mudar.

---

## 23. Próxima ação autorizada

A **Fase 0** foi concluída em 22/12/2026 (Gate G0 aprovado por Phedro Borges). A fase ativa é a **Fase 1 — Fundação de engenharia** (`EM ANDAMENTO`).

Próxima sequência autorizada:

1. publicar o commit desta rodada no GitHub para validar a primeira execução verde de `.github/workflows/ci.yml` e concluir os bloqueadores restantes do **Gate G1** (estratégia de branches/ambientes, auditoria de segredos, ensaio de restauração de backup e páginas base de erro/acesso negado);
2. após aprovação ou SM controlada, executar em sequência as trilhas técnicas registradas na `SM-2026-12-22-001`: **Trilha 3** (unificar escrita/autoria/RLS — Gates G3/G4) → **Trilha 2** (sair do snapshot único e virtualizar Carteira — Gate G5) → **Trilha 4** (decompor arquivos > 1.000 linhas).
