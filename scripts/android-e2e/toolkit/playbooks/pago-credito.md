# Playbook · Bricks 3 Superficies, Crédito y Moneda AR/BR (F3)

Casos: `E3-pago-bricks-guardia-web`, `E3-pago-bricks-android-3-superficies`, `E3-pago-credito-sin-repagar`, `E3-pago-moneda-ar-br-credencial`.
Compuertas: `--allow-payment` + `--allow-writes` (para pasos de pago reales en modo `--live --run`). Por defecto, en dry-run no toca pagos ni cuentas reales.

## Alcance post-20/12
- **Tarifas AR vigentes**: consulta guardia/telemedicina `ARS 38.000`, honorario médico `ARS 15.000` (y recotización de honorario stale en `payment/create` y `bricks` #1272).
- **Bricks vs Checkout Pro**:
  - Web guardia: Payment Brick embebido (`/api/pharmacy/dispatch/payment/bricks`) vs fallback Checkout Pro.
  - Android (#1293, en curso): 3 superficies con Bricks embebido — **Guardia (`PharmacyIntakeScreen`)**, **Turnos/Reserva (`HealthReserveDetailScreen`)** y **Billetera (`WalletTopupDialog`)**.
- **Créditos de consulta (#1236/#1243)**: cuando el paciente ya tiene crédito disponible, la consulta avanza **sin volver a pagar** (`sin repagar`); el crédito se consume **una sola vez** al confirmar atención y se libera si se cancela antes de atender.
- **Moneda y credencial por mercado (#1272/#1276/PR #1298)**: AR usa `ARS` + credencial/broker Mercado Pago AR; BR usa `BRL` + credencial MLB. Nunca mezclar credenciales ni monedas entre países.

## Pasos
1. Verificar en web guardia (`E3-pago-bricks-guardia-web`) la carga de Bricks embebido con monto en `ARS` (`38.000` / `15.000` o tarifa de prueba QA) y opción de fallback sin perder la solicitud.
2. Verificar en Android (`E3-pago-bricks-android-3-superficies`, `maturity: en_curso` hasta merge de #1293) las 3 superficies: Guardia, Turnos y Billetera (top-up).
3. Con cuenta QA que posea crédito previo (`E3-pago-credito-sin-repagar`), iniciar consulta: debe reconocer crédito disponible, omitir cobro duplicado y registrar 1 único consumo en `q_credit_ledger`.
4. Verificar aislamiento AR/BR (`E3-pago-moneda-ar-br-credencial`): AR muestra `ARS` y rutea al broker/token AR; BR muestra `BRL` y token BR.

## Evidencia a guardar
Screenshots finales inspeccionados de cada superficie (sin datos de tarjeta), logcat filtrado (sin tokens), consultas `q_payment_status` y `q_credit_ledger`.

## Fallas conocidas y cómo se reconocen
| Falla | Cómo se reconoce | Qué hacer |
|---|---|---|
| Cobra nuevamente existiendo crédito | abre Bricks/Checkout Pro pese a `credits_available > 0` | **Fail crítico** (#1236/#1243) |
| Doble consumo o no libera crédito al cancelar | `consumed_count > 1` o `released_count == 0` en `q_credit_ledger` | Fail de idempotencia |
| Tarifa stale no recotizada | monto desactualizado respecto a `38.000`/`15.000` | Fail (#1272) |
| Moneda/credencial cruzada AR↔BR | `BRL`/`R$` en flujo AR o `ARS`/`$` en flujo BR | Fail (#1298) |
| WebView Bricks sin accesibilidad o pantalla blanca | `webview-sin-labels` o timeout >30 s | Registrar fricción / `BLOCKED` |
