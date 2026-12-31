# Farmalink — Mapeo OAuth Productivo y Registry de Secretos

- **Fecha:** 2026-12-28
- **Owner:** Ingeniería / Plataforma AutaMedica
- **Referencia:** Issue `#1394` (Farmalink punta a punta 1/6)
- **TTL / Revisión:** Revisar al rotar credenciales Farmalink o antes de activar `FARMALINK_ENABLED=true` en producción
- **Política de secretos:** **CERO valores reales en este archivo, en el repositorio, en logs o en PRs.**

---

## 1. Contrato OAuth productivo verificado (2026-12-28)

Validado contra Farmalink producción con respuesta **HTTP 200**:

- **Endpoint productivo:** `POST https://servicios.farmalink.com.ar/api/oauth/token/generate`
- **Endpoint TEST / homologación:** `POST https://test-servicios.farmalink.com.ar/api/oauth/token/generate`
- **Cuerpo HTTP:** vacío (`""`)
- **Redirects:** prohibidos (`redirect: 'manual'` con rechazo explícito de respuestas `3xx`)
- **Cliente canónico:** [`apps/web/src/lib/prescriptions/farmalink.client.ts`](../../apps/web/src/lib/prescriptions/farmalink.client.ts) (`buildFarmalinkTokenRequest` / `FarmalinkClient.generateAccessToken`)

### Headers obligatorios

```http
POST /api/oauth/token/generate HTTP/1.1
Host: servicios.farmalink.com.ar
Authorization: Basic <base64(FARMALINK_BASIC_USER:FARMALINK_BASIC_PASSWORD)>
grant_type: PASSWORD
username: <FARMALINK_OAUTH_USERNAME>
password: <FARMALINK_OAUTH_PASSWORD>
scope: Switch.RecetaElectRest
Accept: application/json
```

### Semántica correcta — NO INVERTIR

En la carga inicial los dos pares quedaron invertidos por la similitud entre los prefijos `BASIC_*` y `OAUTH_*`. La correspondencia inequívoca es:

| Par de variables | Rol real entregado por Farmalink Seguridad | Destino en la petición HTTP | Error frecuente a evitar |
| --- | --- | --- | --- |
| `FARMALINK_BASIC_USER` / `FARMALINK_BASIC_PASSWORD` | **OAuth Client** (`client_id` / `client_secret`) | Header `Authorization: Basic base64(user:pass)` | No cargar aquí el usuario OID |
| `FARMALINK_OAUTH_USERNAME` / `FARMALINK_OAUTH_PASSWORD` | **Usuario OID** (usuario operativo del switch) | Headers HTTP `username` y `password` | No cargar aquí el OAuth Client |
| `FARMALINK_GRANT_TYPE` | Tipo de grant OAuth (`PASSWORD`) | Header HTTP `grant_type` | No mover al body |
| `FARMALINK_SCOPE` | Scope del servicio (`Switch.RecetaElectRest`) | Header HTTP `scope` | No mover al body |

---

## 2. Catálogo canónico de variables `FARMALINK_*`

