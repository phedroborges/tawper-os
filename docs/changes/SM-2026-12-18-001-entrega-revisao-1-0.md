# SM-2026-12-18-001 — Entrega da revisão 1.0 (reunião de 17/11/2026)

ID: SM-2026-12-18-001

Data: 18/12/2026

Solicitante: Phedro Borges, a partir da reunião de 17/11/2026 com o Murilo (dono da Tawper).

Problema observado: as rotas aceitavam uma empresa só em uma rota e o mapa não usava o local real; o cadastro do cliente não tinha um mínimo exigido; não havia classe de cliente nem conta foco; o lembrete dos vendedores não existia de forma controlada; as vendas feitas fora do CRM (WinThor) e o custo dos RCAs não entravam em nenhum indicador; a meta do ano cobrava num mês só tudo o que faltava.

Decisões anteriores afetadas: rota única por empresa (`companies.route_id`, migration 0030); venda só pelo ganho de negócio no funil (`sales.opportunity_id` obrigatório, migration 0004).

Fases e dados afetados:
- **0031:** tabela `sales_route_companies` (empresa em várias rotas), junção de duplicados Goiás/Goias e ES, nome único de rota por vendedor, `companies.geo_precision` e `geo_checked_at`.
- **0032:** junta as tarefas de cadastro pendentes numa só por cliente ("Completar o cadastro do cliente"), mantendo o texto que veio da planilha.
- **0033:** `companies.is_focus` e `focus_marked_at` (conta foco).
- **0034:** tabela `seller_budgets` (orçamento dos RCAs, só gestor e admin) com a base de R$ 2.500; `sales.opportunity_id` passa a ser opcional e `sales.seller_id` é criada para a venda importada; índice único por origem e referência.

Alternativas avaliadas: guardar o orçamento na configuração geral (descartado: a configuração vai para todos, inclusive os RCAs); criar negócio falso no funil para cada venda importada (descartado: sujaria o funil e as metas); geocodificar no navegador (descartado: chave exposta e custo sem controle).

Opção escolhida:
- **Rotas:** uma empresa pode estar em várias rotas e um vendedor pode ter várias. O mapa usa só coordenadas salvas e o tracejado marca o local aproximado. O botão "Localizar clientes" fica em Rotas › Gerenciar.
- **Cadastro:** 8 itens mínimos e uma tarefa única por cliente, fechada sozinha quando o cadastro fica completo. A proposta exige o cadastro completo.
- **Classes e conta foco:** classes A/B/C pelo potencial mensal (A a partir de R$ 50 mil, C abaixo de R$ 10 mil; ajustável) e conta foco com prazo máximo sem contato.
- **Lembretes:** lembrete diário dos vendedores pronto e desligado por padrão; o admin liga em Configurações › Lembretes.
- **Vendas importadas:** importação da aba "Vendas" com conferência antes de gravar. Entra em Metas e no Painel sem contar duas vezes.
- **Indicadores comerciais no Painel (só gestor):**
  - receita, ticket, clientes novos, ativos e perdidos;
  - custo dos RCAs, CAC e ROI;
  - LTV a partir de 3 meses de vendas.
- **Metas:** a meta passa a ter o mês em que começa a contar.

Limitação consciente:
- O ROI usa a receita, não a margem.
- O custo dos RCAs vale pelo orçamento enquanto o gasto real do mês não é informado.
- Sem a Places API, parte dos clientes fica com local aproximado (centro da cidade) até o ajuste no mapa.

Plano de teste:
- Testes unitários: metas com início no meio do ano, indicadores, importação da planilha e texto do lembrete.
- Checagens: tsc, eslint e build.
- Revisão visual em 375 px e 1440 px no modo demonstração.
- Em produção, depois das migrations:
  - localizar clientes;
  - importar uma venda de teste;
  - conferir o Painel.

Plano de rollback:
- As migrations são aditivas.
- 0031 e 0032 mudam dados (junção de duplicados e cancelamento de tarefas repetidas) e não têm volta automática; as tarefas canceladas ficam com o motivo "Juntada à tarefa …".
- O código antigo continua funcionando com as colunas novas.
- Para desligar os lembretes, basta a chave em Configurações › Lembretes.

Aprovador: Phedro Borges ("Pode começar", 18/12/2026).
