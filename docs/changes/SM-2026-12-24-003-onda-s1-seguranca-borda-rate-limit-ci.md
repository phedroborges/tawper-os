# SM-2026-12-24-003 — Onda S1 de Segurança: Borda HTTP, Rate Limit, CSRF, Sanitização e Sentinela de Rotas no CI

```text
ID: SM-2026-12-24-003
Data: 24/12/2026
Solicitante: Phedro Borges
Problema observado: A auditoria do plano de segurança (7,5 → 9,2+/10) identificou ausências na borda HTTP: cabeçalhos de segurança (`HSTS`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `CSP-Report-Only`), proteção contra força bruta/abuso no login e rotas caras de IA/PDF/WhatsApp, guarda CSRF explícita por `Origin`/`Host` em `/api/*`, brecha de Open Redirect (`//dominio`) no parâmetro `next` do login, sanitização de `filename` em `Content-Disposition`, vulnerabilidade transitiva alta em `zod` e ausência de teste sentinela impedindo novas rotas sem autenticação.
Decisão anterior afetada: PLANO_IMPLEMENTACAO.md — Fase 1 (Fundação de engenharia / Gate G1) e Plano de Segurança em 4 Ondas (Onda S1 aprovada em 24/12/2026).
Fases e dados afetados: Camada HTTP/middleware (`next.config.ts`, `middleware.ts`, `lib/http-security.ts`, `lib/safe-redirect.ts`), rate limiter em memória (`server/security/rate-limit.ts`), rotas de login/Google/PDF/locais/WhatsApp, testes de segurança (`edge-guards.test.ts`, `route-auth-guard.test.ts`), `web/package-lock.json` (`npm audit fix`) e `.github/workflows/ci.yml`. Nenhuma alteração de schema ou dados.
Opção escolhida: Blindagem completa da borda HTTP com CSP em modo `Report-Only` inicial (zero risco de quebrar mapas/áudio/mídia), rate limit limitado em memória (teto de 5.000 chaves) com suporte a `cf-connecting-ip`, guarda CSRF respeitando `x-forwarded-host`/`APP_PUBLIC_URL` e teste sentinela automático cobrindo 100% dos arquivos `web/src/app/api/**/route.ts`.
Plano de migration/backfill: Nenhum.
Plano de teste: `npm run typecheck && npm test && npm run lint`, `npm audit --omit=dev --audit-level=high` zerado e 3/3 jobs verdes no GitHub Actions.
Plano de rollback: Reverter o PR na `main`.
Aprovador: Phedro Borges (plano aprovado em 24/12/2026).
```
