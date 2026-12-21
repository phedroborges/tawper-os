# SM-2026-12-20-002 — Homologação, rodada 2: telas que faltavam, volume e IA

- Data e solicitante — 20/12/2026, Phedro Borges ("faça o que falta… tem que estar tudo alinhado").
- Ambiente — cópia local do banco (todas as migrations), oito perfis de teste, dados fictícios, 528 empresas, cerca de 6 mil atividades e 1.648 negócios. Os volumes da produção são 456 empresas e 1.369 atividades. WhatsApp ficou fora do escopo.

## Defeitos encontrados e corrigidos

1. **Cobrar não gravava nada.** Mostrava "Cobrança enviada", mas sumia ao recarregar e o vendedor nunca recebia. O sino não lia notificações do banco.
   - Agora `server/nudges.ts` grava, numa transação com `crm_begin` (autor na auditoria), a interação "Comentário do gestor" na ficha e a notificação para o vendedor.
   - O snapshot traz as notificações de cada pessoa, e "marcar como lidas" grava `is_read` e `read_at`.
   - Só admin e gestor cobram (403 para os outros). O texto não pode ficar vazio e o vendedor tem de estar ativo.
2. **"Pergunte à IA" sempre caía nas respostas por palavra-chave.** O contexto tinha 1,27 milhão de caracteres para um gestor e 378 mil para um vendedor, contra o limite de 160 mil.
   - Agora `systemContext` cabe em 100 mil: as empresas citadas na pergunta vão completas, e as demais vão em tabelas resumidas.
   - O WhatsApp da base usa só o espaço que sobra.
   - Medido com o volume local: 77 a 97 mil caracteres para o gestor e 31 a 55 mil para o vendedor.
3. **Avanço automático e botão Mover criavam só a 1ª tarefa da etapa.** Agora criam todas, como o diálogo.
4. **Prazos em dias corridos caíam em domingo ou feriado** (ex.: "vence sex 25/12"). Agora usam `relUtil`, o dia útil seguinte, em:
   - tarefas de etapa, Nova tarefa, Reagendar (inclusive os atalhos +n dias), próximo passo e Copiloto;
   - o próximo passo do cadastro novo;
   - a tarefa automática "Completar o cadastro do cliente": 2º dia útil às 10h de Brasília. Antes vencia na hora do clique, e o servidor roda em UTC.

   O pós-venda continua em 5 dias corridos, porque essa é a regra da função `crm_win_deal` no banco.
5. **Contato aceitava e-mail inválido.** Agora a validação acontece na tela e no servidor.
6. **Cadastro novo com CEP geral da cidade** (ex.: 15400-000, Olímpia), comum em usina e fazenda, não salvava porque o ViaCEP não o conhece.
   - Com cidade e UF digitadas, o ponto vai para o centro da cidade (precisão "cidade").
   - A mensagem de erro agora diz exatamente o que falta (antes não citava o CEP).
7. **Metas › "Meta de … (este mês)"**: com a meta de vendas começando em janeiro, o cartão de registros dizia "0 de 40, exigido 40/dia útil". A lista de regressão, no mesmo mês, dizia "1014/40, batida". Agora os dois usam o mês corrente. **Este defeito existe hoje na produção.**
8. **Painel e Modo TV**:
   - "R$ 1300 mil" virou "R$ 1,3 mi" (formato curto padrão);
   - o Modo TV dizia "Meta mensal não configurada" com a meta já definida para janeiro; agora diz quando ela começa.
9. **Transcrição de áudio que falha** na nota da ficha e no Cobrar não avisava nada. Agora avisa, como já fazia o Registrar.
10. **Textos e pequenos ajustes de tela**:
    - Minha conta não mostrava "senhas diferentes" e não avisava que a foto ou os dados ainda não tinham sido salvos;
    - o erro de tarefa sem título na etapa não dizia qual tarefa;
    - "Dê um nome à rota." ficava na tela depois de corrigido;
    - o Registrar com IA não dizia que o funil anda uma etapa por vez;
    - o título sugerido ao concluir não seguia o tipo escolhido;
    - a auditoria tinha rótulos em inglês ("memberships", "is_active").
11. **Exclusão de empresa**: a linha automática da auditoria ficava sem autor. Agora leva o autor (Murilo).

## Conferido e aprovado na tela

- Ficha: nota, Com IA, Anexar orçamento (PDF, nº ERP), Gerar proposta, critérios e mudança de etapa, Em espera e Retomar, Editar cadastro, Dados técnicos e conta foco.
- Propostas: busca e filtros.
- Unir cadastros (duplicado por nome e CNPJ), reabrir cliente perdido e excluir empresa:
  - a exclusão pede motivo e só o Murilo pode fazer;
  - admin recebe 400, gestor e vendedora recebem 403.
- Rotas: montar, confirmar (2 visitas na terça e 2 confirmações na segunda), editar e excluir.
- Gestão: filtros, busca, Definir próximo passo, Cobrar.
- Painel: filtros e Modo TV.
- Metas: definir 2027 e dividir por igual.
- Modo claro, busca da Ajuda.
- Entrar e sair: a senha errada mostra a mensagem certa.
- Celular (375 px): Meu dia, Carteira, ficha.
- Desempenho com 528 empresas:
  - snapshot de 750 KB comprimido (gestor) e 566 KB (vendedora);
  - Carteira em 0,8 s, Funis em 0,1 s, Painel e Gestão em 0,6 s, Rotas em 0,3 s.

## Bloqueio fora do código

A chave da OpenAI (a mesma da produção) responde `insufficient_quota` (sem crédito). Enquanto não houver crédito, toda a IA cai nas respostas automáticas: Pergunte à IA, Registrar com IA, Copiloto, transcrição e agente do WhatsApp. Só quem paga a conta resolve.

## Fase 2 (fica registrado, não entra agora)

1. **Autor da auditoria nas gravações via supabase-js** (cerca de 55 pontos): rotas, equipe, regras e tarefas novas aparecem como "Sistema".
   - Proposta: migration em que `app.actor_uid()` também lê um cabeçalho do servidor (`x-tawper-actor`) quando o papel é `service_role`, mais um cliente admin com o autor.
2. **Lembrete diário** mostra o 2º dia útil seguinte (regra proposital; rever).
3. **IA**: ao ler um prazo ("até sexta"), não conhece feriado e pode sugerir 25/12.
4. **Retomar conta** não cria próximo passo; o alerta "sem próximo passo" avisa.
5. **Pós-venda** em dias corridos dentro de `crm_win_deal`. Mudar exige uma migration.
6. **Proposta sem PDF do ERP**: "Registrar envio manual" não grava o valor digitado.
7. **Observação da mudança de etapa** fica só em `opportunity_stage_history` e não aparece no histórico da ficha.
8. **Histórico da venda** sem ponto de milhar ("R$ 17500,00"), que vem da função SQL da migration 0020.
9. **Carteira**: desenha todas as linhas (cerca de 20 mil nós com 528 empresas). Virtualizar se a base crescer muito.
10. **Gerenciar rotas**: os cartões "Localização dos clientes" ficam em 0 quando os pontos não têm precisão gravada (base antiga).

## Registro

- Testes: vitest com 298 aprovados e 7 ignorados (novos: contexto da IA, prazo em dia útil, e-mail, regras de etapa, prazo do cadastro em UTC), tsc, eslint nos arquivos alterados (só 2 avisos antigos) e build.
- Sem migration e sem mudança de esquema.
- Reversão: reverter o commit.
- Aprovador: Phedro Borges decide a publicação.
