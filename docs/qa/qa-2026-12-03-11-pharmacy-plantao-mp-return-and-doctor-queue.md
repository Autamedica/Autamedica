# QA Diagnóstico PR #11 — chore(qa): paciente no regresa a Android tras pagar en Mercado Pago y médico web no recibe la solicitud de Plantão de Farmácia

- **Run QA:** `QA-RUN-20261203-064657Z` (Ola 6 Plantão de Farmácia BR: Android Kotlin paciente + Web médico)
- **Commit base:** `origin/main` `540b478`
- **Alcance:** Diagnóstico únicamente (ubicación de archivos + consecuencia al usuario, sin cambios de código).

## Problema encontrado
Prueba E2E en vivo (producción) del flujo **Plantão de Farmácia BR**: paciente `QA_PATIENT_BR_A` en Android Kotlin y Dr. EDUARDO Marques en la web médica (`Em plantão`).
1) **El paciente no vuelve a Kotlin después de pagar:** al tocar `Pagar R$ 79,00`, `PharmacyIntakeScreen` lanza `Intent.ACTION_VIEW` con el `checkoutUrl` y lo abre la app `com.mercadopago.wallet`. Tras pagar y cerrar Mercado Pago, el usuario no regresa a AutaMedica. Las `back_urls` apuntan a `https://www.autamedica.com/farmacia/pago/retorno` (`auto_return: approved`), pero `/.well-known/assetlinks.json` se publica como **objeto JSON** y no como **array** de statements, como exige Digital Asset Links. Así el `intent-filter android:autoVerify` de `/farmacia` no se verifica y el retorno abre navegador o web, no la app. Además, el flujo depende solo de `ON_RESUME` (`refreshActiveRequest`): si el usuario no vuelve a abrir la app a mano, el estado sigue en `Aguardando confirmação do Mercado Pago`.
2) **El médico web no recibe la solicitud ya pagada:** con el médico `Em plantão · 21:41`, el widget sigue mostrando `Solicitações 0 · Nenhuma solicitação pendente`. `useDoctorOnDuty` sondea `/api/doctors/on-duty/queue` cada 5 s, pero ese endpoint solo devuelve requests con una fila `dispatch_offers` (`doctor_id`=médico, `status='pending'`, sin expirar) **y** `pharmacy_dispatch_requests.status='searching'` del mismo `care_country`. Si el pago aprobado (webhook de Mercado Pago) no pasa la request a `searching` ni genera la oferta al médico en guardia, la web nunca la muestra y la videollamada no puede iniciarse. Tampoco hay Realtime ni push para la web: depende 100% del polling y de la creación de la oferta.

## Ubicación de los archivos
- `apps/android/app/src/main/java/com/autamedica/android/presentation/pharmacy/PharmacyIntakeScreen.kt` — L172-L183 (`ACTION_VIEW` externo sin Custom Tab ni retorno garantizado) y L136 (refresh solo en `ON_RESUME`)
- `apps/android/app/src/main/AndroidManifest.xml` — L70-L84 (App Link `autoVerify` `https://(www.)autamedica.com/farmacia`)
- `apps/web/public/.well-known/assetlinks.json` — Publicado como objeto `{...}`; Digital Asset Links requiere array `[{...}]`, por lo que falla la verificación
- `apps/web/src/pages/api/pharmacy/dispatch/payment/create.ts` — L325-L330 (`back_urls` -> `/farmacia/pago/retorno`, `auto_return: approved`)
- `apps/web/src/pages/farmacia/pago/retorno.astro` — Página de retorno: debe reabrir la app (`autamedica://` / App Link) si se abre en el navegador
- `apps/android/app/src/main/java/com/autamedica/android/presentation/pharmacy/PharmacyIntakeViewModel.kt` — L545 (`paymentCheckoutUrl`); falta polling activo del estado de pago mientras la app está en background o vuelve
- `apps/web/src/hooks/doctors/useDoctorOnDuty.ts` — L175-L189 (polling 5 s de la cola; sin Realtime)
- `apps/web/src/pages/api/doctors/on-duty/queue.ts` — L24-L67 (filtra por `dispatch_offers.status='pending'` + `pharmacy_dispatch_requests.status='searching'` + `care_country`)
- `apps/web/src/components/doctors/pharmacy/DoctorOnDutyWidget.tsx` — L165-L180 (`Nenhuma solicitação pendente` aun con request pagada)

## Consecuencia para el usuario
El paciente paga R$ 79,00 y queda varado en la app de Mercado Pago, sin volver a AutaMedica ni ver su estado. Mientras tanto, el médico de guardia ve `0 solicitações` y nunca puede atender. Resultado: un cobro real sin consulta, abandono del paciente y un riesgo de reclamo o contracargo.

## Evidencia observada
- Android `com.autamedica.android` en el Xiaomi (Companion Bridge): `Pagar R$ 79,00` -> foreground `com.mercadopago.wallet`; tras cerrar Mercado Pago no vuelve a AutaMedica (evidencia en `qa-runs/2026-12-03/evidence/WAVE6_LIVE_PLANTAO_AND_CALL/04_payment_patient/`). La web médica después del pago muestra `0 Pacientes · 10 Mandatos · 0 Plantão de Farmácia · Em plantão · 21:41 · Pausar plantão · Solicitações 0 · Nenhuma solicitação pendente`. `curl https://www.autamedica.com/.well-known/assetlinks.json` devuelve un objeto y no un array.
