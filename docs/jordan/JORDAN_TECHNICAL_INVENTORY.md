# Jordan + Farmacia Express — Inventario técnico

**Corte:** 2026-11-28  
**Fuente:** main SHA `8be8b8c6fb60cd5c3a0462deeba51e7d3379ac97` (Día 1 y Día 2 integrados) + lectura read-only de Supabase producción + inspección de consumidores y migraciones.  
**Día 1:** OPEN / READY FOR DAY 2. Este inventario no es autorización de cambios productivos.

## Arquitectura vigente

### Solicitud y entrada

- API primaria: `apps/web/src/pages/api/pharmacy/dispatch/request.ts`.
- UI Web: `apps/web/src/components/pharmacy/PharmacyExpressConsultation.tsx`.
- Dominio DB: `public.pharmacy_dispatch_requests`.
- Estados observados: `pending_payment`, `searching`, `matched`, `in_call`, `completed`, `cancelled`, `expired`.
- Jurisdicción en `care_country`; AR y BR deben seguir separadas.
- Partner Jordan se resuelve por `commercial_referral_partners.code='JORDAN'` y `active=true`; no se representa como farmacia ficticia.
- `qr-attribution.ts` interpreta `qr_source` como texto y valida solo su formato; no lo resuelve contra un registro de códigos emitidos.
- `request.ts` normaliza y persiste ese texto en `referral_source_code`, pero no comprueba que identifique un acrílico registrado.
- `pharmacyId` se valida contra una farmacia activa, pero identifica el establecimiento, no una pieza publicitaria individual.
- Existe la ruta `/farmacia/[pharmacyId]/express`; no se encontró un registro que asocie cada acrílico a un identificador independiente y revocable.
- La tabla heredada `pharmacy_kiosks` incluye `device_fingerprint`, pero no es necesaria para QR; no se debe incorporar al nuevo flujo.

### QR por acrílico — brecha y diseño requerido

**Brecha confirmada:** hoy `qr_source` es una etiqueta de texto no registrada. Puede diferenciar fuentes si el cliente envía valores distintos, pero no demuestra que el código haya sido emitido para una farmacia/acrílico concreto ni permite revocarlo desde un registro central.

**Modelo requerido para Día 4:**
1. Registro administrable de QR con token opaco aleatorio, farmacia propietaria, etiqueta física (p. ej. "mostrador 1"), estado activo/revocado y fechas de emisión/revocación.
2. Resolución pública del token exclusivamente en servidor; token desconocido o revocado no crea solicitud ni checkout.
3. Persistencia del ID del QR resuelto en la solicitud, junto con la farmacia. No confiar en `pharmacyId` ni `qr_source` enviados libremente como prueba de atribución.
4. Conteo de escaneos por código y seguimiento de solicitud, pago PSP confirmado y consulta completada para calcular conversión por acrílico.
5. Acceso directo permitido sin QR y sin atribución. No exigir cuenta, dispositivo registrado, fingerprint ni kiosco físico.

Los escaneos deben producir métricas agregadas; no almacenar huella del dispositivo, fingerprint, identificadores persistentes ni datos clínicos para analítica comercial. El código debe poder desactivarse y reemplazarse sin desactivar la farmacia.


### Preflight de disponibilidad

Archivo: `apps/web/src/pages/api/pharmacy/dispatch/request.ts`.

Comportamiento comprobado:
- `requiresQrAvailabilityPreflight = Boolean(referralSourceCode || referralPartnerId || resolvedPharmacyId || resolvedKioskId)`.
- Solo estos caminos invocan `get_country_on_duty_capacity(care_country)` antes de crear solicitud cobrable.
- La entrada directa sin QR/referral/farmacia/kiosk no ejecuta ese preflight en API.
- La UI Web consulta disponibilidad en algunos contextos, pero eso no reemplaza una validación de servidor.

**Gap confirmado:** la protección server-side no es uniforme entre QR y directa.  
**Trabajo asignado:** Día 4; aplicar el mismo preflight en backend antes de crear solicitud o preferencia de pago y probar ambos caminos con capacidad cero. No modificar en Día 1.

### Elegibilidad, capacidad, notificación y aceptación

