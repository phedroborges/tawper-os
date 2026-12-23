# SM-2026-12-23-002: a IA guarda fotos e responde sobre metas

- **ID:** SM-2026-12-23-002
- **Data:** 23/12/2026
- **Solicitante:** Phedro Borges
- **Problema observado:** foto mandada pelo vendedor no WhatsApp sem legenda era ignorada, e com legenda só o texto era lido: a prova não ficava na ficha do cliente. A IA também não recebia metas nem vendas importadas, então não respondia "quem está dentro da meta?".
- **Decisão anterior afetada:** antecipa o item 7 da Fase 2 (metas e vendas). Orçamento dos RCAs continua fora da IA.
- **Fases e dados afetados:** agente interno do WhatsApp, "Pergunte à IA", ficha do cliente. Tabela nova `company_photos` e armazenamento privado novo `fotos-clientes`; nenhum dado atual muda.
- **Alternativas:** guardar a foto no banco (pesa); guardar vídeo (recusado pelo Phedro: complexo e pesado); criar uma nota no histórico a cada foto (contaria como registro na meta de registros).
- **Opção escolhida:**
  - Só fotos (JPG, PNG, WebP, até 10 MB) de quem é da equipe. O arquivo vai para o armazenamento privado antes de a IA olhar: se a IA falhar, a foto não se perde.
  - A IA descreve o que aparece e copia o que está escrito, sem deduzir medida. Sem saber o cliente, pergunta. Fotos mandadas juntas geram uma pergunta só.
  - A foto entra na ficha (aba "Fotos" e faixa no Histórico) com quem mandou, hora do envio, legenda e descrição. DESFAZER tira da ficha. Vendedor só guarda e abre fotos da própria carteira.
  - Vídeo não é guardado nem ligado ao cliente, e a pessoa é avisada.
  - Metas e vendas entram no contexto da IA com a conta da tela Metas. "Dentro" = vendeu o esperado para o dia de hoje. Gestor vê todos; vendedor, só ele. Com a IA fora do ar, a resposta sai com os mesmos números.
- **Plano de migration/backfill:** aplicar `20261223150000_0038_fotos_do_cliente.sql` depois da 0037 e **antes** de publicar o código. Sem backfill.
- **Plano de teste:** `tsc`, `eslint`, `vitest` e `build`; banco local descartável com Stevo e IA simuladas: foto sem e com legenda, álbum, repetida, desfazer, carteira alheia, vídeo, foto sem arquivo, IA fora do ar e volta, metas de gestor e de vendedor. **Não testado:** o modelo real (a qualidade da descrição e das respostas) nem a Stevo real.
- **Limites conhecidos:** a data da prova é a do envio, porque o WhatsApp costuma tirar da foto a data e o local. Foto sem cliente deixa de ser lembrada pela IA depois de 3 dias, mas continua guardada. Toda mídia recebida no número, vídeo inclusive, continua gravada na conversa bruta (`whatsapp_live_messages`), como já era.
- **Plano de rollback:** reverter o commit. A tabela e os arquivos podem ficar; o código anterior não os usa.
- **Aprovador:** pendente (Phedro Borges).
