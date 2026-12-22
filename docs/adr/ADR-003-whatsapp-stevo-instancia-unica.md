# ADR-003 — WhatsApp temporário: Stevo, uma instância e vários atendentes

**Estado:** aprovada por Phedro Borges em 22/12/2026 (Gate G0) para a fase temporária com a Stevo (SM-2026-10-14-001; capacidades e limites documentados via SM-2026-12-22-001). A abstração definitiva atrás de `WhatsAppProvider` é revista no Gate G7 e a migração para a API oficial da Meta ocorre na Fase 12.
**Data:** 14/10/2026 (atualizada em 22/12/2026)

## Contexto

O plano contratado na Stevo dá direito a uma instância. Cada instância corresponde a um QR code e a um número de WhatsApp. A operação precisa que vários atendentes usem esse mesmo número, cada um com seu perfil no Tawper, respondendo pelas conversas que são suas.

A prova da Fase 0 já envia e recebe mensagens, mas trata o número como se fosse de uma pessoa só: todas as conversas aparecem para todos e nenhuma mensagem registra quem respondeu.

## Decisão

1. **Provedor temporário:** Stevo (motor SM v2), com uma instância (`STEVO_INSTANCE`), acessada apenas pelo servidor.
2. **Um número, vários atendentes.** O WhatsApp é único; a divisão do trabalho acontece dentro do Tawper.
3. **Toda conversa tem no máximo um responsável.** Conversa sem responsável fica na fila "Sem responsável".
4. **Atribuição automática pela carteira:** mensagem de um telefone cadastrado como WhatsApp de contato vai para o responsável da empresa desse contato.
5. **Assumir, liberar e transferir:** qualquer atendente assume uma conversa da fila; o responsável libera ou transfere; administrador e gestor assumem ou transferem qualquer conversa.
6. **Só o responsável responde.** Enviar numa conversa da fila torna o atendente responsável por ela.
7. **Visibilidade:** vendedor e representante veem as próprias conversas e a fila; administrador e gestor veem todas (matriz da seção 4 da especificação).
8. **Autor de cada mensagem enviada** fica gravado. Por padrão a mensagem sai assinada como `*Nome:*` para o cliente saber quem responde (`STEVO_SIGN_MESSAGES=false` desliga).
9. **Mensagens enviadas pelo próprio celular** entram no histórico sem autor ("pelo aparelho").
10. **Estado da sessão** é consultado na Stevo no máximo a cada 10 segundos por processo, e renovado quando chega evento de conexão, para não estourar o limite de requisições com vários atendentes abertos.

## Consequências

- Sem login (Fase 3), o perfil do atendente vem do seletor de perfil do app. A atribuição organiza o trabalho, mas **não é controle de acesso**: quem acessa o app pode trocar de perfil. O isolamento real depende da Fase 3.
- A instância única é ponto único de falha: queda ou bloqueio do número para todos os atendentes. Mitigações: proxy dedicado da Stevo (STProxy), alerta de queda e limites de envio conservadores (Fase 7).
- As tabelas `whatsapp_live_*` são operacionais e temporárias. Na Fase 7 os dados passam para o modelo canônico já existente (`integration_accounts`, `conversations.owner_id`, `messages.author_id`, `inbound_events`, `outbox_events`), atrás de um adaptador `WhatsAppProvider`.

## Alternativas avaliadas

- **Uma instância por atendente:** exige um plano e um número por pessoa, e o cliente passa a falar com números diferentes. Rejeitada pelo custo e pela experiência do cliente.
- **API oficial (Cloud API):** cobra por mensagem e exige templates. Fica para a Fase 12.
- **Webhook de conta assinado da Stevo (HMAC, `event_id`, reentrega):** melhor que o webhook da instância usado hoje. Adotar na Fase 7, junto com `Idempotency-Key` no envio.


---

## Registro de capacidades, limites e riscos do provedor (atualizado em 22/12/2026)

| Recurso | Situação verificada na Stevo (SM v2) | Implementação atual no Tawper OS | Limitação / Risco conhecido |
|---|---|---|---|
| **Texto (envio e recebimento)** | Suportado (`POST /send/text`, webhook `MESSAGE` / `SEND_MESSAGE`) | Testado e em uso em produção (`web/src/server/integrations/stevo-proof/client.ts`) | Sem `Idempotency-Key` nativa no envio; em falha de rede no meio da chamada o status fica incerto e não deve ser reenviado automaticamente (`ADR-006`). |
| **Mídia recebida** | Suportado (imagem, áudio, vídeo, documento, figurinha entregues em `base64` no webhook) | Persistida em `whatsapp_live_messages` e servida em `/api/whatsapp/media/[id]` (migration `0014`) | Endpoint `/message/downloadimage` do SDK respondeu 404; dependência do `base64` no payload do webhook. Grupos, canais e status são ignorados. |
| **Mídia enviada** | Suportado via URL pública (`POST /send/media`) | Limite de 16 MB; áudio gravado no navegador (WebM) convertido para OGG/Opus via `ffmpeg` no Docker; Stevo busca em `APP_PUBLIC_URL/api/whatsapp/media/[id]` | Exige `APP_PUBLIC_URL` HTTPS pública e acessível pela Stevo; se a URL falhar, o envio falha. |
| **Exclusão / revogação** | Suportado apenas "apagar para todos" (`POST /message/delete`) | Espelha `REVOKE` vindo do celular e envia `delete` para mensagens da instância (migration `0015`) | Não existe "apagar para mim" nem "apagar conversa" na API; no Tawper essas ações ocultam localmente (`hidden_at`). |
| **Status / recibos** | Parcial (eventos `RECEIPT` / `ACK` e `CONNECTION`) | `STEVO_SUBSCRIBE` solicita `MESSAGE`, `SEND_MESSAGE`, `CONNECTION`, `RECEIPT`, `ACK` com fallback progressivo se recusado | Entrega de recibos depende da instância; status consultado com cache de 10 s por processo (`getStevoStatusCached`). |
| **QR Code e pareamento** | Suportado (`/instance/qr`, `/instance/pair`, `/instance/connect`) | Disponível em `/prova-whatsapp` para reconexão manual | Queda de sessão exige intervenção manual (novo QR/código) e interrompe todos os atendentes simultaneamente. |
| **Webhook e reconexão** | Webhook único por instância (`/instance/connect`) | Renovação automática (`ensureLiveWebhook`) com cooldown de 5 min; entrada unificada entre Central e Agente Interno (`SM-2026-10-19-004`) | Instância SM v2 só aceita uma URL de webhook; não utiliza assinatura HMAC de conta na configuração atual (autenticado por `STEVO_WEBHOOK_TOKEN` na query string). |
| **Volume e bloqueio** | API não oficial (sujeita a bloqueio pelo WhatsApp) | **Teto planejado para dimensionamento:** até **1.000 mensagens/dia útil** (7 reportadores para a IA + atendimento comercial, com folga). Lembretes automáticos mantidos **desligados por padrão** até API oficial (`docs/fase-2.md`). | Alto risco de bloqueio em disparos automáticos/repetitivos; mitigado por bloqueio de envio em massa, proxy dedicado (STProxy), feature flag (`STEVO_PROOF_ENABLED` / `TAWPER_COMMUNICATIONS_ENABLED`) e migração planejada para a Meta Cloud API na F12. |
