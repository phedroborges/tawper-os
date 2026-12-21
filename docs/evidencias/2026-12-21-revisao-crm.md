# Tawper OS · Correções da revisão de 20 de dezembro

**21/12/2026 · Versão candidata para homologação · Produção preservada**

Base `2bc993d180fe3e4bdcc0ecf344cbd4f189f51eca` da branch `main`. Trabalho em `codex/correcoes-diagnostico-21-12`. A identificação prevista em `/api/health` é `2026-12-21.1`. F0 continua em andamento.

**Parecer de publicação.** Manter a candidata separada até concluir as verificações em aberto. O código trata os 16 achados. O aceite integral depende de serviços externos, da migração de autoria e de testes com sessões reais em homologação. Nenhum cliente foi alterado para satisfazer os oito requisitos. Não houve envio de mensagens, compra de créditos, acesso à VPS ou alteração de dados de produção.

## 1. Alterações e critérios adotados

| Item | Problema e causa | Correção implementada e limite |
|---|---|---|
| R01 · Painel e TV | A TV confundia pontualidade entre conclusões com execução por vencimento e podia exibir 100% sem amostra. | Usa a execução de 30 dias do Painel, inclusive por vendedor. Ausência de vencimentos aparece como “Sem base”. A pontualidade entre as concluídas fica identificada separadamente. |
| R02 · Valores | A máscara descartava sinais e separadores, alterando o valor colado. | O campo valida a entrada inteira em pt-BR, conserva o texto incorreto e bloqueia a ação. A validação cobre empresa, faixas da carteira, metas, propostas e orçamento RCA. Há validações numéricas também no servidor. Não se recalcularam valores históricos. |
| R03 · Estrada | A integração anterior dependia de DirectionsService e recebia recusa do Google. | A prévia usa Route.computeRoutes, coordenadas originais e tempos por trecho. Só aceita caminho utilizável e ordem válida. Em recusa ou dados incompletos, identifica o problema e mantém a estimativa local, com linha tracejada e referência de 60 km/h. Falta confirmação do serviço no domínio publicado. |
| R04 · Cobrar | O serviço conferia a equipe, mas aceitava outro vendedor e uma conta arquivada. | Confere gestor habilitado, carteira ativa ou em espera, responsável atual e destinatário ativo dentro da transação. Histórico e aviso são gravados juntos. A repetição do mesmo comando retorna o primeiro resultado. Não há delegação implícita. |
| R05 · IA | Falta de saldo provocava novas tentativas e algumas avaliações aceitavam ausência de resposta. | O agente distingue falta de cota de limite transitório, interrompe a bateria sem saldo e conserva comprovantes se o erro vier após uma gravação. A avaliação rejeita ausência de resposta e geração interrompida. O saldo e o funcionamento do provedor permanecem pendentes. |
| R06 · Proposta manual | O registro por título não distinguia versões e perdia o valor sem anexo. | Com preço positivo, a transação grava orçamento, item, autoria, condições, validade e histórico, e atualiza o valor estimado do negócio. Uma nova versão tem outro identificador. Sem preço positivo, o caminho manual registra apenas a interação. O anexo ERP exige preço. O registro manual não envia mensagem nem cria venda. |
| R07 · Executor | O filtro de vendedor parecia transferir a agenda. | O filtro seleciona a carteira. A prévia identifica a pessoa conectada como executora. Alterar o executor é uma decisão comercial independente. |
| R08 · Registros | A meta de registros ficava dentro da condição que exigia meta financeira. | O cartão de registros é independente de haver meta de vendas individual quando as metas estão configuradas. Ainda requer conferência visual com perfil sem meta financeira. |
| R09 · Calendário | Metas e rotas contavam feriados de formas distintas. | Ambas usam o calendário existente de dias úteis, incluindo feriados fixos. Ao fim do período, restam zero dias. Feriados municipais e calendários regionais não foram acrescentados. |
| R10 · Funis | Limpar removia os filtros efetivos e conservava o intervalo inválido no campo. | A limpeza redefine também o estado de edição do intervalo e remove a mensagem de erro. |
| R11 · Busca | Uma busca alfanumérica podia casar só pelos números. | A busca por documento ou telefone exige uma entrada compatível. Texto misto conserva as letras na comparação. |
| R12 · Sino | A marcação ampla atingia itens fora da tela ou recebidos durante a leitura. | Páginas de até 30 itens, ordenadas por data e ID. A confirmação informa os IDs da página e o servidor limita a atualização ao destinatário e à organização. Falhas de leitura são visíveis. |
| R13 · Arquivo | Havia atalhos de escrita para uma ficha arquivada e expectativa de recuperar tarefas antigas. | A ficha sinaliza consulta e o registro rápido exige uma opção elegível. Restaurar avisa que os cancelamentos são mantidos. Não são criados compromissos automaticamente. |
| R14 · Reagendamento | O formulário abria em outra data e o atalho podia antecipar uma tarefa sem aviso. | Abre no vencimento atual. Os atalhos contam desde hoje e avançam para dia útil. A tela avisa a antecipação e bloqueia salvar sem mudança. Data e motivo participam da mesma transação e vencimento obsoleto é recusado. |
| R15 · Autoria | Escritas via cliente administrativo podiam perder o usuário da sessão. | Contexto por requisição e migração 0035. O banco só considera o cabeçalho de autoria para service_role e prioriza identidade autenticada e autor explícito. Não se atribuiu autoria retroativa. Falta homologar via PostgREST. |
| R16 · Coordenadas | A precisão legada era confundida com localização exata e um par incompleto podia ser aceito. | A interface identifica precisão desconhecida. O requisito exige par válido e rejeita ponto nulo, centro do país e centro municipal indicado. Um par válido legado sem precisão continua elegível. Mantidos os oito requisitos. |