Funciones y tablas:
- Wrapper país/pago: `public.match_dispatch_doctors(uuid)`.
- Matcher privado: `app_private.match_dispatch_doctors_without_switch(uuid)`.
- Capacidad/preflight: `public.get_country_on_duty_capacity(text)`.
- Aceptación de oferta: `public.claim_dispatch_offer(uuid)` y contratos auxiliares de claim.
- Avance de expiradas: `public.advance_expired_dispatch_offers()`.
- Ofertas: `public.dispatch_offers`.
- Presencia/ocupación: `public.doctor_duty_status`.
- Token de destino FCM: `profiles.fcm_token`.

Comportamiento vigente en `main` después del Día 2:
- La migración `20261128170000_unify_dispatch_presence_eligibility.sql` introduce `app_private.has_doctor_dispatch_presence(uuid)`.
- El predicado común exige guardia explícita y (heartbeat de menos de 90 segundos O token FCM registrado no vacío).
- Matcher privado y `get_country_on_duty_capacity` consumen el mismo helper; se conservan aprobación clínica, licencia, país, tier, ocupación, exclusión de oferta pendiente y ranking.
- Las migraciones `20261117190000_duty_queue_independent_of_heartbeat.sql` y `20261120133008_restore_fresh_heartbeat_country_capacity_20261120.sql` explican la divergencia histórica, corregida por el Día 2.
- Claim acepta una oferta individual vigente sin volver a exigir heartbeat/FCM, pero vuelve a comprobar guardia, autorización, país, licencia, tier y ocupación.
- La oferta individual sigue venciendo en 30 segundos; la búsqueda del paciente se conserva por 15 minutos.

Distinciones obligatorias:
1. **Elegibilidad:** cumple reglas clínicas, jurisdicción, guardia, tier y presencia aceptable según regla congelada.
2. **Intento de notificación:** el sistema intenta enviar push; token configurado no prueba entrega.
3. **Entrega/recepción:** evidencia del proveedor/dispositivo cuando esté disponible.
4. **Aceptación:** acción autenticada del médico sobre una oferta vigente.
5. **Asignación:** transacción persiste el médico, la solicitud y la sala.

Una oferta es individual y caduca en 30 segundos; el expirador permite avanzar al siguiente candidato. El claim valida oferta vigente, médico clínicamente habilitado, licencia, país, guardia y estado no ocupado; al aceptar actualiza heartbeat. No se debe confundir ni eliminar la validación de claim con la regla de elegibilidad previa.

**Día 2 — integrado en main:** predicado compartido heartbeat vigente O FCM no vacío en matcher y capacidad. La aceptación mantiene el contrato de oferta.
  
**Día 3 — implementación en rama `feat/jordan-day-3-fcm-concurrency-2026-11-28`:**
- Reactivación automática de cola en INSERT/rotación real de `profiles.fcm_token`; token idéntico, vacío o eliminado no despierta la cola. El trigger llama al matcher existente y no duplica selección.
- Edge `send-push-notification` clasifica `UNREGISTERED`, `INVALID_ARGUMENT` ambiguo, errores transitorios, credenciales y aceptación 2xx. Solo invalida un token con evidencia suficiente y un UPDATE condicionado a que el token almacenado siga siendo exactamente el enviado.
- `dispatch_push_attempts` persiste estados no clínicos por oferta y ciclo `offered_at`, con `dispatch_push_attempt_id` en el payload interno para que la respuesta actualice el intento exacto. No almacena token, PII ni payload.
- Índice parcial único impide dos ofertas `pending` globales para el mismo doctor; matcher bloquea el slot `doctor_duty_status` con `FOR UPDATE OF dds SKIP LOCKED`.
- Web y Android delegan en el mismo claim atómico con lock order solicitud → disponibilidad → oferta. Un error después de aceptar la oferta provoca rollback transaccional.
- Pruebas preparadas: Deno clasificación y carrera de rotación; SQL wake-up automático; contrato ACL/locks; Python con dos sesiones Postgres independientes para matcher y claim, limitado estrictamente al Supabase local `127.0.0.1:54322`.

El Día 3 permanece en rama hasta que replay, CI, revisión y PR pasen sobre el SHA final. Sin dispositivo/proyecto Firebase QA no se declarará probada la recepción del push en un teléfono.

### Pagos y notificaciones

