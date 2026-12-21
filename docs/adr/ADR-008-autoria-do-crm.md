# ADR-008 · Autoria de alterações comerciais via PostgREST

Proposta para a SM-2026-12-21-001. Aguardando aplicação controlada.

Os comandos SQL já informam a pessoa na transação. Escritas com o cliente administrativo compartilhado podiam aparecer como automação. Guardar o autor em uma variável global mistura sessões concorrentes. Migrar todas as escritas de uma vez para funções SQL elevaria o risco da revisão.

A alternativa escolhida usa contexto assíncrono por requisição validada. O cliente do servidor envia a identidade apenas nas escritas REST sob esse contexto. O banco só usa o cabeçalho para o papel de serviço. A identidade autenticada e o contexto explícito da transação têm precedência. Não copiar cabeçalhos de entrada ou gravar o autor nas credenciais compartilhadas. O canal de mensagens e processos de automação permanecem fora desse contexto.

Instalar a migration 0035 em homologação e conferir autor em duas sessões e uma automação. Não reescrever registros antigos. Para desfazer, remover o contexto na aplicação e restaurar a função app.actor_uid da migration 0020 sem executar o restante dela. Não há alteração de tabelas ou concessão de privilégios.
