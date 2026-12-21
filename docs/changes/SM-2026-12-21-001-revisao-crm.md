# SM-2026-12-21-001 · Revisão de homologação do CRM

Solicitação de Phedro Borges em 21/12/2026 para corrigir as inconsistências do diagnóstico de 20/12 na revisão 1.0. Manutenção da aplicação existente durante a F0. Nenhum gate encerrado.

- Problema e alcance. Os achados R01 a R16 afetam métricas, valores, rotas, agenda, autoria e validação de comandos comerciais.
- Decisões preservadas. Manter os oito requisitos e cadastros recebidos, o executor da rota como a pessoa logada, a regra de execução já usada no Painel e os controles de acesso da organização.
- Alternativas. Evitar flexibilização do cadastro, alteração retroativa, outra fonte de mapas ou um novo canal de entrega. Preferir componentes e transações já existentes. Não reclassificar o histórico.
- Dados e migração. Sem carga nem reprocessamento de produção. Ensaiar escritas apenas em base descartável. Não acionar WhatsApp ou recarregar IA.
- Testes. Reproduzir casos do diagnóstico, validar integração de leitura, compilação, regressões, concorrência e cancelamento. Distinguir falha de provedor de resultado funcional.
- Reversão. Reverter a mudança de código e manter eventos legítimos. Conferir comandos antes de repetir qualquer gravação.
- Aprovador do aceite comercial e do gate. Phedro Borges. Registro de implantação separado do desenvolvimento.
