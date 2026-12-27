# ADR-0004: Frontera de entornos Cloudflare para Mercado Pago (AR/MLA en Empresas vs BR/MLB en Web/Pacientes)

## Estado

Aceptado (2026-12-02) · Actualizado (2026-12-27, Issue #1334: recepción de webhook MLA en Pacientes verificando vía broker HMAC de Empresas)

## Contexto

AutaMedica opera cobros en dos mercados soberanos de Mercado Pago con cuentas, monedas y requisitos fiscales independientes:

- **Argentina (`ARS` / cuenta `MLA`)**
- **Brasil (`BRL` / cuenta `MLB`)**

En producción, el build de `apps/web/dist` se despliega en cinco proyectos independientes de Cloudflare Pages (`.github/workflows/deploy-production.yml`), cada uno con su propio conjunto aislado de secretos:

| Proyecto Cloudflare Pages | Dominio productivo | Cuenta Mercado Pago propietaria | Secreto `MERCADOPAGO_ACCESS_TOKEN` |
| --- | --- | --- | --- |
| `autamedica-companies` | `empresa.autamedica.com` | **MLA (Argentina)** | Token productivo MLA |
| `autamedica-web` | `www.autamedica.com` / `autamedica.com` | **MLB (Brasil)** | Token productivo MLB |
| `autamedica-patients` | `paciente.autamedica.com` | **MLB (Brasil)** | Token productivo MLB |

Ninguno de estos entornos de producción utiliza variables con sufijo regional (`MERCADOPAGO_ACCESS_TOKEN_AR` ni `MERCADOPAGO_ACCESS_TOKEN_BR`). El hecho de que `autamedica-web` y `autamedica-companies` compartan el mismo nombre de variable (`MERCADOPAGO_ACCESS_TOKEN`) **no significa que compartan la misma credencial**: la frontera de propiedad está definida por el **proyecto Cloudflare Pages**, no por el sufijo de la variable.

### Regresión diagnosticada en el PR #893

El 24/11/2026 se integró el PR #893 (`7957962148fa1de0de3114b681ae71f41cd48d81`) para corregir soberanía de moneda `BRL`/`ARS` en billeteras web. Aunque la resolución de moneda (`resolveBillingCurrency`) fue correcta, `apps/web/src/lib/payments/billing-currency.ts` copió `getMercadoPagoMarketToken()` desde las Edge Functions de Supabase asumiendo un esquema de secretos distinto:

1. Exigía `MERCADOPAGO_ACCESS_TOKEN_BR` para `BRL` sin fallback a `MERCADOPAGO_ACCESS_TOKEN` → **las recargas de billetera en Brasil fallaban con HTTP `503` (`mercadopago_br_token_missing`)**.
2. Para `ARS`, buscaba `MERCADOPAGO_ACCESS_TOKEN_AR` y caía a `MERCADOPAGO_ACCESS_TOKEN` del entorno Web/Pacientes → **intentaba crear preferencias `ARS` directamente contra el token MLB de Web/Pacientes**, rompiendo el aislamiento arquitectónico sin pasar por el broker MLA de `empresa.autamedica.com`.

Antecedentes descartados:
- **PR #797**: cerrado sin merge; el broker argentino de Empresas permaneció intacto para farmacia QR.
- **PR #800** (17/11/2026): únicamente eximió `POST /api/ops/mercadopago/argentina-broker` del filtro de `User-Agent` en `middleware.ts`, manteniendo intacta la separación MLA/MLB.

## Decisión

Se formaliza e impone mediante código y tests en CI el siguiente contrato de frontera entre aplicaciones:

| País / Moneda | Cuenta Mercado Pago | Entorno propietario | Creación y consulta de pagos | Webhook y reconciliación |
| --- | --- | --- | --- | --- |
| **Argentina (`ARS`)** | **MLA** | `autamedica-companies` (`empresa.autamedica.com`) | Web/Pacientes firma HMAC (`GUEST_TOKEN_SECRET`) y llama a `POST https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker` (`create_preference`, `create_bricks_payment`, `create_appointment_preference`, `create_appointment_bricks_payment`, `create_wallet_topup_preference`, `create_wallet_topup_bricks_payment`, `get_*`, `search_*`, `verify_webhook_payment`) | Mercado Pago MLA → `POST https://paciente.autamedica.com/api/ops/mercadopago/argentina-webhook` (payload no confiable: solo `type=payment` + `id` numérico; persiste auditoría minimizada en `payment_webhook_events` antes de procesar y nunca lee secretos MP locales) → `POST https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker` (`action: 'verify_webhook_payment'`, HMAC `GUEST_TOKEN_SECRET`; valida `/users/me` AR/MLA, consulta `/v1/payments/{id}` con token MLA, valida `ARS`, cuenta y dominio `apt:` / `wallet_topup:` / `pharm:` y devuelve evidencia segura sin PII ni token) → reconciliación local en Pacientes (`argentina-verified-payment-reconciliation.ts`) con reglas de monto/moneda/referencia/idempotencia |
| **Brasil (`BRL`)** | **MLB** | `autamedica-web` / `autamedica-patients` | Web/Pacientes llama directo a `api.mercadopago.com` con `MERCADOPAGO_ACCESS_TOKEN` local (o `MERCADOPAGO_ACCESS_TOKEN_BR` si algún día se agrega explícitamente) | Mercado Pago MLB → `POST ${appUrl}/api/payments/mercadopago/webhook` (valida firma webhook MLB + consulta `/v1/payments/{id}` con token MLB) → valida `BRL`, monto y billetera `BRL` → `grant_patient_wallet_credit` idempotente |

### Reglas invariantes obligatorias

1. **Prohibición de credenciales argentinas en el entorno Web/Pacientes**:
   - El servicio de pagos de pacientes (`appointment-payments.service.ts`), `billing-currency.ts` y el receptor de notificaciones `apps/web/src/pages/api/ops/mercadopago/argentina-webhook.ts` **nunca** deben leer `MERCADOPAGO_ACCESS_TOKEN_AR`, `MERCADOPAGO_ACCESS_TOKEN` ni `MERCADOPAGO_WEBHOOK_SECRET` para procesar cobros `ARS`.
   - `getMercadoPagoMarketToken('ARS', getSecret)` en `apps/web` devuelve `null` inmediatamente sin invocar `getSecret`.
   - `autamedica-companies` conserva únicamente `MERCADOPAGO_ACCESS_TOKEN` (MLA) y `GUEST_TOKEN_SECRET`; no requiere `MERCADOPAGO_WEBHOOK_SECRET` ni credenciales de Supabase para la recepción o auditoría de webhooks MLA.
2. **Validación de identidad de cuenta MLA en el broker**:
   - `apps/web/src/pages/api/ops/mercadopago/argentina-broker.ts` valida en cada operación (incluida `verify_webhook_payment`) `GET /users/me` exigiendo `country_id === 'AR'` y `site_id === 'MLA'`. Si alguien configurara por error un token MLB en `autamedica-companies`, el broker falla cerrado (`503 argentina_mercadopago_token_wrong_account`).
   - Las 6 creaciones de preferencia/pago en `argentina-broker.ts` envían `notification_url = 'https://paciente.autamedica.com/api/ops/mercadopago/argentina-webhook'`.
3. **Aislamiento de webhooks y protección anti-bot**:
   - `apps/web/src/middleware.ts` exime del filtro de `User-Agent` únicamente los dos endpoints server-to-server autenticados por firma HMAC con timestamp:
     - `POST /api/ops/mercadopago/argentina-broker`
     - `POST /api/ops/mercadopago/verified-argentina-payment`
   - Ambos mantienen activos la verificación HMAC, el control anti-abuso por IP y el rate limiting de `/api/`.
   - El receptor `POST https://paciente.autamedica.com/api/ops/mercadopago/argentina-webhook` trata todo payload entrante como no confiable, registra el evento minimizado en `payment_webhook_events` antes de procesar y reconcilia únicamente con evidencia autoritativa devuelta por el broker MLA (`verify_webhook_payment`).
4. **Soberanía de billetera en acreditación**:
   - `apps/web/src/lib/payments/wallet-topup-reconciliation.ts` exige coincidencia exacta entre la moneda del webhook receptor (`ARS` en `argentina-verified-payment-reconciliation.ts` / `verified-argentina-payment.ts`, `BRL` en `appointment-payments.service.ts`), la moneda del pago devuelto por Mercado Pago y la moneda soberana resuelta del paciente (`patient_wallets.currency` / `cpf` / `dni` / `care_country`) antes de invocar `grant_patient_wallet_credit`.
5. **Preservación de secretos productivos y circuitos independientes**:
   - No se requieren renombrados ni rotación de credenciales existentes en Cloudflare Pages.
   - El circuito móvil Android (`supabase/functions/patients-wallet-topup` y `mobile-payments-webhook`) corre en Supabase Edge Functions con su propio aislamiento de secretos y no comparte runtime con Cloudflare Pages.

### Diagrama de arquitectura

```mermaid
flowchart LR
  subgraph PatientWeb["Cloudflare Pages: autamedica-web / autamedica-patients (MLB + Supabase)"]
    TopupAPI["POST /api/patients/wallet/topup"]
    PaySvc["appointmentPaymentsService"]
    BrWebhook["POST /api/payments/mercadopago/webhook"]
    ArWebhook["POST /api/ops/mercadopago/argentina-webhook"]
    VerifiedAR["POST /api/ops/mercadopago/verified-argentina-payment"]
  end

  subgraph CompanyAR["Cloudflare Pages: autamedica-companies (MLA)"]
    ArBroker["POST /api/ops/mercadopago/argentina-broker"]
  end

  subgraph MP["Mercado Pago"]
    MLB["API Mercado Pago MLB (BRL)"]
    MLA["API Mercado Pago MLA (ARS)"]
  end

  subgraph DB["Supabase Postgres"]
    AuditLog["payment_webhook_events"]
    ReconcileDB["appointment_payments / pharmacy_dispatch_payments / grant_patient_wallet_credit"]
  end

  TopupAPI -->|"resolveBillingCurrency"| PaySvc
  PaySvc -->|"BRL: MERCADOPAGO_ACCESS_TOKEN local"| MLB
  MLB -->|"Webhook MLB"| BrWebhook
  BrWebhook -->|"Valida BRL + billetera BRL"| ReconcileDB

  PaySvc -->|"ARS: POST firmado HMAC (sin leer token local)"| ArBroker
  ArBroker -->|"Valida /users/me AR/MLA + token MLA"| MLA
  MLA -->|"Webhook MLA (notificación no confiable)"| ArWebhook
  ArWebhook -->|"1. Persiste recibo minimizado"| AuditLog
  ArWebhook -->|"2. verify_webhook_payment (HMAC)"| ArBroker
  ArBroker -->|"3. Evidencia segura AR/MLA sin PII"| ArWebhook
  ArWebhook -->|"4. Reconcilia ARS idempotente"| ReconcileDB
  VerifiedAR -->|"Reconciliación HMAC directa"| ReconcileDB
```

## Controles en CI

Los siguientes tests automatizados bloquean cualquier regresión futura de esta frontera:

- `apps/web/src/lib/payments/billing-currency.test.ts`: garantiza que `ARS` nunca lee secretos en el entorno Web y que `BRL` opera con `MERCADOPAGO_ACCESS_TOKEN` (sin exigir `_BR`).
- `apps/web/src/pages/api/patients/wallet/topup.test.ts`: verifica el endpoint `POST /api/patients/wallet/topup` para pacientes AR (enrutado al broker de Empresas), pacientes BR (MLB directo), degradación `503` ante broker no disponible y `409` por conflicto monetario.
- `apps/web/src/lib/payments/services/appointment-payments.wallet-topup.test.ts`: verifica el enrutamiento real de creación, consulta y webhook para `ARS` (broker HMAC `empresa.autamedica.com`) y `BRL` (MLB directo), e incluye un contrato estático que prohíbe referencias a `MERCADOPAGO_ACCESS_TOKEN_AR` en el servicio de pacientes y endpoint de topup.
- `apps/web/src/pages/api/ops/mercadopago/argentina-wallet-topup-broker.test.ts`: prueba punta a punta el broker MLA (`create_wallet_topup_preference`, `get_wallet_topup_payment`, `search_wallet_topup_payment`, `verify_webhook_payment`), rechazo de token MLB en `/users/me`, recepción en `argentina-webhook.ts` (Pacientes) verificando vía broker y acreditación en `verified-argentina-payment.ts`.
- `apps/web/src/pages/api/ops/mercadopago/argentina-webhook-broker-verification.test.ts`: cubre el contrato completo de la issue #1334 (payload/firma falsa sin evidencia MLA, reconciliación `appointment`/`wallet_topup`/`pharmacy_dispatch`, rechazo de token MLB, mismatches de monto/moneda/referencia, duplicados idempotentes, reintento `503` ante broker caído o auditoría no disponible, ausencia de PII/tokens y contrato estático de las 6 `notification_url` y ADR-0004).
- `apps/web/src/middleware.test.ts`: verifica que ambos endpoints server-to-server firmados por HMAC queden exentos del filtro de `User-Agent`.

## Consecuencias

### Positivas

- Restaura inmediatamente las recargas de billetera en Brasil (`BRL`) usando la credencial MLB ya desplegada en producción.
- Restablece y cierra de punta a punta (creación, consulta, webhook y acreditación) el aislamiento de Argentina (`ARS` / MLA) bajo `autamedica-companies` (`empresa.autamedica.com`), alineado con el circuito de farmacia QR.
- Impide mediante tests unitarios y de contrato que futuras modificaciones lean credenciales argentinas desde el entorno Web/Pacientes o acrediten monedas cruzadas en `patient_wallets`.
- No requiere modificar ni rotar secretos en producción.

### Negativas

- Las recargas `ARS` agregan un salto HTTP interno firmado con HMAC entre `autamedica-patients`/`autamedica-web` y `autamedica-companies`, por lo que `GUEST_TOKEN_SECRET` debe permanecer sincronizado entre todos los proyectos de Cloudflare Pages (ya verificado automáticamente en el job `validate` de `.github/workflows/deploy-production.yml`).
- Los entornos que deseen soportar pagos `BRL` en ambos dominios de acceso (`autamedica-web` y `autamedica-patients`) deben mantener `MERCADOPAGO_ACCESS_TOKEN` (MLB) y `MERCADOPAGO_WEBHOOK_SECRET` configurados en ambos proyectos.

## Compliance

### HIPAA

- El broker de `empresa.autamedica.com` únicamente recibe y reenvía identificadores opacos (`patientId` UUID, `amountMinor`, `payerEmail` requerido por Mercado Pago y `payment.id`) y nunca expone PHI clínica, diagnósticos ni documentos médicos.
- Todas las llamadas entre portales se autentican con firma HMAC-SHA256 con ventana temporal de 5 minutos (`mercadopago-broker-signature.ts`) y cabecera `Cache-Control: no-store`.
- Nunca se registran tokens de Mercado Pago ni secretos HMAC en logs o eventos de Sentry.

### Médico

- La acreditación de saldo es estrictamente idempotente (`wallet_topup:<payment_id>`) y valida la soberanía monetaria de la billetera del paciente antes de habilitar saldo para consultas médicas, evitando descalces entre aranceles en `ARS` y `BRL`.
