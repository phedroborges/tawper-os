# Tawper OS · Relatório técnico de implementação e homologação

**19 de dezembro de 2026 · Candidata local para revisão · F0 em andamento**

O código da revisão partiu de `52322895d9630c9451af74da427a27620065b5f8` na branch `codex/correcoes-tawper-os`. A última alteração de código testada foi `d9756a9`. A documentação de encerramento local vem em seguida. O plano de referência é `Tawper-OS-Plano-tecnico-de-correcao-das-inconsistencias.md`, revisão 1.0, nos Downloads.

**Parecer de liberação.** Manter a versão candidata em revisão. Houve mudanças que afetam cálculos comerciais, visibilidade e operações transacionais. Os testes locais reduzem o risco de regressão. A liberação depende de reproduzir o ambiente de homologação, revisar o código e obter o aceite das regras comerciais. Nenhuma das 22 jornadas foi certificada integralmente em ambiente equivalente ao publicado.

A execução preservou os oito requisitos do cadastro e os dados fornecidos pela equipe. Não houve carga, correção em massa, migração, gravação de cliente em produção, convite, contato externo, acesso à VPS, envio ao GitHub ou acionamento de deploy. A integração com WhatsApp ficou fora dos testes. A rotina de visitas conserva a tarefa interna de confirmação do fluxo existente. Nenhuma mensagem foi enviada.

## 1. Verificação reproduzível

| Verificação | Resultado e limite |
|---|---|
| TypeScript | Geração de tipos e compilação sem emissão passaram. |
| Vitest | 287 testes aprovados, 3 ignorados e zero falhas. Na referência eram 243 aprovados e 3 ignorados. Integração com CRM real, modelo externo e Stevo ficaram desativados. |
| PostgreSQL 17.10 local | Quatro arquivos e dez testes na execução focal, incluindo quatro testes com banco descartável. Cada banco usa tabelas reduzidas. Autenticação, RLS, funções, extensões e triggers do ambiente completo não foram reproduzidas. |
| ESLint | Zero erros e nove avisos já presentes no ponto de partida. Incluem navegação interna, imagem e trechos de integração. |
| Build Next.js | Compilação de produção local em modo demonstração concluída. Permanece o aviso sobre a convenção middleware. |
| Chrome | 11 páginas em cinco resoluções, 55 combinações após o carregamento. Sessão local em modo demonstração com dados sintéticos. |
| Ajuda | 44 identificadores de conteúdo, conferência de referências e das versões geradas. 33 artigos do escopo abertos individualmente. |

### Como repetir

No clone que contém o commit de base, a cópia incremental dos Downloads permite criar uma referência de revisão independente. Usar um nome livre para a branch de destino. O pacote depende da base e não contém a configuração local do ambiente.

```sh
pacote="$HOME/Downloads/Tawper-OS-correcoes-2026-12-19.bundle"
git bundle verify "$pacote"
git fetch "$pacote" refs/heads/codex/correcoes-tawper-os:refs/heads/revisao-tawper
git diff --check 5232289..revisao-tawper
git worktree add ../revisao-tawper revisao-tawper
cd ../revisao-tawper/web
npm ci
export NEXT_PUBLIC_TAWPER_USE_SUPABASE=false NEXT_TELEMETRY_DISABLED=1
npm run typecheck
npm test
npm run lint
npm run build
./scripts/test-crm-postgres.sh
```

Executar em ambiente limpo, sem configuração real ou flags de integração externa. O último script exige `initdb` e `pg_ctl` no PATH e execução como usuário comum. Cria um diretório temporário privado, inicia PostgreSQL sem escutar TCP, usa um socket local, roda quatro arquivos e encerra o servidor. Sem `TAWPER_QA_SOCKET`, o comando geral ignora também os quatro testes com banco. A soma de aprovados da suíte geral com os dez do script contaria seis casos duas vezes. Na execução registrada, o socket local estava habilitado já na suíte geral.

### Evidências funcionais no navegador

