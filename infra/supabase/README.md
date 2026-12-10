# Supabase auto-hospedado (EasyPanel)

Cópia de `supabase/code` de [easypanel-io/compose](https://github.com/easypanel-io/compose), versão `18-05-2026` (commit `11e9c26`): `docker-compose.yml`, `volumes/`, `.gitignore` e `.gitattributes`.

Única alteração: imagem do banco de `supabase/postgres:15.8.1.085` para `supabase/postgres:17.6.1.084`.

- EasyPanel: serviço Compose, caminho `/infra/supabase`, arquivo `docker-compose.yml`.
- Variáveis: gerar com `node supabase/gerar-env-selfhost.mjs https://endereco-da-api` e colar na aba Environment. Nunca comitar.
- Plano da migração: `docs/plano-migracao-easypanel.md`.
