# Jordan + Farmacia Express — Inventario técnico

**Corte:** 2026-11-28  
**Fuente:** main SHA `4b0a3cca26d3ca335d0b876df00dff3b84928ee6` + lectura read-only de Supabase producción.

## Arquitectura vigente

### Solicitud y entrada

- API primaria: `apps/web/src/pages/api/pharmacy/dispatch/request.ts`.
- UI Web: `apps/web/src/components/pharmacy/PharmacyExpressConsultation.tsx`.
- Dominio DB: `public.pharmacy_dispatch_requests`.
- Estados de solicitud observados: `pending_payment`, `searching`, `matched`, `in_call`, `completed`, `cancelled`, `expired`.
- Datos de país se conservan en `care_country`; AR/BR deben mantenerse aislados.
- Partner Jordan se resuelve mediante `commercial_referral_partners.code='JORDAN'` y `active=true`; no debe ser representado como una farmacia ficticia.
- `referral_source_code` identifica origen físico, pero la identidad del socio debe provenir de `referral_partner_id` resuelto en servidor.
- La ruta QR debe exigir resolución contra socio/farmacia/kiosk real y activo; no aceptar un simple texto de referencia como autorización.

### Preflight de disponibilidad

Archivo: `apps/web/src/pages/api/pharmacy/dispatch/request.ts`.

Comportamiento observado:
- `requiresQrAvailabilityPreflight = Boolean(referralSourceCode || referralPartnerId || resolvedPharmacyId || resolvedKioskId)`.
- Solo esos caminos ejecutan `get_country_on_duty_capacity(care_country)` antes de crear solicitud.
- La entrada directa sin QR/referral/farmacia/kiosk no ejecuta el preflight.
- UI hace comprobación previa en determinados contextos QR, pero la protección debe residir en servidor.

**Comportamiento esperado:** QR y acceso directo comparten idéntica comprobación servidor de capacidad antes de abrir checkout.

### Despacho

- Wrapper de país/pago: `public.match_dispatch_doctors(uuid)`.
- Matcher privado: `app_private.match_dispatch_doctors_without_switch(uuid)`.
- Aceptación: `public.claim_dispatch_offer(uuid)`.
- Avance de ofertas expiradas: `public.advance_expired_dispatch_offers()`.
- Tabla de ofertas: `public.dispatch_offers`.
- Tabla de disponibilidad: `public.doctor_duty_status`.
- La oferta tiene `offered_at`, `expires_at`, estado y `accepted_at`. La ruta de claim comprueba vigencia, autorización del médico, habilitación clínica, país, cotización y que el médico continúe de guardia/no esté ocupado.
- El timeout observado es 30 segundos; el expirador marca oferta expirada y llama al matcher siguiente.
- Elegibilidad observada en matcher privado del esquema vigente según migración `20261117190000_duty_queue_independent_of_heartbeat.sql`: médico aprobado, licencia válida, activo, mismo país, explícitamente de guardia, no ocupado, tier y sin otra oferta pendiente. El matcher no exige heartbeat ni FCM.
- `get_country_on_duty_capacity` en producción sí exige heartbeat de menos de 90 segundos y no considera FCM. La migración `20261120133008_restore_fresh_heartbeat_country_capacity_20261120.sql` restablece esa condición.
- Test SQL `supabase/tests/pharmacy_dispatch_fcm_presence.sql` afirma expresamente que matcher ignora ambos mecanismos y capacidad exige heartbeat reciente. Ese contrato contradice regla de producto “heartbeat vigente O FCM válido”.

**Hallazgo P0/P1:** política desigual entre matcher y preflight. Un médico de guardia con heartbeat vencido y FCM presente puede ser ofrecible por matcher pero quedar excluido de capacidad previa; un heartbeat fresco con FCM ausente puede contar para capacidad pero la notificación puede no llegar. Definir y codificar una única función/predicado de elegibilidad, sin equiparar elegibilidad a entrega/aceptación.

### Pagos y notificaciones

- Crear checkout: `apps/web/src/pages/api/pharmacy/dispatch/payment/create.ts`.
- Ver estado/reconciliar proveedor: `apps/web/src/pages/api/pharmacy/dispatch/payment/status.ts`.
- Webhook AR: `apps/web/src/pages/api/ops/mercadopago/argentina-webhook.ts`.
- Broker AR: `apps/web/src/pages/api/ops/mercadopago/argentina-broker.ts`.
- Tabla: `pharmacy_dispatch_payments`.
- AR broker verifica que el token sea cuenta AR/MLA y verifica firma del pedido portal→broker. Acciones visibles: create_preference, get_payment, search_payment. No tiene acción refund en este archivo.
- BR crea preferencia directamente con token MLB; valida external_reference `pharm:{dispatchId}`, metadata, currency, amount, ID del PSP y paid_at al conciliar.
- El estado se vuelve a consultar al proveedor para reparar retraso de webhook y reconocer devoluciones.
- Trigger `dispatch_jordan_after_payment_approval` y wrapper matcher exigen pago confirmado y tarifa configurada para despacho payment-first.
- Trigger de comisiones reversa estados cuando pago cambia a `refunded`, `cancelled` o `rejected`; esta reversión de ledger no prueba que el proveedor haya reembolsado dinero.