- Verifiquei Meu Dia, Carteira, Funis, Propostas, Rotas, Metas, Gestão, Dashboard, Configurações, Auditoria e Ajuda em 375×812, 390×844, 768×1024, 1366×768 e 1710×933. Todas apresentaram título e largura de documento dentro da janela após estabilizar. Na troca de largura, Auditoria exibiu 473 px temporariamente em janela de 375 px e voltou a 375 px ao recarregar. A medição não cobre sobreposição de elementos, foco, leitor de tela ou todas as janelas modais.
- Meu Dia abriu a agenda de sábado. Uma busca inexistente não navegou ao pressionar Enter. A busca por “usina” retornou sete resultados. Seta para baixo e Enter abriram a segunda ficha.
- Em Registrar, quatro exemplos produziram prévias. Confirmar permaneceu desabilitado no estado observado. Cancelar e reabrir limpou a prévia. Não usei microfone nem modelo externo.
- O painel exibiu 33 de 51, ou 65% desde o primeiro quadro conferido, com 51 fatos e 17 empresas no detalhe. De 20/11 a 19/12 foram 30 dias e de 21/09 a 19/12 foram 90. Um intervalo invertido exibiu erro e preservou a última seleção válida.
- Gestão mostrou dez alertas na demonstração. Testei prioridade e limpeza. Em Funis, filtrei classe A e restaurei a lista. O filtro de cadastros completos deixou a lista de propostas vazia e uma ficha 4/8 permaneceu bloqueada.
- A prévia da meta de R$ 2.400.000,00 fechou no total informado. Fechei sem salvar. Na rota selecionei 21 paradas com ponto, sem inválidas, responsável identificado e estimativa de 2.677 km. Limpei a seleção sem gerar visitas. Também abri gerenciamento de rotas, importação de vendas e classes.
- Auditoria exibiu 19 eventos na demonstração, zero na pesquisa sem correspondência e 19 após limpar. A busca por “proposta” na Ajuda encontrou 13 artigos. Conferi busca vazia, limpeza, retorno a artigo por fragmento, orientações de 8/8 e 34 slides e presença do controle de impressão. Não imprimi. Os artigos de IA, canal de mensagens e Minha Conta não integram os 33 abertos.
- A rodada visual precedeu os ajustes finais no resumo de localização, origem de atividades e controles da tabela da Carteira. Esses ajustes passaram por testes automatizados e compilação. Repetir a inspeção visual desses três pontos em homologação. Não há gravação em vídeo anexada.

## 2. Rastreabilidade dos 28 itens

Cada linha identifica o problema, o ajuste feito e o teste ou decisão ainda necessário. Os caminhos de código são relativos a `web/src`. Uma verificação local não equivale ao aceite comercial.

