# SM-2026-12-24-001: nota do vendedor em Metas, aviso de CNPJ repetido e PDF da proposta

- **ID:** SM-2026-12-24-001
- **Data:** 24/12/2026
- **Solicitante:** Phedro Borges (pediu uma rodada de testes)
- **Problema observado:**
  - Em Metas, o vendedor via uma nota menor que a vista pela gestão. A parte do WhatsApp (20%) vinha de `/api/registros`, que nega o vendedor, e a tela contava zero sem avisar.
  - Ao cadastrar um CNPJ que já está na carteira de outra pessoa, aparecia o erro técnico do banco, em inglês.
  - No PDF da proposta, a logo saía cortada ("Ta"), o valor perdia os centavos (R$ 1.500,50 virava R$ 1.501) e a foto invadia o texto nas páginas 3 e 7.
  - Sem quantidade ou modelo de máquinas no cadastro (caso de todos os 426 clientes ativos), a proposta inventava "10 máquinas" e "Case / John Deere". O telefone do vendedor saía como +5517….
  - A proposta imprimia o campo "Observações" do cadastro na página 2 ("Objetivo técnico"). 344 dos 426 clientes ativos têm algo escrito ali, em boa parte anotação interna da migração.
- **Decisão anterior afetada:** nenhuma. O texto das conversas continua só para gestores.
- **Fases e dados afetados:** Metas, cadastro de cliente e PDF da proposta. Nenhum dado muda.
- **Opção escolhida:** `/api/registros?resumo=1`, liberado para quem está logado, devolve só pessoa, data e resultado. `companyError` traduz o CNPJ repetido, sem dizer com quem o cliente está. O PDF passa a usar a logo oficial (`/brand/tawper-logo-white.svg`) e o valor com centavos. Sem o dado, a proposta diz "Frota a levantar em conjunto" e "a confirmar na visita técnica". O telefone sai como (17) 9 9999-9999. As observações do cadastro não entram mais na proposta: a página 2 usa o texto padrão, que quem edita o padrão da proposta ainda pode trocar antes de gerar o PDF.
- **Plano de migration/backfill:** nenhum.
- **Plano de teste:** `registros/route.test.ts`, `persist-duplicate.test.ts` e comparação da tela Metas entre gestora e vendedor no banco local, e PDF gerado pela tela e conferido página a página.
- **Plano de rollback:** reverter o commit.
- **Aprovador:** Phedro Borges, em 24/12/2026 (pediu a publicação).
