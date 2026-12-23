# Sentry em páginas sem layout — Inventário e diretrizes (Issue #1050)

- **Data:** 2026-12-23
- **Owner:** Web Platform (`apps/web`)
- **TTL:** Revisar a cada adição de novo layout ou rota standalone

## Objetivo
Garantir observabilidade Sentry em 100% das entradas de `apps/web` (layout principal, layouts alternativos e páginas standalone) de forma idempotente, com reporte único por erro, fallback amigável ao usuário e telemetria estritamente técnica — **sem PII, sem tokens/secrets, sem query strings sensíveis e sem conteúdo clínico**.

## Arquitetura e pontos de inicialização
* **Entrada client única (`apps/web/sentry.client.config.ts`):** delega para `initClientSentry()` com guarda `try/catch` fail-open. Não existe `sentry.client.config.js` duplicado.
* **Bootstrap compartilhado (`apps/web/src/layouts/SentryBootstrap.astro`):** injetado em todos os layouts (`Layout.astro`, `AuthLayout.astro`, `CallLayout.astro`) e em todas as páginas standalone. Expõe apenas metadados públicos/técnicos (`window.__ENV`, `window.__SENTRY_CONTEXT`: `route` normalizada, `role` genérico, `environment`, `release`, `layout`), inicializa `initClientSentry()` e instala `installClientErrorListeners()` de forma idempotente (incluindo `astro:after-swap`).
* **Entrada server (`apps/web/sentry.server.config.js` + `apps/web/src/middleware.ts`):** inicialização idempotente via `globalThis.__autamedica_sentry_server_init__`, com rota padronizada por request no middleware.
* **Deduplicação e reporte único:** `markErrorReported` (captura manual, `ErrorBoundary`, bridge do logger e listeners globais) combinado com deduplicação em `beforeSend(event, hint)` via `hint.originalException` (`Symbol.for('autamedica.sentry.dispatchedErrors')`), garantindo exatamente 1 evento por instância de erro mesmo com `GlobalHandlers` ativo.
* **Error Boundary e fallback amigável:**
  * Islands React em páginas standalone e layouts alternativos usam `withErrorBoundary` / `ErrorBoundary` (`apps/web/src/components/ErrorBoundary.tsx`).
  * Páginas standalone puramente Astro ou com `<script>` vanilla exibem o fallback acessível (`#autamedica-standalone-error-fallback`, `role="alert"`, ES/PT) renderizado por `renderStandaloneErrorFallback()` apenas em falhas não tratadas em `layout="standalone"`.
* **Resiliência (Sentry indisponível/bloqueado):** toda inicialização, captura, contexto e renderização de fallback é protegida por `try/catch`; desativável via `PUBLIC_SENTRY_ENABLED=false` / `SENTRY_ENABLED=false`.

## Source maps, release e amostragem
* **Source maps e release:** `@sentry/astro` em `apps/web/astro.config.mjs` usa `SENTRY_ORG`, `SENTRY_PROJECT` e `SENTRY_AUTH_TOKEN` durante o build de deploy (`deploy-production.yml` / `deploy-content.yml`). Em runtime, `resolveSentryRelease()` associa `PUBLIC_SENTRY_RELEASE`, `SENTRY_RELEASE`, `CF_PAGES_COMMIT_SHA` ou `GITHUB_SHA`.
* **Ambiente:** `client-<env>` / `server-<env>` resolvido por `PUBLIC_SENTRY_ENVIRONMENT` / `SENTRY_ENVIRONMENT` / `CF_PAGES_BRANCH` (`main` → `production`, demais branches → `preview`) / `NODE_ENV`.
* **Amostragem:**
  * `tracesSampleRate`: `1.0` em `development`, `0.1` em `preview`/`production`.
  * `replaysSessionSampleRate`: `0` (desativado por privacidade clínica).
  * `replaysOnErrorSampleRate`: `0` (desativado por privacidade clínica).
  * `sendDefaultPii`: `false`.

## Política de privacidade e scrubbing (`beforeSend`)
* **Contexto permitido:** `route` padronizada (UUIDs, DNI/CPF, `DOC-*`, `AR/BR-CERT-*`, `roomId`, `patientId`, `pharmacyId`, `cuir` substituídos por placeholders), `environment`, `release`, `layout` e `role` genérico (`patient`, `doctor`, `pharmacist`, `company`, `admin`, `auditor`, `guest`, `anonymous`).
* **Proibido e removido em `beforeSend` / `beforeBreadcrumb` / `beforeSendSpan` / `beforeSendTransaction` / `beforeSendLog`:** objeto `event.user`, `request.data`, `request.cookies`, headers sensíveis (`Authorization`, `Cookie`, `Set-Cookie`, `X-Api-Key`, `X-Auth-Token`, `X-Issuance-Proof`, `X-Issuer-Grant`), campos PII/clínicos/credenciais (snake_case e camelCase), URLs Memed, query/fragment completos de `/auth/reset-password`, tokens/códigos em query strings, e-mails e documentos numéricos.
* **BD da aplicação:** nenhuma tabela ou payload de erro é gravado no banco de dados da aplicação.