| Variable | Tipo | Valor no secreto por defecto / ejemplo | Obligatoria si `ENABLED=true` | Uso en `farmalink.client.ts` |
| --- | --- | --- | --- | --- |
| `FARMALINK_ENABLED` | Switch (no secreto) | `false` (**siempre `false` en repo y hasta orden expresa del founder**) | Sí (habilitación) | Si es `false`, `FarmalinkClient.fromEnv()` devuelve `null` |
| `FARMALINK_BASE_URL` | Config (no secreto) | Prod: `https://servicios.farmalink.com.ar` / TEST: `https://test-servicios.farmalink.com.ar` | Sí (obligatoria explícita en `NODE_ENV=production` o `CF_PAGES_BRANCH=main`, nunca cae a TEST) | Base URL para OAuth y Receta v3 |
| `FARMALINK_TOKEN_PATH` | Config (no secreto) | `/api/oauth/token/generate` | Sí | Path del endpoint OAuth |
| `FARMALINK_RECETA_BASE_PATH` | Config (no secreto) | `/api/recetaElect/v3` | Sí | Prefijo de `/altaReceta`, `/consultaReceta`, `/bajaReceta` |
| `FARMALINK_BASIC_USER` | **Secreto** | *(sin valor en repo)* | Sí | **OAuth Client** (`Authorization: Basic`) |
| `FARMALINK_BASIC_PASSWORD` | **Secreto** | *(sin valor en repo)* | Sí | **OAuth Client secret** (`Authorization: Basic`) |
| `FARMALINK_OAUTH_USERNAME` | **Secreto** | *(sin valor en repo)* | Sí | **Usuario OID** (header `username`) |
| `FARMALINK_OAUTH_PASSWORD` | **Secreto** | *(sin valor en repo)* | Sí | **Password OID** (header `password`) |
| `FARMALINK_SCOPE` | Config (no secreto) | `Switch.RecetaElectRest` | Sí | Header `scope` |
| `FARMALINK_GRANT_TYPE` | Config (no secreto) | `PASSWORD` | Sí | Header `grant_type` |
| `FARMALINK_ORG_ID` | Config (no secreto) | `182` (default en código; único ID válido) | No (default `182`) | `infoCabeceraRq.idOrganizacion` (rechaza `100` u otros valores) |
| `FARMALINK_ORG_TYPE` | Config (no secreto) | `NMD` | No (default `NMD`) | `infoCabeceraRq.tipoOrganizacion` |
| `FARMALINK_IP_ORIGIN` | Config (no secreto) | `127.0.0.1` (default propio; aceptación Farmalink en prod **no probada**) | No (default `127.0.0.1`, sobreescribible) | `infoCabeceraRq.ipOrigen` |
| `FARMALINK_BROWSER_INFO` | Config (no secreto) | `AutaMedica` | No (default `AutaMedica`) | `infoCabeceraRq.infoBrowser` |
| `FARMALINK_PARTICULAR_COD_ENTIDAD` | Config (no secreto) | `7110` (decisión Eduardo 2026-12-31, Ref `#1536`; entregado por Farmalink como Entidad de Prueba el 03/11/2026; aceptación en prod **no probada**) | Sí (para particulares sin `codEntidad` explícito) | `afiliado.credencial.codEntidad` |
| `FARMALINK_PARTICULAR_PLAN` | Config (no secreto) | `NO POSEE` (acepta `NO POSEE` o `No Posee`) | No (default `NO POSEE`) | `afiliado.credencial.plan` |

> **Nota sobre nombres obsoletos / sin PAN compartido:**
> - `FARMALINK_CLIENT_SECRET` no es leído por `apps/web/src/lib/prescriptions/farmalink.client.ts`.
> - `FARMALINK_PARTICULAR_PAN` **ya no es requisito ni se comparte entre pacientes en producción** (Ref `#1536`): en recetas particulares sin credencial explícita del paciente, el PAN se deriva por paciente en formato CUIL de 11 dígitos desde DNI y sexo (`afiliado.cuil` sigue viajando aparte con 11 dígitos).

Parámetros adicionales y decisión operativa de emisión particular se documentan en [`docs/integrations/farmalink-homologacion.md`](./farmalink-homologacion.md).

---

## 3. Registry por plataforma (sin valores en repositorio)

### 3.1 Cloudflare Pages (`autamedica-web` — runtime web AR)

Única superficie de runtime que invoca directamente la API de Farmalink (`apps/web/src/lib/prescriptions/farmalink.client.ts`).

