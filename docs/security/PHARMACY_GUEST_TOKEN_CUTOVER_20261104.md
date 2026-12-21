# AutaMedica — shared guest video token signing secret cutover

## Runtime requirements for #690

Eduardo owns production provisioning and rollout. In Cloudflare Pages, select
`autamedica-web` → Settings → Variables and Secrets → Production. Configure
`GUEST_TOKEN_SECRET` as an encrypted **Secret** (`secret_text`). Use a cryptographically
random 32-byte value encoded as 64 hex characters. The accepted format is 32–64
bytes in hex, with no spaces or prefix. Format validation cannot establish randomness.
Keep the key out of Git, chat, logs, plaintext variables and build artifacts.
Use an independent key for Preview and its isolated services. Never share a key
between Production and Preview.

Pages reads only the current request's runtime binding. The guest signer rejects
missing or malformed keys, including the retired default. It ignores cached,
process and build-time values. Guest intake and checkout return HTTP 503 before
inserting a dispatch or starting a payment. Guest bootstrap returns HTTP 503
(`guest_token_not_configured`) for a configuration error and HTTP 401 for an
invalid token with a configured key. Invalid credentials grant no guest access.

## Historical production runtime audit — 2026-11-13

The following snapshot predates #690's HTTP 503 response. Verify current bindings
and runtime behavior during the approved rollout.

Cloudflare Pages configuration and a non-writing live runtime probe established:

| Pages project | Portal / domain | Encrypted binding | Live invalid-token probe |
|---|---|---:|---:|
| `autamedica-web` | `www.autamedica.com` | Present | HTTP 401 |
| `autamedica-doctors` | `doctor.autamedica.com` | Present | HTTP 401 |
| `autamedica-patients` | `paciente.autamedica.com` | Missing | HTTP 500 |
| `autamedica-companies` | `empresa.autamedica.com` | Missing | HTTP 500 |
| `autamedica-admin` | Pages project URL | Missing | HTTP 500 |

The probe sent an invalid synthetic bearer token to the guest bootstrap route.
At the time, HTTP 500 indicated missing configuration. The probe did not create a
dispatch, access patient data, or write to Supabase.

The original rotation workflow updated only Web and Doctors,
while production deployment preflight already requires the encrypted binding in all
five Pages projects. The updated workflow now writes the same freshly generated key
to all five projects and to the Supabase Edge Function environment, then verifies
binding metadata without reading back secret values.

## Required coordinated cutover

**Do not rotate while guest calls or dispatches are active.** Guest tokens expire
after two hours. Once every verifier uses the new key, previously issued tokens
lose access immediately. Never accept the retired key during a grace period.

At the 2026-11-13 audit, a read-only production aggregate found:
- 3 calls in `ringing`
- 2 pharmacy dispatches in `in_call`
- 1 pharmacy dispatch in `matched`

Repeat the aggregate immediately before cutover. Wait until the care team confirms
these interactions have ended or expired. Do not cancel or modify clinical records
to make the count reach zero.

Once no active interactions remain, Eduardo can coordinate a single production key
across all five portals and the Supabase Edge Function `cloudflare-calls`.
The existing rotation workflow also enables `SFU_SESSION_BINDINGS_ENABLED=true`.
Use it only with explicit approval for both changes.

1. For an approved automated rotation, run **Rotate shared guest-call HMAC secret** with
   the exact confirmation input `ROTATE`. The workflow generates a cryptographically
   random 32-byte key in memory. Never paste a key into chat, PRs, terminal output
   or logs.
2. The workflow configures the same value as encrypted `GUEST_TOKEN_SECRET` in
   `autamedica-web`, `autamedica-doctors`, `autamedica-patients`,
   `autamedica-companies`, `autamedica-admin`, and the Supabase project. It verifies
   secret names and Cloudflare `secret_text` binding types.
3. Verify encrypted binding metadata before merging. A push to main triggers the web
   deployment. Ensure one fresh deployment of each portal with the new binding and
   coordinate the separate approved deployment of `cloudflare-calls`.
4. Repeat the read-only invalid-bearer probe on all five portals. Expect HTTP 401.
   A 503 configuration error requires correcting the binding. A 401 alone cannot
   establish that different services share the same key.

## Before any Jordan charge

Keep live charges disabled until Eduardo approves the audited rollout. The issue
references `ENABLE_JORDAN_PAYMENTS=false`. Current dispatch and checkout routes
use persisted controls in `platform_operational_switches`, including
`jordan_qr_payments_enabled`, `pharmacy_express_payments_enabled` and
`global_pix_mp_payments_enabled`. Verify those controls with an authorized admin.
The historical environment flag alone cannot block charges.

1. With synthetic identities in an isolated environment, run AR and BR separately.
   Create a guest session via `POST /api/pharmacy/dispatch/request` without login.
   Verify the returned token on `GET /api/pharmacy/dispatch/[id]`, cancellation
   of an eligible request and `GET /api/calls/[roomId]/bootstrap` for a matched
   request with the required payment evidence. Confirm the Edge media path accepts
   the same session. Use separate fixtures for cancellation and the call.
2. Reject missing country, replay across requests, rooms or countries, tampered,
   expired and pre-rotation tokens. Confirm missing bindings prevent issuance
   and checkout. Keep all synthetic writes away from production.
3. Exercise Mercado Pago TEST payment, return, notification and refund for each
   market. Record the tested SHA, environment, redacted results and approval
   before enabling real payments through the authorized controls.

Never restore a hardcoded or predictable signing fallback. If a deployment fails,
keep the fail-closed behavior, correct the encrypted binding, and redeploy with the
same shared secret. Do not create independent keys per subdomain.

## Scope and clinical boundaries

This cutover secures guest JWT issuance and verification only. It does not activate
Farmalink AR, Memed BR, FirmAR, or a legally signed medical PDF. Provider
homologation and separate AR/BR clinical E2E validation remain required.
