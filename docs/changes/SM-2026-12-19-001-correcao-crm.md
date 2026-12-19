# SM-2026-12-19-001 — Manutenção do CRM da revisão 1.0

- Data e solicitante — 19/12/2026, Phedro Borges.
- Problema observado — ranking acima da meta, seleção divergente, indicadores e períodos inconsistentes, dúvidas de cadastro e confiabilidade das rotas. Referência na revisão 1.0 do plano técnico de correção das inconsistências.
- Decisão anterior afetada — manutenção antecipada das telas existentes da SM-2026-12-18-001 durante F0. Preservar os oito requisitos, dados de origem, bloqueio de proposta e regras de premiação. Nenhum gate muda de estado.
- Fases e dados — F0 em andamento. Correções isoladas dos módulos demonstrados de CRM, acesso, configuração e indicadores. Fora de escopo a integração de mensagens, a VPS, cargas e saneamento dos dados reais.
- Alternativas — corrigir números na base mascararia o defeito. Alterar diretamente a versão publicada impediria uma comparação isolada.
- Opção escolhida — branch local a partir de 5232289. Corrigir as fontes de cálculo, validações e explicações. Decisões comerciais D1–D8 permanecem sujeitas a aceite.
- Migração e backfill — sem regravação de cadastros, alteração de esquema ou mudança retroativa de valores persistidos.
- Testes — reproduções sintéticas com datas fixas, testes de unidade e integração simulada, TypeScript, lint, build e navegação local. Registrar limites em docs/evidencias.
- Reversão — descartar a versão candidata ou reverter os commits em ordem inversa antes de uma nova integração. Manter a base intacta.
- Aprovador — Phedro Borges autorizou iniciar o plano em 19/12/2026. Aprovação para publicação, aceite comercial e encerramento de gate continuam pendentes.

## Situação da candidata em 19/12/2026

- [x] Isolar código, preservar origem e registrar a [decisão proposta](../adr/ADR-007-comandos-crm-e-auditoria.md).
- [x] Registrar alterações, testes, limites e pendências em [evidências de execução](../evidencias/2026-12-19-correcao-crm.md).
- [ ] Revisar versão efetiva do banco, permissões, tarefas, critérios históricos e concorrência na homologação.
- [ ] Aprovar D1–D8 e completar H01–H22 com gestor e usuário comercial.
- [ ] Obter revisão independente, autorização de fase e liberação antes de integrar.
