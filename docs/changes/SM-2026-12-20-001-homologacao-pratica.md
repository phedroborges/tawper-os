# SM-2026-12-20-001 — Correções da homologação prática da candidata

- Data e solicitante — 20/12/2026, Phedro Borges ("teste o sistema na prática, como se fosse um humano").
- Problema observado — teste de ponta a ponta numa cópia local do banco (todas as migrations, dados fictícios, sete perfis de teste), com WhatsApp fora do escopo. Defeitos encontrados na candidata `codex/correcoes-tawper-os` (b06adea):
  1. Campos de dinheiro descartavam a vírgula: "49999,99" virava R$ 4.999.999 e "30.000,00" virava R$ 3.000.000 (potencial mensal, meta anual, meta por vendedor, limites das classes A/B).
  2. Cadastro novo não gravava a precisão do ponto (`geo_precision`); ponto de CEP que só acha a cidade contava como local exato na rota.
  3. Data sem horário (`planned_date` do plano de rota) aparecia um dia antes no Brasil (lida como meia-noite UTC).
  4. Arquivar deixava tarefas e visitas pendentes; o servidor recusa concluí-las (conta arquivada é só consulta, D6), então ficavam atrasadas para sempre na agenda e na gestão.
  5. Meu dia no celular (375 px): os botões espremiam o título da tarefa até virar "R…".
  6. Auditoria mostrava nomes de campos em inglês (archived_reason, monthly_potential, geo_precision…).
  7. Importação de vendas dizia "já foi importada" para uma linha apenas repetida na mesma planilha.
- Decisão anterior afetada — complementa D6 (arquivada só consulta): ao arquivar, as tarefas abertas são encerradas com o resultado "Encerrada: cliente arquivado", como a venda ganha já faz ("Encerrada: venda ganha"). Restaurar não as reabre; a conta volta sem próximo passo e o alerta de "sem próximo passo" avisa.
- Fases e dados — sem migration, sem mudança de esquema e sem regravar dados existentes.
- Alternativas — esconder da agenda as tarefas de contas arquivadas deixaria os números da gestão errados; permitir concluir tarefa de conta arquivada contraria D6.
- Opção escolhida — `MoneyInput` (texto de rascunho enquanto digita, leitura pt-BR), precisão gravada no insert, data sem horário lida como data local, arquivamento e encerramento das tarefas na mesma transação.
- Testes — vitest 291 aprovados / 7 ignorados (5 novos), tsc, eslint nos arquivos alterados, build, e conferência na tela: potencial 50.000,50 gravado como 50000.50 (classe A); arquivar encerrou 3 tarefas; plano de 22/12 aparece 22/12; agenda legível em 375 px.
- Reversão — reverter o commit; nada no banco depende dele.
- Aprovador — Phedro Borges decide a publicação.
