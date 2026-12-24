# SM-2026-12-24-002: "i" que explica como cada número é calculado

- **ID:** SM-2026-12-24-002
- **Data:** 24/12/2026
- **Solicitante:** Phedro Borges
- **Problema observado:** a equipe pergunta com frequência como o sistema chega ao potencial, ao cliente em risco e aos demais números. A regra só existia no código.
- **Decisão anterior afetada:** nenhuma. Nenhuma fórmula mudou.
- **Fases e dados afetados:** Meu dia, Carteira, ficha do cliente, Funis, Rotas, Metas, Relatório semanal, Gestão, Painel, Atendimento IA, Configurações da carteira e Ajuda. Nenhum dado muda.
- **Opção escolhida:**
  - Um "i" ao lado do indicador abre a explicação ao passar o mouse, tocar ou chegar pelo teclado. No selo de risco, mostra também o motivo daquele cliente.
  - Os textos ficam em um só arquivo, `web/src/content/metricas.json`, usado pelo "i" e pela Ajuda. O "i" mostra os limites configurados; a Ajuda mostra os iniciais.
  - A Ajuda ganha o assunto "Como é calculado", com nove artigos (53 no total).
  - Na rodada de testes: o vendedor que digita o endereço dos Registros vê "Acesso restrito" em vez da tela vazia, e Nova empresa diz a ele que nome e telefone são conferidos só na própria carteira.
- **Plano de migration/backfill:** nenhum.
- **Plano de teste:** `metricas.test.ts` (textos completos, limites configurados, Ajuda igual ao "i", motivos do risco) e abertura de cada "i" no navegador, como gestor e vendedor, no computador e no celular.
- **Plano de rollback:** reverter o commit.
- **Aprovador:** Phedro Borges, em 24/12/2026 (pediu a publicação).