**Riesgo:** pago tardío en solicitud expirada, notificación duplicada y respuesta perdida requieren tests por estado. El camino de reembolso AR no está demostrado. La ruta admin de BR contiene refund de pago expirado con idempotency key; se necesita comprobar estado de proveedor, conciliación posterior y reversión contable.

### Comisiones y honorarios

- Tarifario en `pharmacy_dispatch_pricing_configs` (currency y unidades menores por país).
- Honorarios médicos se generan al completar la solicitud mediante trigger `record_pharmacy_dispatch_doctor_earning`, idempotente por dispatch.
- Comisión comercial se mantiene en `commercial_referral_commissions`, idempotente por dispatch y atribuida a socio.
- La primera visita por CPF/teléfono funciona como guard comercial, pero ambos son identificadores operativos; no verificación de identidad.
- `docs/releases/JORDAN_RELEASE_EVIDENCE.md` registra que #728 requiere identidad confiable adicional antes de considerar comisión por primera persona como verificada. La comisión elegible no autoriza automáticamente un payout.

### Recuperación

- Biblioteca: `apps/web/src/lib/pharmacy/guest-queue-recovery.ts`.
- Endpoint lookup recuperación: `apps/web/src/pages/api/pharmacy/dispatch/recover-queue.ts`.
- Endpoint resume con secreto: `apps/web/src/pages/api/pharmacy/dispatch/resume.ts`.
- Persistencia: `pharmacy_guest_dispatch_sessions`; guarda SHA-256, no token en claro, unique, expiración 30 días, last_used_at, revoked_at.
- DB revoca en cancelled/completed/expired, con excepción posterior de resume para conservar documentos ya completados dentro de expiración original.
- Android conserva token de recuperación de 256 bits en SecurePreferences/Keystore y lo vincula al usuario y sala.
- Web recovery por DNI/CPF + teléfono + solicitud pagada reciente (24h); rota token, crea sesión si falta y responde token temporal firmado.
- No se observa rate limiting por IP/dispositivo/campo en el endpoint de búsqueda; la respuesta no encontrada es genérica, lo que reduce pero no elimina enumeración temporal/distribuida.
- No se ve comprobación de OTP, por regla congelada. No declarar titularidad certificada.

### Flujo legacy

`apps/web/src/lib/pharmacy/services/pharmacy-on-demand.service.ts` y RPC `create_pharmacy_consultation_request`, `get_pharmacy_consultation_request_status`, `cancel_pharmacy_consultation_request` corresponden al flujo legacy `pharmacy_consultation_requests`. No confundir con Gen 2 `pharmacy_dispatch_requests`. Supabase advisor alerta exposición anon SECURITY DEFINER sobre RPC legacy. Verificar llamadas vigentes, luego retirar o cerrar exposición sin romper usuarios ni Android heredado.

### Documentos clínicos

- UI lista documento por proveedor (`memed`, `core`, `certificate`) en `PharmacyExpressConsultation.tsx`.
- La evidencia de emisión final debe venir del proveedor clínico del país y verificarse por estado, referencia/QR/PDF/firma conforme al contrato correspondiente.
- El documento de release existente registra NO-GO: sin prueba real end-to-end de Memed/Farmalink, videollamada y documento final; no usar mocks o PDF DEMO como emisión productiva.
- Este Día 1 no modifica integraciones AR/BR.

## Tablas principales

`pharmacy_dispatch_requests`, `pharmacy_dispatch_payments`, `dispatch_offers`, `doctor_duty_status`, `pharmacy_dispatch_pricing_configs`, `commercial_referral_partners`, `commercial_referral_commissions`, `doctor_earnings`, `pharmacy_guest_dispatch_sessions`, `platform_operational_switches`, `platform_operational_domains`.

## Evidencia y datos faltantes

- No se inspeccionaron valores de PII, tokens ni secretos.
- No se ejecutó FCM real, aceptación real, SFU real, PSP TEST, reembolso real ni documento clínico real.
- Los conteos agregados de producción no se consideraron evidencia de éxito E2E.
- Falta comparar el esquema completo de producción con staging y reconciliar las 212 migraciones prod-only y 52 staging-only antes de usar staging como entorno de E2E.