- Checkout: `apps/web/src/pages/api/pharmacy/dispatch/payment/create.ts`.
- Estado y reconciliación: `apps/web/src/pages/api/pharmacy/dispatch/payment/status.ts`.
- Webhook AR: `apps/web/src/pages/api/ops/mercadopago/argentina-webhook.ts`.
- Broker AR: `apps/web/src/pages/api/ops/mercadopago/argentina-broker.ts`.
- Tabla: `pharmacy_dispatch_payments`.
- Broker AR comprueba cuenta AR/MLA y firma del request portal→broker. Acciones observadas: `create_preference`, `get_payment`, `search_payment`; no se encontró acción de refund en ese endpoint.
- BR crea preferencia por cuenta MLB y al reconciliar comprueba referencia externa, moneda, monto, ID del proveedor y fecha de pago.
- El status consulta proveedor para reparar demora del webhook y detectar devoluciones.
- El trigger `dispatch_jordan_after_payment_approval` y el wrapper exigen pago confirmado y tarifa correcta antes del despacho payment-first.
- El trigger de comisiones revierte estados locales cuando pago cambia a refunded/cancelled/rejected; eso no prueba que el proveedor haya devuelto el dinero.
- La ruta administrativa BR contiene refund para un caso de dispatch pagado y expirado, con clave de idempotencia. Falta prueba TEST y read-back del proveedor antes de confiar en el estado local.

**Diseño AR para Día 6:** crear acción broker de refund referida al `payment_id` original, con clave idempotente estable; reembolso parcial/total conforme al contrato de Mercado Pago; consultar luego pago y refunds del proveedor; actualizar estado local y ledger únicamente tras confirmación del proveedor; asegurar que webhook duplicado/reintento no duplique devolución ni reversión. No ejecutado ni integrado en Día 1. Requiere cuenta/pago TEST MLA.

**Trabajo asignado:** Días 5–7: pago tardío, respuesta perdida, webhook duplicado, refund total/parcial, chargeback y conciliación de honorarios/comisiones con IDs de operación. No usar override manual como evidencia de pago PSP.

### Comisiones y honorarios

- Tarifario en `pharmacy_dispatch_pricing_configs` (moneda y unidades menores por país).
- Honorarios médicos se generan al completar por `record_pharmacy_dispatch_doctor_earning`, idempotente por dispatch.
- Comisión comercial en `commercial_referral_commissions`, idempotente por dispatch y primera visita.
- Decisión 4-B: la elegibilidad de primera visita/comisión usa conjuntamente país + CPF/DNI normalizado + teléfono normalizado, sin verificación externa adicional.
- Esto no se denomina KYC ni acredita legalmente la identidad: es una clave operativa aceptada por decisión de producto.
- Brecha actual comprobada: la función productiva `sync_pharmacy_referral_commission()` aplica coincidencia por documento **o** teléfono; debe alinearse con la clave compuesta de 4-B durante los Días 5–7.
- La comisión comercial se registra en el ledger de forma idempotente; su liquidación sigue siendo una operación financiera separada y no se debe confundir con la elegibilidad ni con el cobro PSP.

### Recuperación Web y Android

- Biblioteca: `apps/web/src/lib/pharmacy/guest-queue-recovery.ts`.
- Lookup Web: `apps/web/src/pages/api/pharmacy/dispatch/recover-queue.ts`.
- Resume: `apps/web/src/pages/api/pharmacy/dispatch/resume.ts`.
- Sesión: `pharmacy_guest_dispatch_sessions`, almacena digest SHA-256, no el token original; expiración 30 días, last_used_at y revoked_at.
- Android conserva token aleatorio de 256 bits en SecurePreferences/Keystore vinculado a usuario/sala.
- Web usa DNI/CPF + teléfono y solicitud pagada reciente (24h), rota token y crea sesión si no existía.
- Para combinaciones incorrectas/no encontradas, handler usa respuesta genérica 404; reduce enumeración por contenido, pero no demuestra resistencia a análisis temporal ni abuso distribuido.
- No se observó rate limiter explícito en el endpoint Web; el Día 8 debe limitar por IP, cuenta/sesión y solicitud, sin fingerprint ni identificadores persistentes del dispositivo.
- No hay OTP por regla congelada; DNI/CPF+teléfono no se consideran identidad certificada.

**Trabajo asignado:** Día 8. Incorporar rate limit distribuido por IP, cuenta/sesión y solicitud, sin fingerprint ni identificadores persistentes de dispositivo; métricas agregadas, límites de abuso, concurrencia segura, expiración y revocación. Probar respuestas y tiempos sin hacer enumerable el endpoint.