| Item | Causa e implementação na candidata | O que verificar antes de liberar |
|---|---|---|
| BASE-01 | Visibilidade, participação e autoria eram usadas como equivalentes. Os seletores de operação, participantes de meta e venda consolidada separam esses conjuntos. | Combinar gestor vendedor, participante inativo, representante, carteira transferida e receita sem responsável em sessões reais. |
| BASE-02 | Agregados podiam agrupar empresa em vez de contar fatos. Gestão e painel passaram a fornecer linhas de composição, unidade e recorte em métricas revisadas. | Ainda falta cobrir todos os cartões, falha de consulta, paginação, zero e permissão negada. |
| MET-01 | Um valor residual podia incluir quem saiu do rateio. A seleção vigente controla o cálculo, preserva históricos e distribui centavos com desempate estável. | Comparar o rateio de sete participantes com o total anual e revisar reativação sem apagar valores inativos. |
| MET-02 | Uma seleção ausente podia cair em pessoa diferente da indicada. A tela trata ausência e seleção válida no mesmo recorte. | Trocar perfil, competência e participação durante a sessão. Conferir título, pessoa e todos os valores. |
| MET-03 | Saldo e ritmo de recuperação usavam referências diferentes. A memória separa original, venda elegível, saldo e recuperação e respeita início e fim da vigência. | Aprovar exemplo com início no meio do trimestre, ano encerrado e venda fora da janela. |
| MET-04 | A nota dependia de regras pouco visíveis. Preservada a fórmula e testados arredondamento no limite e falta de amostra. | Aprovar cortes, mínimos e fator 0,8. Não usar a prévia como autorização de prêmio. |
| GES-01 | Denominadores de equipe e período divergiam. A execução usa a coorte de vencimentos até o dia de corte e distingue ausência de base. O detalhe permite percorrer fatos em grupos de 50. | Comparar conclusão fora da janela, atividades sem data e histórico da equipe. |
| GES-02 | O contador e a lista podiam representar recortes diferentes. Foram revisados filtros de prioridade, identificação dos alertas e acesso ao detalhe. | Conferir ida e volta de cada fila e estado depois da resolução de um alerta. |
| PAINEL-01 | O número intermediário da animação divergia do detalhe. A exibição agora parte do valor calculado. Foram revisados recortes de execução, vendas e atividades. | Conciliar cada linha da matriz do plano em todas as permissões, incluindo cartões sem dados. |
| PAINEL-02 | Anotações e registros para meta tinham nomes ambíguos. O painel explica a inclusão de cobranças. Um mapa comum traduz dez tipos e quatro origens. Visitas geradas pela regra do plano já não recebem autoria de IA. | Aprovar deduplicação de nota vinculada à atividade e tratamento de origens legadas. |
| FIL-01 | A contagem inclusiva acrescentava um dia. Os intervalos civis de São Paulo usam limites inclusivos e rejeitam inversão. | Repetir em dispositivos com fuso diferente e nas viradas de ano. |
| FIL-02 | Limpar filtros podia manter seleção ou ordenação escondida. Revisados resets em Carteira, Funis e Dashboard. | Conferir histórico do navegador e retorno de ficha após múltiplos filtros. |
| FIN-01 | Atribuir venda pelo dono atual e somar novamente um ganho distorcia receita. Venda persistida prevalece, ganho sem vínculo serve de complemento. A importação valida planilha, data, valor brasileiro e identidade por empresa. | Importar duas vezes no ambiente isolado, simular interrupção entre lotes de 500 e conciliar valores sem atribuição. Não há atomicidade do arquivo inteiro. |
| FIN-02 | Gasto ausente era confundido com zero e previsão. A composição separa previsto e realizado, respeita zero explícito e considera elegibilidade por competência. | Aprovar início da série de custos, CAC, ROI e LTV. Verificar proteção de valores financeiros em todas as respostas. |
| CAD-01 | Ficha, seleção e servidor podiam discordar. Os oito critérios permanecem. Testei oito faltas individuais e o caso completo, telefones legados e alteração do vínculo de rotas. | Conferir tarefa única e propagação do oitavo item após nova sessão. Não preencher lacunas reais. |
| CAD-02 | Potencial ausente não deve virar C. Mantidos os limites inclusivos, indicação de ausência e validação de parâmetros ordenados. | Repetir nos quatro módulos com prazo de foco personalizado. |
| CART-01 | O total de referência podia excluir o status aberto. O denominador agora acompanha a situação. A ordenação por responsável usa nome em pt-BR, ID para desempate e ausentes ao fim. Cabeçalhos têm botões de teclado. | Verificar resultado visual em telas estreitas, cartões e tabela com a mesma pesquisa. |
| FICHA-01 | Visibilidade histórica também expunha comandos comerciais. Há restrição visual e revalidação nas entradas de escrita revisadas. Datas técnicas recebem identificação própria. | Verificar restauração, revogação simultânea, entradas alternativas e exceções autorizadas. |
| FUN-01 | Etapas históricas compartilham uma coluna. O avanço manual confere versão, etapa adjacente, critérios configurados, confirmações reconhecidas e tarefa. Dependência suspende o alerta de estagnação correspondente. | Reconciliar regras legadas de banco e critérios sem correspondência antes de liberar. Testar arraste e diálogo no mesmo funil. |
| PROP-01 | O bloqueio precisava chegar ao servidor. O fluxo revê escopo, cadastro 8/8, contato e oportunidade antes da operação, aguarda resposta e separa a marcação manual. | Testar dois uploads simultâneos, falha de armazenamento, geração autorizada e limpeza de órfãos. A verificação prévia sozinha não garante unicidade concorrente. |
| PROP-02 | Um anexo inválido podia desaparecer da saída. A validação compartilhada interrompe a geração, respeita 10 MiB e confere o documento resultante. Teste de 9 páginas mais 2 resultou em 11. O HTML completo tem 34 slides. | Aprovar D7, conferir impressão, PDF protegido real, acentos, ordem, valores e anexo. O teste de proteção foi simulado. |
| ROT-01 | Seleção individual e coletiva divergiam. O mesmo teste de elegibilidade confere situação e coordenadas. A tela distingue ponto aproximado, responsável, parada única e estimativa. | Conferir limite de 25, agenda, troca de responsável e resultado real de trajeto em ambiente controlado. |
| ROT-02 | O cliente podia sinalizar sucesso antes de persistir. O comando agrupa plano, paradas, visita e tarefa interna em transação. Repetições com o mesmo UUID e cancelamento planejado foram testados. | Simular perda da resposta e reabertura em duas abas. Reutilizar a mesma identidade. Dois UUIDs distintos não são deduplicados por conteúdo. |
| ROT-03 | O lote considerava situações fora do planejamento. Agora o resumo separa ativas, espera, perdidas, arquivadas, precisão e pendências. O lote revê versão e coordenadas, preserva cidade e UF e permite retomar falhas. | Conferir dados históricos com coordenadas parciais. A proteção de cidade e UF aqui se refere ao lote. O caminho anterior de edição individual ainda merece revisão separada. |
| UX-01 | Busca vazia e seleção pelo teclado não orientavam a navegação. Agora há estado vazio e controle por teclado. Registrar exige ação para interpretar e descarta prévias antigas. | Repetir com leitor de tela, permissão de áudio negada e sessão expirada. |
| CFG-01 | A última edição podia sobrescrever outra. As configurações revisadas conferem função, parâmetros e versão lida. A interface preserva a edição em conflito. | Simular dois administradores, erro de rede e recuperação, inclusive edição de equipe e perfil. |
| AUD-01 | A janela recente não representava todo o histórico. A consulta de gestão filtra antes da página, usa cursor de 50 e preserva microssegundos e IDs. Teste com 805 eventos, empates, outra organização e inserção concorrente. | Medir plano de consulta e p50/p95 em volume representativo. Rever dados exibidos conforme perfil e retenção. |
| AJU-01 | A documentação divergiria se editada só na interface. Atualizada a fonte em docs/manual/conteudo-ajuda.json e geradas as versões integrada e independente. | Revisar impressão, destinos após autenticação e orientação definitiva de propostas após D7. |

