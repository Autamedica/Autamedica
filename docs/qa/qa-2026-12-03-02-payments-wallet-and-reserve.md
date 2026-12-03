# QA Diagnóstico PR #2 — chore(qa): diagnosticar fallo de tokens Mercado Pago en Edge y moneda/plan en Reserva de Saúde

- **Run QA:** `QA-RUN-20261203-064657Z`
- **APK / Commit base:** `com.autamedica.android v1.2.48` (code `58`) · `origin/main` `540b478`
- **Alcance de este PR:** Diagnóstico únicamente (ubicación de archivos + consecuencia para el usuario, sin cambios de código aún).

## Problema encontrado
1) Las Edge Functions invocadas por Android para recarga de billetera y pago de turnos fallan en ambos mercados (AR y BR) con `MercadoPago token for selected market is not configured` (PR `#957` solo corrigió `apps/web`). 2) `HealthReserveDetailScreen` determina moneda (`R$`) y medio de pago (`Pix`) por `Locale` del dispositivo y `MainScreen` no conecta `onActivatePlan`.

## Ubicación de los archivos
- `supabase/functions/patients-wallet-topup/index.ts` — L232 (`MercadoPago token for selected market is not configured`)
- `supabase/functions/create-appointment-payment/index.ts` — L436 (`MercadoPago token for selected market is not configured`)
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/WalletRepositoryImpl.kt` — L45 (`invokeEdgeFunctionJson("patients-wallet-topup", ...)`)
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/AppointmentRepositoryImpl.kt` — L880 (`invokeEdgeFunctionJson("create-appointment-payment", ...)`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/dashboard/components/WalletTopupDialog.kt` — Diálogo `Adicionar saldo` que expone el error crudo al usuario
- `apps/android/app/src/main/java/com/autamedica/android/presentation/health/HealthReserveDetailScreen.kt` — L263, L299-L308, L1090-L1126 (moneda/Pix inferida por `isPortuguese` y bloqueo si `onActivatePlan == null`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/main/MainScreen.kt` — L401-L406 (instancia `HealthReserveDetailScreen` sin pasar `onActivatePlan`)

## Consecuencia para el usuario
Los pacientes argentinos y brasileños no pueden cargar saldo en su billetera ni iniciar pagos desde Android; y un paciente argentino en dispositivo `pt-BR` ve precios en reales (`R$ 49,90`, `R$ 119,90`, `R$ 150`) y pago por `Pix`, con activación de plan deshabilitada (`Ativação indisponível`).

## Evidencia observada
- APK v1.2.48: `Adicionar saldo` `$2000 ARS` (AR) y `R$ 20 BRL` (BR) -> `MercadoPago token for selected market is not configured`; `Reserva de Saúde` en `QA_PATIENT_AR_A` -> `R$ 0` / `Pix`.
