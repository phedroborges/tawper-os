# Tawper OS 2.0: fase 2

Escopo revisto por Phedro Borges em 23/12/2026. Substitui a lista de 18/12/2026. A versão para apresentar está em `docs/fase-2/Tawper_OS_2.0_Fase_2.pdf`.
Lembretes dos vendedores, relatório semanal de registros, local pelo nome e perguntas de gestão à IA passaram para a fase 1: ver `docs/pendencias-fase-1.md`.

## Mudança central
Na fase 1 o RCA conta o que fez para um número único e a IA registra. Na 2.0 o número de cada RCA fica conectado ao sistema pela API oficial, e o registro nasce da própria conversa com o cliente.

## 1. API oficial do WhatsApp, com o número de cada RCA
- **Caminho:** coexistência (o RCA continua no aplicativo WhatsApp Business e a conversa é espelhada no sistema).
- **Precisa:** WhatsApp Business 2.24.17 ou mais novo em cada celular; empresa verificada na Meta; parceiro habilitado (Tech Provider ou Solution Partner), que pode ser a Metricz ou um fornecedor.
- **Quantos números:** 2 no início; até 20 quando a empresa é verificada ou chega ao limite de 2.000 mensagens. O aumento é automático. Hoje a equipe tem 11 pessoas no sistema (7 vendedores).
- **Histórico:** até 6 meses de conversas individuais, se o RCA autorizar; a sincronização tem de ocorrer em até 24 horas após a conexão.
- **Não chega pela API:** grupos e ligações de voz e vídeo.
- **Muda no celular do RCA:** lista de transmissão deixa de funcionar; mensagens temporárias, de visualização única e localização ao vivo ficam desligadas; o WhatsApp para Windows não é aceito.
- **Cobrança:** o que o RCA manda pelo aplicativo é grátis. O que o sistema manda é cobrado por mensagem entregue. Desde 01/10/2026 cada número tem 1.000 mensagens de atendimento grátis por mês; modelos aprovados são cobrados à parte.
- **Risco:** o RCA pode desconectar pelo próprio aplicativo: o sistema tem de avisar o gestor. LGPD: conectar só números da empresa e avisar a equipe por escrito.
- **Fontes:** developers.facebook.com, "Onboard WhatsApp Business app users", "Business phone numbers" e "Pricing on the WhatsApp Business Platform", lidas em 23/12/2026.

## 2. Painel e relatório das conversas por vendedor
Mensagens enviadas e recebidas por dia, conversas iniciadas, tempo de resposta, clientes sem resposta, follow-ups feitos e vencidos, e resumo semanal por RCA.

## 3. Agentes de IA
Registro, avaliação de conversa, vendedor (roteiro de venda), follow-up, orçamento, pós-venda, cadastro e gestão. A avaliação depende de um roteiro de venda aprovado pela Tawper.

## 4. Contato de recompra feito pela IA
Aprovado pelo Phedro para a fase 2. Só com cliente que autorizou, por modelo aprovado pela Meta, começando por poucos clientes de classe C; quando há pedido, passa para o RCA. Lembretes ao cliente seguem a mesma regra.

## 5. Aplicativo iOS e Android
Instalado nos celulares da empresa: agenda, rota, registro por voz e foto, notificações e aviso ao passar perto de um cliente. Precisa de conta de desenvolvedor na Apple e no Google e dos locais dos clientes no mapa. Localização só no expediente e com aviso claro.

## 6. Proposta no modelo do Murilo
Precisa do modelo final e das regras de preço, prazo e condição. Risco baixo: pode ser a primeira entrega.

## 7. Vendas integradas ao WinThor
Precisa de acesso de leitura (banco ou exportação diária). Hoje a importação da planilha cobre isso.

## 8. Itens menores
- Aniversários de clientes: precisa da data no cadastro do contato.
- Ligações acima de 20 a 30 segundos: o iPhone não deixa um aplicativo ler o registro de chamadas; depende de telefonia com integração.
