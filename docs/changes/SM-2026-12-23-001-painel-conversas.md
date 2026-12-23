# SM-2026-12-23-001: Painel Conversas no Atendimento IA

- **ID:** SM-2026-12-23-001
- **Data:** 23/12/2026
- **Solicitante:** Phedro Borges
- **Problema observado:** a gestão não via as conversas brutas do WhatsApp, só os resumos da IA. Além disso, qualquer vendedor logado conseguia ler todas as conversas pelas rotas do servidor, arquivos enviados pelo painel eram recusados (a Stevo não tem login) e o botão de WhatsApp do Meu dia e da ficha da empresa não fazia nada para gestores.
- **Decisão anterior afetada:** nenhuma. Segue o número único de WhatsApp (ADR-003).
- **Fases e dados afetados:** tela `/conversas`, rotas `api/whatsapp/*` e `api/registros`, agente interno do WhatsApp. Tabela nova `whatsapp_live_contacts`; nenhum dado atual muda.
- **Alternativas:** guardar tags na própria conversa (seriam perdidas ao apagar a conversa); pausa da IA sem prazo (fácil de esquecer ligada).
- **Opção escolhida:**
  - Aba "Conversas" como primeira do Atendimento IA, só para gestor e administrador: contatos com filtros e tags, conversa bruta com o autor de cada mensagem (IA, pessoa ou celular) e ficha do cliente ou do vendedor.
  - Assumir ou escrever para alguém da equipe pausa a IA por 2 horas; um botão devolve antes. O que o vendedor manda na pausa fica no histórico, mas não vira registro.
  - Vendedor só lê, pelas rotas, as próprias conversas e a fila (`live-scope.ts`, igual ao PR 4).
  - Arquivo enviado leva autorização assinada, válida por 15 minutos e só para aquele arquivo.
  - Mensagens iguais em menos de 20 segundos só são tratadas como repetidas quando falta o identificador do WhatsApp em uma delas.
- **Plano de migration/backfill:** aplicar `20261223120000_0037_whatsapp_contatos_painel.sql` **antes** de publicar o código. Sem backfill.
- **Plano de teste:** `tsc`, `eslint`, `vitest` e `build`; banco local descartável com Stevo simulada: recebimento, resposta da IA, pausa e devolução, tags, observação, envio de texto e arquivo, acesso de vendedor, tela em computador e celular. Não testado com a Stevo real (WhatsApp desconectado).
- **Plano de rollback:** reverter o commit. A tabela nova pode ficar; o código anterior não a usa.
- **Aprovador:** pendente (Phedro Borges).