## 3. Jornadas de homologação

A coluna do meio resume a evidência disponível nesta execução. A última coluna indica o próximo ensaio em massa descartável, com serviços externos simulados. Para toda escrita, abrir nova sessão e conferir estado, autoria, trilha, repetição e limpeza.

| ID | Evidência local | Próximo ensaio |
|---|---|---|
| H01 | Demonstração sem login real | Login, saída, recuperação, expiração e limpeza de cache entre perfis. |
| H02 | Leitura dos requisitos e validações de acesso | Criar com documento, nome ou telefone repetido. Conferir primeira oportunidade e próximo passo. |
| H03 | Controles de edição e arquivos históricos revistos | Salvar e cancelar cadastro, contato e estratégia. Forçar erro no vínculo. |
| H04 | 7/8 e 8/8 sintéticos, contato inativo, múltiplas rotas | Alterar o último vínculo e comparar tarefa única e resumos recarregados. |
| H05 | Conclusão de pendente e em andamento, duas chamadas concorrentes e reversão por falha no PostgreSQL | Reagendar e cancelar pela interface, validar auditoria e repetição depois de perder resposta. |
| H06 | Avanço, salto, retorno, versão divergente em um microssegundo, arquivamento e tarefa inválida no lote | Comparar arraste e formulário, histórico e regras com as migrations completas. |
| H07 | Espera excluída dos riscos testados | Entrar em espera, validar data, condição e motivo. Simular vencimento e retorno. |
| H08 | Consolidação de receita, dono anterior e vendas sem vínculo | Primeira venda, recompra, perda, motivo, recorrência e pós-venda únicos. |
| H09 | Restrições de escrita e leitura histórica | Arquivar e restaurar com perfis diferentes. Confirmar D6 e ausência de efeito sobre receita passada. |
| H10 | Sem disparo real | Criar uma cobrança interna fictícia. Conferir destinatário, autoria e ausência de entrega externa. |
| H11 | Cadastro incompleto bloqueado, PDF sintético e HTML | Gerar com cadastro completo, rever condições, persistir, baixar e distinguir marcação de envio. |
| H12 | Datas e valores brasileiros, identidade da venda, leitura da tela de importação | Subir XLSX sintético duas vezes, conferir rejeições, totais, falha de lote e retomada. |
| H13 | Seleção com 21 pontos e descarte. Provedor simulado com homônimo, cidade aproximada, alteração concorrente e limite de serviço | Conferir lote completo e retomada pela tela, pontos manuais e CEP preservados. |
| H14 | Duas confirmações simultâneas pelo mesmo ID, repetição, falha na segunda parada, cancelamento | Repetir em duas abas autenticadas, incluindo expiração, tarefa interna e leitura posterior. |
| H15 | Simulação de R$ 2,4 milhões, classes, validação de versão e permissões simuladas | Salvar como administrador fictício e recarregar como gestor e vendedor. |
| H16 | Casos de vigência, saldo, arredondamento e falta de amostra | Aprovar memória com casos reais anonimizados e componente externo exclusivamente simulado. |
| H17 | Detalhe de execução, contagens da auditoria e paginação sintética | Percorrer todos os cartões e páginas por perfil, comparar somas com consultas independentes. |
| H18 | Validações de função e escopo em rotas revisadas | Trocar perfil e organização, verificar equipe sem convite e revogação no meio de edição. |
| H19 | Quatro exemplos de prévia manual e descarte | Simular recusa de áudio, falhas, demora e resposta do modelo fora de ordem. |
| H20 | Cinco tamanhos de tela | Recolher menu, alternar tema e alterar disposição em duas contas fictícias, restaurar e recarregar. |
| H21 | Ajuda, pesquisa, 33 artigos e leitura de agenda | Revisar foco e Esc, notificações, impressão e modo TV sem marcação de leitura indevida. |
| H22 | Conflito de configuração simulado e concorrência SQL | Cortar conexão antes e depois da confirmação, preservar rascunho, reconciliar pelo ID e recuperar fluxo. |

