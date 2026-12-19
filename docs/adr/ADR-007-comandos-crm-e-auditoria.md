# ADR-007 — Consistência dos comandos de CRM e leitura da auditoria

**19/12/2026 · Proposta para revisão em F0**
Solicitação [SM-2026-12-19-001](../changes/SM-2026-12-19-001-correcao-crm.md). Candidata em `codex/correcoes-tawper-os`. A aprovação comercial e o Gate G0 permanecem pendentes.

## Contexto

O navegador podia exibir êxito antes de persistir o plano de visitas. Falhas entre gravações de atividades e seu próximo passo podiam deixar trabalho incompleto. A consulta da auditoria pela janela recente não conseguia responder por todo o histórico. Uma conta visível por histórico também pode estar arquivada. A manutenção deve preservar os dados recebidos, trabalhar com os oito requisitos existentes e suportar retorno à revisão anterior.

## Decisão proposta

1. Manter sessão, identidade e organização no servidor. Revalidar o escopo nas entradas de escrita do CRM. Permitir consulta de arquivadas e exigir restauração autorizada antes de novas operações comerciais nas entradas cobertas. A política D6 ainda requer aceite.
2. Usar o cliente PostgreSQL já empregado pelo servidor onde múltiplas operações exigem atomicidade. Inicializar o contexto de autoria com `app.crm_begin`. No planejamento, serializar o UUID do plano, validar associação, agenda e paradas e só confirmar ao final. Repetir o mesmo identificador após resposta perdida. Planos distintos exigem conciliação separada. Cancelar apenas o plano ainda planejado e preservar histórico.
3. Na conclusão, travar a atividade e validar a regra atual. Incluir o próximo passo na mesma transação. Na mudança manual de etapa, validar a versão temporal e os requisitos atuais, persistir confirmações reconhecidas e adicionar tarefas na transação. Em conflito, reler o estado. A regra antiga de banco para o avanço precisa ser reconciliada com as colunas consolidadas da interface antes da liberação.
4. Manter configurações via Supabase, com validação e comparação da versão lida. Preservar edição no conflito. Manter a proposta e o arquivo em serviços separados, com validação antes do upload e compensação de falha. Essa compensação ainda requer acompanhamento de órfãos.
5. Reservar o histórico completo à gestão. Consultar em transação somente leitura, com organização e filtros antes da página e ordenação por instante e ID. Manter o corte por ID máximo entre páginas. Esse limite exclui inserções posteriores com IDs maiores, sem garantir uma fotografia distribuída entre transações. Preservar microssegundos e bigint em texto. Evitar cache compartilhado.

## Alternativas e consequências

- Encadear chamadas independentes via HTTP mantém a implantação simples, mas permite efeitos parciais. Compensar no navegador também falha quando a conexão é perdida.
- Funções SQL dedicadas podem centralizar permissões e reduzir conexões. Exigem migração revisada, análise de privilégios e ensaio de compatibilidade. Nenhuma alteração de esquema faz parte desta versão.
- O uso direto de PostgreSQL exige conferir `DATABASE_URL`, DNS interno, TLS, função de conexão, limites do pool e privilégios no ambiente de homologação. O protocolo de conexão local por socket valida a lógica SQL em esquema reduzido. Não comprova políticas do Supabase, identidade, desempenho, triggers nem conectividade do contêiner.
- A autorização de alguns comandos acontece antes da transação. Testar a troca simultânea de carteira e revogação de vínculo. Para bloqueio forte, repetir a checagem dentro da transação ou em função com escopo explícito.
- A consulta do histórico agrega totais e pode ser cara em bases grandes. Medir planejamento, latência e índices antes de liberar. Exibir erro quando a consulta falhar. Tratar a janela de eventos recentes como parcial.

## Evidência e reversão

Os testes de rotas, atividades, etapas e auditoria são reproduzíveis com `web/scripts/test-crm-postgres.sh`. Ver [relatório de execução](../evidencias/2026-12-19-correcao-crm.md). A decisão exige revisão independente e ensaio em ambiente descartável compatível com o banco efetivo. Até lá, manter a revisão publicada. Se integrada, retornar ao artefato compatível anterior e conciliar operações já confirmadas por identificador e trilha, sem restaurar a base sobre transações legítimas.