## Contagens qx (antes / depois — sem PII nem DSN)
| Métrica | Antes (#1050 abertura) | Depois (verificado no código) |
| --- | --- | --- |
| Total de páginas `.astro` em `apps/web/src/pages/` | Não inventariado | 255 |
| Páginas com layout principal (`Layout`, `PatientAppLayout`, wrappers SEO) | Parcialmente verificado | 229 (100% cobertas) |
| Páginas com layouts alternativos (`AuthLayout`, `CallLayout`) | 0 / 11 verificadas | 11 / 11 cobertas (`SentryBootstrap` + `SentryInit` + `ErrorBoundary`) |
| Páginas standalone (sem layout compartilhado) | 0 / 11 cobertas | 11 / 11 cobertas (`SentryBootstrap` + `ErrorBoundary`/fallback) |
| Páginas apenas redirect server-side (`Astro.redirect`) | Não classificadas | 4 (cobertas pelo middleware `initServerSentry`) |
| Layouts compartilhados em `apps/web/src/layouts/` | 1 / 4 verificados | 4 / 4 cobertos (`Layout`, `AuthLayout`, `CallLayout`, `PatientAppLayout`) |
| Eventos duplicados por erro (`GlobalHandlers` + listener/boundary/logger) | Até 2 eventos por erro | 1 evento (duplicatas descartadas em `beforeSend` retornando `null`) |

## Inventário completo de páginas fora do layout principal
### Layouts alternativos (11 páginas)
| Página | Layout | Island / proteção |
| --- | --- | --- |
| `auth/forgot-password.astro` | `AuthLayout.astro` | `ForgotPasswordForm` (`withErrorBoundary`) |
| `auth/login.astro` | `AuthLayout.astro` | `LoginForm` (`withErrorBoundary`) |
| `auth/register.astro` | `AuthLayout.astro` | `RegisterForm` (`withErrorBoundary`) |
| `auth/reset-password.astro` | `AuthLayout.astro` | `ResetPasswordForm` (`withErrorBoundary`) |
| `auth/select-role.astro` | `AuthLayout.astro` | `RoleSelectionForm` (`withErrorBoundary`) |
| `call/join/[roomId].astro` | `CallLayout.astro` | `GuestCallPage` (`withErrorBoundary`) |
| `doctors/call/[roomId].astro` | `CallLayout.astro` | `DoctorCallIsland` (`withErrorBoundary`) |
| `farmacia/[pharmacyId]/express.astro` | `CallLayout.astro` | `PharmacyExpressConsultation` (`withErrorBoundary`) |
| `farmacia/pago/retorno.astro` | `CallLayout.astro` | HTML + script `try/catch` |
| `farmacia/solicitar.astro` | `CallLayout.astro` | `PharmacyExpressConsultation` (`withErrorBoundary`) |
| `patients/call/[roomId].astro` | `CallLayout.astro` | `PatientCallIsland` (`withErrorBoundary`) |

### Páginas standalone (11 páginas)
| Página | Bootstrap | Papel genérico | Boundary / fallback |
| --- | --- | --- | --- |
| `auth/2fa.astro` | `<SentryBootstrap layout="standalone" />` | sessão / `anonymous` | `SecondFactor` (`withErrorBoundary`) + fallback standalone |
| `contato.astro` | `<SentryBootstrap layout="standalone" role="anonymous" />` | `anonymous` | fallback standalone |
| `design-system.astro` | `<SentryBootstrap layout="standalone" role="anonymous" />` | `anonymous` | fallback standalone |
| `doctors/documentos/archivar.astro` | `<SentryBootstrap layout="standalone" role="doctor" />` | `doctor` | fallback standalone |
| `farmacia/on-demand/entry.astro` | `<SentryBootstrap layout="standalone" role="guest" />` | `guest` | fallback standalone |
| `farmacia/on-demand/index.astro` | `<SentryBootstrap layout="standalone" role="guest" />` | `guest` | fallback standalone |
| `farmalink-auditor.astro` | `<SentryBootstrap layout="standalone" />` | `auditor` | `FarmalinkAuditPreview` (`withErrorBoundary`) + fallback standalone |
| `patients/test-camera.astro` | `<SentryBootstrap layout="standalone" role="patient" />` | `patient` | `CameraTestPage` (`withErrorBoundary`) + fallback standalone |
| `showcase.astro` | `<SentryBootstrap layout="standalone" role="anonymous" />` | `anonymous` | `ShowcaseIsland` (`withErrorBoundary`) + fallback standalone |
| `verify/documentos/[reference].astro` | `<SentryBootstrap layout="standalone" role="anonymous" />` | `anonymous` | fallback standalone |
| `verify/documentos/index.astro` | `<SentryBootstrap layout="standalone" role="anonymous" />` | `anonymous` | fallback standalone |

## Guarda automatizada contra regressão
* `apps/web/src/lib/observability/sentry-layout-coverage.test.ts`: falha em CI se qualquer novo layout em `src/layouts/` ou nova página standalone em `src/pages/` for criado sem `<SentryBootstrap />`, se um island React não usar `ErrorBoundary`/`withErrorBoundary`, ou se houver DSN hardcoded.
* `apps/web/src/lib/observability/sentry.test.ts` e `apps/web/src/lib/__tests__/sentry-url-redaction.test.ts`: validam scrubbing de PII/segredos/query strings, deduplicação de evento único em `beforeSend`, contexto `route`/`release`/`environment`/`role`/`layout`, fallback standalone e comportamento fail-open quando Sentry está indisponível.