## 4. Decisões comerciais abertas

As decisões abaixo são propostas para aceite. Guardar responsável, vigência, exemplo numérico e efeito histórico de cada decisão no PR. Nenhuma delas muda a lista dos oito requisitos.

| ID | Recomendação | Aceite |
|---|---|---|
| D1 | Preservar a base de premiação vigente, mostrar recuperação à parte e explicitar o fator 0,8. | Produto e direção comercial |
| D2 | Separar vendedor operacional, participante de meta e pessoa com custo. Respeitar participação configurada. | Gestão comercial |
| D3 | Adotar a coorte de vencimentos como referência. Definir atraso por dia ou hora, notas vinculadas e datas ausentes. | Gestão e QA |
| D4 | Separar previsto, gasto e custo elegível. Definir marco inicial e três meses mínimos de LTV. | Financeiro e produto |
| D5 | Exigir ponto válido para trajeto, destacar aproximações e identificar responsável. Decidir se haverá agenda avulsa sem ponto. | Operações comerciais |
| D6 | Restringir arquivadas a consulta e restauração autorizada. Documentar exceções. | Produto |
| D7 | Identificar PDF direto executivo e HTML completo. Decidir se download também precisa do modo completo. | Comercial e produto |
| D8 | Separar espera, excluir arquivadas da previsão ativa e manter receita histórica sem atribuição em grupo próprio. | Gestão e financeiro |