## 2. Evidências da candidata

- [x] **317 testes passaram em 56 arquivos**, com os testes de PostgreSQL local habilitados. Incluem quatro cenários de trajetos simulados e o tratamento de falhas de IA com provedor simulado.
- [x] **Uma integração adicional de leitura do CRM publicado passou.** Carregou o estado e calculou alertas, indicadores, vendedores e históricos sem solicitar uma mutação.
- [x] **Dois ensaios suplementares passaram em PostgreSQL 17 local**, fora dos 318 testes do repositório executados. As escritas usaram empresas, gestores e vendedores fictícios. Foram processados os 39 arquivos de migração com adaptações de laboratório para Auth, Storage e vetores, sem testar busca vetorial. As funções e gatilhos comerciais foram exercitados. Não se comprovou equivalência integral com Supabase em produção.
- [x] **Chrome em demonstração local.** Painel e TV apresentaram 33 de 51 no prazo, ou 65%. Sem amostra, a TV mostrou “Sem base”. Em Funis, limpar retirou as duas datas invertidas e o aviso. A busca mista sem correspondência voltou vazia. A prévia de rota identificou a agenda do usuário conectado. A tarefa de 23/12 abriu com salvamento bloqueado e o atalho para 22/12 mostrou aviso de antecipação. Nenhuma dessas telas foi usada para gravar em produção.
- [x] **Valores no Chrome.** Os textos `49999.99`, `-100,50` e `49,999` ficaram visíveis e bloquearam o salvamento. `49999,99` apareceu como `49.999,99`. O limite inferior de classe A abaixo da classe B também foi recusado.
- [x] **Simulação de falhas e concorrência.** Houve reenvios simultâneos de cobrança, proposta e reagendamento. Troca de dono, destinatário incorreto e empresa arquivada foram recusados. Falhas induzidas no fim da transação não deixaram comentário órfão, alteração de valor da oportunidade ou mudança da data. A página de notificações preservou o aviso novo e o registro mais antigo. O ensaio de rotas, conclusão e próxima tarefa, passagem de etapa e auditoria encontrou dez eventos.
- [x] **Autoria.** A simulação local de papéis recusou o cabeçalho fora de service_role e manteve prioridade do autor explícito. Testes unitários verificaram o isolamento do contexto.
- [x] **Reversão da autoria.** Em uma transação no laboratório, um usuário fictício alterou o nome de exibição da empresa com o papel de serviço simulado. O gatilho indicou usuário com 0035, sistema com a definição anterior de 0020 e usuário após reaplicar 0035. A transação de ensaio foi desfeita. O teste não substitui o percurso HTTP com duas sessões.
- [x] **Verificações de entrega.** `npm run typecheck` e `npm run build` passaram. O lint apontou zero erros e oito avisos existentes ligados a navegação, imagem e parâmetros não usados. O Next.js também alerta sobre a convenção de middleware. Nenhum aviso foi ocultado.