### RPC, SECURITY DEFINER, ACL y RLS

Lectura SQL directa de producción en las funciones de la superficie de farmacia/capacidad:
- `create_pharmacy_consultation_request(...)`: SECURITY DEFINER; EXECUTE por anon/authenticated.
- `get_pharmacy_consultation_request_status(uuid)`: SECURITY DEFINER; EXECUTE por anon/authenticated.
- `cancel_pharmacy_consultation_request(uuid,text)`: SECURITY DEFINER; EXECUTE por anon/authenticated.
- `get_country_on_duty_capacity(text)`: SECURITY DEFINER; EXECUTE por anon/authenticated.

La alerta de Supabase Advisor (14 funciones SECURITY DEFINER ejecutables por anon y 67 por authenticated en el proyecto) es una señal de inventario, no prueba automática de vulnerabilidad de cada función.

Revisión de intención/consumo:
- Las tres RPC legacy tienen consumidores reales en `apps/web/src/lib/pharmacy/services/pharmacy-on-demand.service.ts` y Android `PharmacyOnDemandRepositoryImpl.kt`. Implementan capacidad de invitado basada en UUID de solicitud; create limita campos, get opera sobre un UUID concreto y cancel solo modifica solicitud pendiente.
- El acceso directo a la tabla legacy `pharmacy_consultation_requests` está revocado a PUBLIC/anon/authenticated por migración `20261111094000_harden_guest_pharmacy_and_wifi_leads.sql`; no hay SELECT directo para anon.
- `get_country_on_duty_capacity` devuelve un entero agregado por país, sin nombre, ID ni dato clínico del profesional; Web y Android la invocan como preflight/radar público.
- En consecuencia, estos cuatro grants no deben revocarse de forma aislada o masiva sin migrar consumidores y preservar tests de contrato. La revisión aquí no sustituye inventario de las 67 funciones autenticadas ni evaluación de todas las tablas que Advisor indica con RLS y sin policy.

**Trabajo asignado:** Día 3–4 para completar inventario por función/consumidor, revisar límites de capacidades UUID, mantener privilegio mínimo y agregar pruebas negativas. No retirar permisos ciegamente ni abrir policies de tabla.

### Documentos clínicos

- La UI lista documentos por proveedor (`memed`, `core`, `certificate`) en `PharmacyExpressConsultation.tsx`.
- La evidencia final debe provenir del proveedor clínico del país y verificarse según su contrato: referencia, estado, PDF/QR y firma verificable.
- El estado release existente es PARTIAL/NO-GO: no está probado E2E con Farmalink/CUIR ni Memed/ICP-Brasil, SFU ni documento final de proveedor.
- El inventario Día 1 no altera Farmalink, CUIR, reglas de firma AR, Memed, ICP-Brasil ni su gobernanza BR.

**Trabajo asignado:** Días 9–10: E2E clínico y regresión por país; proveedor debe acreditar documento final. Mocks, borradores y PDF DEMO no sustituyen evidencia legal de emisión.

## Tablas principales

`pharmacy_dispatch_requests`, `pharmacy_dispatch_payments`, `dispatch_offers`, `doctor_duty_status`, `pharmacy_dispatch_pricing_configs`, `commercial_referral_partners`, `commercial_referral_commissions`, `doctor_earnings`, `pharmacy_guest_dispatch_sessions`, `platform_operational_switches`, `platform_operational_domains`.

## Límites y evidencia faltante

- No se inspeccionaron valores PII, tokens ni secretos.
- No se ejecutó FCM real, aceptación real, SFU real, PSP TEST, refund real ni documento clínico real.
- Conteos agregados de producción no se consideraron evidencia de E2E.
- Staging no tiene paridad; CI local aislado constituye el entorno verificado para replay/contratos del Día 1, no para E2E externo.
- Web/Doctors en Cloudflare producción están en SHA `f6c176b34da4fcd346e34e4788d6589218286141`; main está 3 commits adelante en `4b0a3cca26d3ca335d0b876df00dff3b84928ee6`. La divergencia quedó documentada, no desplegada.
- El Preview Web tiene `ENABLE_JORDAN_PAYMENTS=true`; no se usará para checkout de prueba hasta demostrar aislamiento DB/PSP.

**Conclusión del inventario:** Day1 abierto por auditoría/documentación; las correcciones están asignadas a sus días de implementación y no se marcan como resueltas.
