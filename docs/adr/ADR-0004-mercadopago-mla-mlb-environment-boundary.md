# ADR-0004: Frontera de entornos Cloudflare para Mercado Pago (AR/MLA en Empresas vs BR/MLB en Web/Pacientes)

## Estado

Aceptado (2026-12-02)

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
| **Argentina (`ARS`)** | **MLA** | `autamedica-companies` (`empresa.autamedica.com`) | Web/Pacientes firma HMAC (`GUEST_TOKEN_SECRET`) y llama a `POST https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker` (`create_wallet_topup_preference`, `get_wallet_topup_payment`, `search_wallet_topup_payment`) | Mercado Pago MLA → `POST https://empresa.autamedica.com/api/ops/mercadopago/argentina-webhook` (valida firma webhook MLA + consulta `/v1/payments/{id}` con token MLA) → `POST https://paciente.autamedica.com/api/ops/mercadopago/verified-argentina-payment` (HMAC `GUEST_TOKEN_SECRET`) → valida `ARS`, monto exacto y billetera `ARS` → `grant_patient_wallet_credit` idempotente |
| **Brasil (`BRL`)** | **MLB** | `autamedica-web` / `autamedica-patients` | Web/Pacientes llama directo a `api.mercadopago.com` con `MERCADOPAGO_ACCESS_TOKEN` local (o `MERCADOPAGO_ACCESS_TOKEN_BR` si algún día se agrega explícitamente) | Mercado Pago MLB → `POST ${appUrl}/api/payments/mercadopago/webhook` (valida firma webhook MLB + consulta `/v1/payments/{id}` con token MLB) → valida `BRL`, monto y billetera `BRL` → `grant_patient_wallet_credit` idempotente |

### Reglas invariantes obligatorias

1. **Prohibición de credenciales argentinas en el entorno Web/Pacientes**:
   - El servicio de pagos de pacientes (`appointment-payments.service.ts`) y `billing-currency.ts` **nunca** deben leer `MERCADOPAGO_ACCESS_TOKEN_AR` ni caer al `MERCADOPAGO_ACCESS_TOKEN` de Web/Pacientes cuando la moneda resuelta es `ARS`.
   - `getMercadoPagoMarketToken('ARS', getSecret)` en `apps/web` devuelve `null` inmediatamente sin invocar `getSecret`.
2. **Validación de identidad de cuenta MLA en el broker**:
   - `apps/web/src/pages/api/ops/mercadopago/argentina-broker.ts` valida en cada operación `GET /users/me` exigiendo `country_id === 'AR'` y `site_id === 'MLA'`. Si alguien configurara por error un token MLB en `autamedica-companies`, el broker falla cerrado (`503 argentina_mercadopago_token_wrong_account`).
3. **Aislamiento de webhooks y protección anti-bot**:
   - `apps/web/src/middleware.ts` exime del filtro de `User-Agent` únicamente los dos endpoints server-to-server autenticados por firma HMAC con timestamp:
     - `POST /api/ops/mercadopago/argentina-broker`
     - `POST /api/ops/mercadopago/verified-argentina-payment`
   - Ambos mantienen activos la verificación HMAC, el control anti-abuso por IP y el rate limiting de `/api/`.
4. **Soberanía de billetera en acreditación**:
   - `apps/web/src/lib/payments/wallet-topup-reconciliation.ts` exige coincidencia exacta entre la moneda del webhook receptor (`ARS` en `verified-argentina-payment.ts`, `BRL` en `appointment-payments.service.ts`), la moneda del pago devuelto por Mercado Pago y la moneda soberana resuelta del paciente (`patient_wallets.currency` / `cpf` / `dni` / `care_country`) antes de invocar `grant_patient_wallet_credit`.
5. **Preservación de secretos productivos y circuitos independientes**:
   - No se requieren renombrados ni rotación de credenciales existentes en Cloudflare Pages.
   - El circuito móvil Android (`supabase/functions/patients-wallet-topup` y `mobile-payments-webhook`) corre en Supabase Edge Functions con su propio aislamiento de secretos y no comparte runtime con Cloudflare Pages.

### Diagrama de arquitectura

```mermaid
flowchart LR
  subgraph PatientWeb["Cloudflare Pages: autamedica-web / autamedica-patients (MLB)"]
    TopupAPI["POST /api/patients/wallet/topup"]
    PaySvc["appointmentPaymentsService"]
    BrWebhook["POST /api/payments/mercadopago/webhook"]
    VerifiedAR["POST /api/ops/mercadopago/verified-argentina-payment"]
  end

  subgraph CompanyAR["Cloudflare Pages: autamedica-companies (MLA)"]
    ArBroker["POST /api/ops/mercadopago/argentina-broker"]
    ArWebhook["POST /api/ops/mercadopago/argentina-webhook"]
  end

  subgraph MP["Mercado Pago"]
    MLB["API Mercado Pago MLB (BRL)"]
    MLA["API Mercado Pago MLA (ARS)"]
  end

  subgraph DB["Supabase Postgres"]
    WalletRPC["grant_patient_wallet_credit (idempotente)"]
  end

  TopupAPI -->|"resolveBillingCurrency"| PaySvc
  PaySvc -->|"BRL: MERCADOPAGO_ACCESS_TOKEN local"| MLB
  MLB -->|"Webhook MLB"| BrWebhook
  BrWebhook -->|"Valida BRL + billetera BRL"| WalletRPC

  PaySvc -->|"ARS: POST firmado HMAC (sin leer token local)"| ArBroker
  ArBroker -->|"Valida /users/me AR/MLA + token MLA"| MLA
  MLA -->|"Webhook MLA"| ArWebhook
  ArWebhook -->|"POST firmado HMAC"| VerifiedAR
  VerifiedAR -->|"Valida ARS + billetera ARS"| WalletRPC
```

## Controles en CI

Los siguientes tests automatizados bloquean cualquier regresión futura de esta frontera:

- `apps/web/src/lib/payments/billing-currency.test.ts`: garantiza que `ARS` nunca lee secretos en el entorno Web y que `BRL` opera con `MERCADOPAGO_ACCESS_TOKEN` (sin exigir `_BR`).
- `apps/web/src/pages/api/patients/wallet/topup.test.ts`: verifica el endpoint `POST /api/patients/wallet/topup` para pacientes AR (enrutado al broker de Empresas), pacientes BR (MLB directo), degradación `503` ante broker no disponible y `409` por conflicto monetario.
- `apps/web/src/lib/payments/services/appointment-payments.wallet-topup.test.ts`: verifica el enrutamiento real de creación, consulta y webhook para `ARS` (broker HMAC `empresa.autamedica.com`) y `BRL` (MLB directo), e incluye un contrato estático que prohíbe referencias a `MERCADOPAGO_ACCESS_TOKEN_AR` en el servicio de pacientes y endpoint de topup.
- `apps/web/src/pages/api/ops/mercadopago/argentina-wallet-topup-broker.test.ts`: prueba punta a punta el broker MLA (`create_wallet_topup_preference`, `get_wallet_topup_payment`, `search_wallet_topup_payment`), rechazo de token MLB en `/users/me`, `argentina-webhook.ts` y acreditación en `verified-argentina-payment.ts`.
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