## 5. Ordem de revisão e liberação

1. **Confirmar ambiente e versão.** Conferir SHA da imagem publicada, migrations efetivamente aplicadas, especialmente 0023 e 0031 a 0034, fuso e versão de configuração. O acesso à API não demonstra conectividade PostgreSQL. O endereço interno do banco não resolveu a partir do Mac. Testar DNS, TLS e privilégios dentro de homologação, sem abrir o banco de produção à internet.
2. **Travar as regras de maior impacto.** Revisar `server/stage-policy.ts`, `server/persist.ts` e a regra SQL da migration 0007. O caminho existente de avanço usa `app.bypass_stage_rules` na transação. O novo validador cobre o avanço manual, mas o caminho de IA e requisitos históricos como `technical_need` e `path_defined` não têm equivalência comprovada. Mapear cada critério, testar os triggers e bloquear a liberação de avanços divergentes.
3. **Verificar isolamento.** Exercitar administrador, gestor vendedor, vendedor, representante, usuário inativo, conta transferida e segunda organização. Revisar comandos com autorização anterior à transação e acesso por oportunidade ou rota. Comparar RLS, token da sessão, função de conexão e escopo das respostas de orçamento e auditoria.
4. **Ensaiar falhas.** Rodar H01–H22 em cópia descartável com autenticação, armazenamento e esquema representativos. Conferir concorrência de proposta, retomada da importação e confirmação de plano. A leitura atual de rotas ainda limita planos a 200 e pode devolver lista vazia em falha de consulta. Diferenciar ausência e indisponibilidade e paginar paradas antes de certificar grandes volumes.
5. **Reconciliar em leitura.** Comparar a versão anterior e a candidata com a mesma data e parâmetros. Identificar divergências por registro e critério. Medir p50/p95 de abertura e filtros de painel, carteira e histórico. Anexar capturas sanitizadas, sem documentos, números de contato ou segredos.
6. **Revisar e aprovar.** Usar as áreas e a ordem do §11.1 do plano. Registrar aceite de D1–D8, revisão de outro desenvolvedor, gestor e usuário comercial, autorização de fase e liberação. A branch local não altera a versão publicada.
7. **Liberar e acompanhar.** Só após aceite, usar a implantação controlada existente. Monitorar divergências de totais, permissões, comandos repetidos, contagens, latência e erros. Verificar somente leituras autorizadas em produção. O canal de mensagens exige avaliação própria.

### Reversão

Antes da integração, basta manter a versão atual. Se uma versão posterior for implantada e divergir, suspender a operação afetada, restaurar o artefato compatível anterior e conciliar os comandos já aceitos pelos respectivos identificadores. Evitar repetir ações com resposta incerta. Para divergência de prêmio, suspender uso oficial até confirmar a fórmula aprovada. Este pacote não adiciona migrações nem exige desfazer dados históricos.

### Referências para revisão no repositório

- Controle de mudança em `docs/changes/SM-2026-12-19-001-correcao-crm.md`, decisão proposta em `docs/adr/ADR-007-comandos-crm-e-auditoria.md` e registro no §19 de `PLANO_IMPLEMENTACAO.md`.
- Cálculos e coortes em `web/src/lib/goals.test.ts`, `dashboard.test.ts`, `dates.test.ts` e `indicadores.test.ts`.
- Cadastro, proposta e vendas em `web/src/lib/cadastro.test.ts`, `proposal.test.ts`, `sales-import.test.ts` e `web/src/server/proposal-check.test.ts`.
- Acesso, configuração e localização em `web/src/server/company-access.test.ts`, `web/src/app/api/config/route.test.ts` e `web/src/server/geo/locate-companies.test.ts`.
- Transações, versão e histórico em `web/src/server/route-command.test.ts`, `activity-command.test.ts`, `stage-policy.test.ts` e `audit-query.test.ts`.
