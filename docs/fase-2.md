# Tawper OS — Fase 2 (depois da entrega de 18/12/2026)

Lista do que ficou para a próxima atualização, combinada na reunião de 17/11/2026 com o Murilo e na revisão de 18/12/2026.
Cada item diz o que é, do que precisa, do que depende e o risco. Nada aqui está pronto.

## 1. Proposta no modelo do Murilo
- **O que é:** o gerador de propostas no formato que a Tawper usa hoje.
- **Precisa:** o modelo final enviado pelo Murilo (arquivo e regras de preço, prazo e condição).
- **Depende de:** só do modelo. A tela de propostas já existe e já exige o cadastro completo do cliente.
- **Risco:** baixo. Muda só o layout e os campos do documento.

## 2. API oficial do WhatsApp (Meta)
- **O que é:** trocar o envio pelo número atual (Stevo) pela API oficial da Meta, com modelos de mensagem aprovados.
- **Precisa:** conta Business verificada, número dedicado, modelos aprovados pela Meta e cartão para a cobrança por conversa.
- **Depende de:** a verificação da empresa na Meta (pode levar dias).
- **Risco:** médio. A Meta reprova modelo e cobra por conversa. O ganho é não ter o número bloqueado, o que hoje mantém os lembretes desligados.

## 3. Lembretes ligados para os vendedores
- **O que é:** o lembrete diário já está pronto e desligado (Configurações › Lembretes).
- **Precisa:** decidir ligar no número atual (com pausa de 20 a 40 s entre envios) ou esperar o item 2.
- **Risco:** com o número atual, o WhatsApp pode bloquear o número se tratar os envios como spam.

## 4. Lembretes para os clientes
- **O que é:** aviso de recompra, de visita e de orçamento vencendo, direto para o cliente.
- **Precisa:** WhatsApp e consentimento dos contatos e o item 2.
- **Risco:** alto sem a API oficial (bloqueio do número) e LGPD (consentimento).

## 5. Relatório semanal das conversas
- **O que é:** resumo por vendedor do que foi conversado no WhatsApp na semana, com pendências e oportunidades.
- **Precisa:** as conversas chegando ao sistema (webhook já existe) e uma rotina semanal da IA.
- **Risco:** custo de IA por volume de mensagens; o resumo pode errar o tom de uma conversa.

## 6. Ligações acima de 20 a 30 segundos
- **O que é:** contar como contato só a ligação que passou de 20 a 30 segundos, para o registro valer de verdade.
- **Precisa:** o registro das ligações (telefonia com API ou o aplicativo do celular informando a duração).
- **Risco:** depende da operadora ou do aparelho de cada vendedor; sem integração, fica manual.

## 7. Perguntas gerenciais à IA
- **Situação (23/12/2026):** metas e vendas foram antecipadas (SM-2026-12-23-002). Falta o orçamento dos RCAs, que segue só no Painel.
- **O que é:** o gestor pergunta ("quem está abaixo da meta?", "quais clientes A estão sem visita?") e a IA responde com os números do CRM.
- **Precisa:** liberar para os agentes as consultas de metas, indicadores e orçamento (hoje fechados para gestor).
- **Risco:** a IA não pode mostrar orçamento ou vendas de um RCA para outro: as permissões têm de ir junto.

## 8. Recorrência automática com "pode conversar com IA"
- **O que é:** o cliente marcado com "pode conversar com IA" recebe o contato de recompra feito pela IA, e o vendedor só entra quando há pedido.
- **Precisa:** a marcação no cadastro, o item 2 e regras de quando a IA fala e quando passa para o vendedor.
- **Risco:** alto para a relação com o cliente; começar com poucos clientes de classe C.

## 9. Agentes especializados
- **O que é:** agentes separados para orçamento, pós-venda e cadastro, em vez de um agente geral.
- **Precisa:** a definição de cada papel e os dados que cada um pode ler e gravar.
- **Risco:** médio; mais agentes, mais custo e mais pontos para conferir.

## 10. Alerta por localização
- **O que é:** o vendedor passa perto de um cliente da carteira (principalmente conta foco ou classe A sem visita) e recebe o aviso.
- **Precisa:** o local real dos clientes (botão "Localizar clientes" em Rotas › Gerenciar e o ajuste no mapa) e a localização do celular, com permissão do vendedor.
- **Risco:** bateria e privacidade; a localização só pode ser usada durante o expediente e com aviso claro.

## 11. Aniversários de clientes
- **O que é:** lembrete do aniversário do contato e da data em que o cliente começou a comprar.
- **Precisa:** a data de nascimento no cadastro do contato (campo novo).
- **Risco:** baixo; depende de os vendedores preencherem.

## 12. Vendas integradas ao WinThor
- **O que é:** as vendas entram sozinhas, sem planilha.
- **Precisa:** acesso de leitura ao WinThor (banco ou exportação diária).
- **Hoje:** a importação da aba "Vendas" (Configurações › Importar vendas) cobre isso de forma manual e não duplica a mesma venda.
- **Risco:** depende do fornecedor do WinThor liberar o acesso.

## 13. Local exato pelo nome do cliente
- **O que é:** achar a fazenda ou a empresa pelo nome no Google (Places API).
- **Precisa:** ativar a Places API na mesma chave do Google (hoje a Geocoding funciona e a Places está negada).
- **Risco:** baixo; custo por busca no Google.