| Clasificación en Cloudflare Pages | Nombres | Regla operativa |
| --- | --- | --- |
| Variables de entorno (plain text) | `FARMALINK_ENABLED`, `FARMALINK_BASE_URL`, `FARMALINK_TOKEN_PATH`, `FARMALINK_RECETA_BASE_PATH`, `FARMALINK_SCOPE`, `FARMALINK_GRANT_TYPE`, `FARMALINK_REQUIRE_EXTERNAL_AC`, `FARMALINK_ORG_ID`, `FARMALINK_ORG_TYPE`, `FARMALINK_IP_ORIGIN`, `FARMALINK_BROWSER_INFO`, `FARMALINK_PARTICULAR_COD_ENTIDAD`, `FARMALINK_PARTICULAR_PLAN` | Mantener `FARMALINK_ENABLED=false` hasta habilitación expresa del founder. En producción `FARMALINK_BASE_URL` debe ser explícitamente `https://servicios.farmalink.com.ar`. `FARMALINK_PARTICULAR_COD_ENTIDAD=7110` por decisión de Eduardo del 2026-12-31 (aceptación en prod no probada). No cargar `FARMALINK_PARTICULAR_PAN` compartida. |
| Secrets (encrypted) | `FARMALINK_BASIC_USER`, `FARMALINK_BASIC_PASSWORD`, `FARMALINK_OAUTH_USERNAME`, `FARMALINK_OAUTH_PASSWORD` | Verificar que `BASIC_*` contenga el **OAuth Client** y `OAUTH_*` contenga el **usuario OID**, sin saltos de línea ni espacios extra. Nunca exponer en endpoints de diagnóstico ni logs. |

### 3.2 GitHub Actions (`Autamedica/Autamedica`)

| Uso | Workflows | Secretos permitidos | Regla operativa |
| --- | --- | --- | --- |
| CI automático en PR / `main` | `.github/workflows/ci.yml`, `.github/workflows/farmalink-unit.yml` | **Ninguno** (100% offline con mocks y placeholders sintéticos) | Prohibido consumir red real o secretos de Farmalink en CI de PRs. |
| Smoke TEST manual (`workflow_dispatch`) | `.github/workflows/farmalink-oauth-test.yml` (y workflows TEST manuales históricos) | `FARMALINK_TEST_BASIC_PASSWORD`, `FARMALINK_TEST_OAUTH_PASSWORD` (solo homologación TEST) | Solo `workflow_dispatch` manual. Nunca reutilizar credenciales productivas en workflows TEST ni volcar headers/tokens en stdout o artefactos. |
| Deploy producción (`deploy-production.yml`) | `.github/workflows/deploy-production.yml` | No reescribe secretos `FARMALINK_*` en Pages | Los secretos y el switch `FARMALINK_ENABLED` son gobernados de forma independiente por el founder en Cloudflare Pages. |

### 3.3 Supabase (proyecto `qxjjrpksmwwrmubhvjew` — Edge Functions y Postgres)

| Superficie Supabase | Secretos `FARMALINK_*` requeridos | Justificación arquitectónica |
| --- | --- | --- |
| Edge Functions (`supabase/functions/*`) | **Ninguno (`0` secretos Farmalink)** | `supabase/functions/issue-prescription/index.ts` delega la emisión AR al backend web (`apps/web` en Cloudflare Pages) y nunca contacta directamente al switch de Farmalink. Mantener cero credenciales Farmalink en Supabase reduce la superficie de exposición (principio de mínimo privilegio). |
| Base de datos Postgres (`public.farmalink_issue_attempts`, `public.farmalink_operation_events`, RPCs `claim_farmalink_issue` / `record_farmalink_issue` / `reconcile_farmalink_issue`) | **Ninguno** | Solo persiste trazabilidad, idempotencia y recibos funcionales (`vendor_id`, `response_code`, hashes), nunca credenciales OAuth/OID ni bearer tokens. |

---

## 4. Checklist de verificación antes de cualquier activación futura

1. Confirmar en Cloudflare Pages que `FARMALINK_BASIC_USER` / `FARMALINK_BASIC_PASSWORD` corresponden al **OAuth Client** y `FARMALINK_OAUTH_USERNAME` / `FARMALINK_OAUTH_PASSWORD` al **usuario OID**.
2. Confirmar que `FARMALINK_BASE_URL=https://servicios.farmalink.com.ar`, `FARMALINK_TOKEN_PATH=/api/oauth/token/generate`, `FARMALINK_RECETA_BASE_PATH=/api/recetaElect/v3`, `FARMALINK_GRANT_TYPE=PASSWORD` y `FARMALINK_SCOPE=Switch.RecetaElectRest`.
3. Confirmar que no existen secretos `FARMALINK_*` cargados en Supabase Edge Functions ni valores reales en el repositorio.
4. Mantener `FARMALINK_ENABLED=false` hasta completar la serie completa de pruebas (`#1394`–`#1399`) y recibir aprobación explícita del founder.