## 3. Pendências de homologação

**A bateria com modelo real permanece pendente.** Dos 319 testes do repositório, 318 foram executados com sucesso. A bateria é um teste que reúne 57 casos. Ficou fora da execução por falta de saldo constatada na revisão anterior. Não foi marcada como aprovada. Os testes simulados não comprovam geração nem transcrição reais. Não houve chamada paga nesta rodada.

1. [ ] Em homologação, salvar a definição atual de `app.actor_uid()`, conferir a ordem das migrações e aplicar somente `supabase/migrations/20261221140000_0035_autoria_crm.sql` caso as anteriores já estejam presentes. Usar duas sessões e uma automação. Conferir evento, autor, organização e origem. A migração não foi aplicada ao ambiente publicado.
2. [ ] No domínio de homologação, verificar se o projeto do Google permite o cálculo pela Routes API. Usar dois pontos conhecidos e uma sequência reordenada, conferir distância, duração e trechos. Testar recusa e perda de rede. Os quatro testes locais validam o tratamento da resposta, sem comprovar a autorização da chave.
3. [ ] Em massa fictícia, concluir a jornada de proposta com cadastro 8/8, com e sem PDF do ERP, e confirmar o bloqueio em 7/8. No diagnóstico, nenhuma das 426 empresas ativas chegava a 8/8. O Chrome local comprovou o bloqueio. Os testes de componentes de negócio e de banco não cobrem a geração positiva do PDF de ponta a ponta.
4. [ ] Com crédito de IA disponível e limite de gasto definido, validar primeiro uma geração sintética. Depois executar a bateria inteira, uma repetição por caso, com gravações simuladas. Conferir as 57 respostas, custo da rodada e interrupções. Verificar o assistente e o áudio à parte. WhatsApp continua fora do teste real.
5. [ ] Repetir as 22 jornadas do diagnóstico com vendedor e gestor, inclusive em celular, duas abas, atualização concorrente e queda de rede. Diferenciar reenvio do mesmo comando de dois comandos intencionais com IDs diferentes. Validar as decisões comerciais do diagnóstico, em especial executor da rota, precisão legada, histórico de tarefas, registro manual e calendário. Não houve alteração de regras de premiação ou reprocessamento de dados comerciais.
6. [ ] Depois do aceite, comparar a revisão testada com a versão de implantação, conferir o estado de `main` e executar as verificações sem falhas ou testes obrigatórios pendentes. Conferir o identificador de saúde e os fluxos críticos após o deploy. Se houver regressão, restaurar a versão anterior e, se necessário, a definição anterior de `app.actor_uid()` conforme ADR-008. Preservar registros válidos e reconciliar as operações em trânsito.

## 4. Repetição das verificações

Na pasta `web`, usar as dependências do arquivo de travamento e PostgreSQL descartável. Fornecer `TAWPER_QA_SOCKET` e `TAWPER_TEST_DATABASE_URL` exclusivamente do laboratório. Separar as credenciais de leitura real das usadas em testes de escrita. Executar os grupos abaixo em processos distintos. O primeiro comando separa as duas integrações externas, a segunda linha exercita a leitura. A bateria real conta como etapa separada e obrigatória antes do aceite.

```sh
./node_modules/.bin/vitest run --maxWorkers=4 --exclude 'src/server/ai/agent/battery/battery.test.ts' --exclude 'src/server/crm.integration.test.ts'
TAWPER_TEST_LIVE_READS=1 ./node_modules/.bin/vitest run src/server/crm.integration.test.ts
npm run typecheck
npm run lint
npm run build
```

A bateria paga utiliza `AGENT_BATTERY=1`, `BATTERY_REPS=1` e `BATTERY_PARALLEL=1` no arquivo `src/server/ai/agent/battery/battery.test.ts`. Executar apenas após confirmar o orçamento. Os dois ensaios de migração e o teste de reversão são externos à suíte padrão.

A implementação segue a [referência de rotas do Google Maps](https://developers.google.com/maps/documentation/javascript/reference/route) e a [documentação de acesso à API do Supabase](https://supabase.com/docs/guides/api/securing-your-api). A solicitação SM-2026-12-21-001 e a ADR-008 estão versionadas em `docs/changes` e `docs/adr`.
