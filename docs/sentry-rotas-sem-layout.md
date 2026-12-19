# Sentry em páginas sem layout — Inventário e diretrizes (Issue #1050)

## Objetivo
Garantir observabilidade Sentry em `apps/web` de forma idempotente e estritamente limitada a telemetria técnica — **sem PII, sem tokens/secrets e sem conteúdo clínico** em eventos, breadcrumbs, tags, contextos ou logs.

## Configuração atual (sem valores de DSN/segredos)
* **Arquivos de configuração:**
  * `apps/web/sentry.shared.config.js`: define `getBaseSentryConfig(runtime)` e `sanitizeSentryEvent`. O fallback literal de DSN foi removido; no servidor lê apenas `PUBLIC_SENTRY_DSN` ou `SENTRY_DSN` (ou `undefined` quando ausentes). Mantém `sendDefaultPii: false`, sanitizadores (`beforeBreadcrumb`, `beforeSendSpan`, `beforeSendTransaction`, `beforeSendLog`, `beforeSend`) e `tracesSampleRate` (`1.0` em desenvolvimento, `0.1` fora).
  * `apps/web/sentry.client.config.ts` e `apps/web/sentry.client.config.js`: dupla configuração client-side. Ambas possuem guarda de idempotência via `globalThis.__autamedica_sentry_client_init__` (mantendo `sendDefaultPii: false`, replays em `0` e sanitização).
  * `apps/web/sentry.server.config.js`: guarda `Sentry.init` com `globalThis.__autamedica_sentry_server_init__` e só inicializa quando há DSN configurado no ambiente.
  * `apps/web/src/lib/observability/sentry.ts` e `sentry.test.ts`: sanitização de eventos/URLs/headers/usuário e testes unitários de redação e ausência de DSN.

## Inventário de rotas e layouts (verificado vs. não verificado)
| Rota / arquivo | Layout / observação | Status de verificação |
| --- | --- | --- |
| `apps/web/src/pages/404.astro` | `Layout.astro` (`window.__ENV` + `<SentryInit client:load />`) | Verificado |
| `apps/web/src/pages/android.astro` | `Layout.astro` (`window.__ENV` + `<SentryInit client:load />`) | Verificado |
| `apps/web/src/pages/auth/login.astro` | `AuthLayout.astro` | Não verificado (conteúdo do layout não lido) |
| `apps/web/src/pages/call/join` | Diretório listado em `pages/call` | Não verificado |
| `apps/web/src/pages/verify` | Não listado/lido na amostra | Não verificado |
| Demais páginas/subdiretórios em `apps/web/src/pages/` | — | Não verificado |

## Regra para página nova sem layout
1. Montar `SentryInit` ou garantir a configuração client via variáveis de ambiente públicas (`PUBLIC_SENTRY_DSN` / `SENTRY_DSN` no servidor).
2. **Nunca duplicar inicialização:** respeitar as guardas `globalThis.__autamedica_sentry_client_init__` e `globalThis.__autamedica_sentry_server_init__`.
3. **Nunca registrar PII, tokens/secrets ou conteúdo clínico** em eventos, breadcrumbs, tags ou contextos.

## Pendências (.astro e escopo fora da allowlist)
* Layouts alternativos `.astro` pendentes de inspeção e eventual cobertura: `AuthLayout.astro`, `CallLayout.astro` e `PatientAppLayout.astro`.
* Rotas `.astro` sem layout confirmado ou não lidas no inventário completo.
* Consolidar a divergência arquitetural entre `sentry.client.config.ts` e `sentry.client.config.js` em etapa futura.
