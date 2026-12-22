# Tawper OS · Métricas e regras na Ajuda

Revisão editorial de 21/12/2026, SM-2026-12-21-002. A candidata local inclui a revisão comercial `c7648cf`. O código de cálculo e os dados comerciais permanecem intactos.

## Leitura na aplicação

Na rota `/ajuda`, o primeiro atalho abre **Métricas e regras**. A mesma categoria faz parte da navegação de assuntos. Os 22 artigos novos somam-se aos 44 existentes. Os endereços antigos foram preservados. A busca reconhece perguntas com acentos, pontuação e siglas. Os exemplos usam dados fictícios e os limites são apresentados como padrões quando há configuração na aplicação.

| Assunto | Fonte da regra |
|---|---|
| Risco, atenção, alertas, execução, conversão, tempo por etapa | `lib/selectors.ts`, `lib/dates.ts`, `lib/constants.ts`, `lib/config.ts`, Funis, Meu dia e Gestão |
| CAC, LTV, ROI, receita, orçamento, ticket e clientes | `lib/indicadores.ts` e `components/dashboard/IndicadoresComerciais.tsx` |
| Previsão, gargalo, ciclo, vendedor e gráficos | `lib/dashboard.ts`, `lib/registros.ts` e página do Painel |
| Classes, cadastro mínimo, qualidade ampliada e duplicidade | `lib/carteira.ts`, `lib/cadastro.ts`, `lib/selectors.ts`, `lib/utils.ts` e Nova empresa |
| Metas, recuperação, ritmo, ranking e elegibilidade | `lib/goals.ts` e página de Metas |
| Distância, prioridade de visita e horários | `lib/geo.ts`, `lib/route-schedule.ts`, `lib/route-eligibility.ts` e Rotas |
| Supervisão de atendimento | `lib/ia-sessions.ts` e `lib/registros.ts`. A leitura de regras não exigiu contato com o canal externo. |

Os caminhos da tabela partem de `web/src`. Editar o conteúdo em `docs/manual/conteudo-ajuda.json` e regenerar pelo script da pasta. A documentação descreve os cálculos atuais. Ela não altera regras comerciais nem os parâmetros de cada organização.

## Conferências

- [x] A fonte editorial e os dois HTML independentes passaram em `node docs/manual/verificar-manual.mjs`. Todos os destinos internos estão presentes.
- [x] `docs/manual/verificar-visuais.py` percorreu os 66 artigos em computador e celular, além de busca, navegação, FAQ e impressão. Sem acesso externo.
- [x] `web/src/content/help-metrics.test.ts` confere as 13 etapas não finais, exemplos de atenção e risco, exceções de espera e dependência, CAC, ROI, LTV e valores padrão com as funções reais.
- [x] 321 testes em 57 arquivos passaram com o banco descartável habilitado. A integração de leitura do CRM passou em execução separada. Sem gravações em produção, envio de mensagem ou compra de créditos. O banco local foi encerrado após os testes.
- [x] A verificação de tipos passou. O lint reportou zero erros e oito avisos existentes.
- [x] O build de demonstração e o teste integrado em `web/scripts/verify-help-integration.py` passaram. Houve verificação dos quatro perfis, do atalho para os 22 artigos, de CAC e LTV, da tabela com 13 prazos no celular, das buscas e links diretos, da navegação de ida e volta e da impressão.
- [ ] A bateria de 57 casos com modelo pago continua fora da execução por falta de saldo. Não se declarou aprovação dessa bateria, do deploy ou de qualquer gate de produto.
