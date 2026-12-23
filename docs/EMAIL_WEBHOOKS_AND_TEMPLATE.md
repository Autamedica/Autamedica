# Email webhooks y template AutaMedica

## Mapa de responsabilidad Brevo × Resend (Ref #1071)

Propietario operativo: **Platform & Growth Ops (AutaMedica)**

| Categoría / Tipo | Proveedor primario | Fallback automático | Opt-out de marketing | Reenvío admin auditado |
| --- | --- | --- | --- | --- |
| `account_verification`, `password_recovery` | Brevo | Resend | No (transaccional esencial) | No (código/enlace expira; generar nuevo) |
| `welcome`, `appointment_reminder`, `doctor_new_appointment`, `doctor_appointment_cancelled`, `patient_appointment_cancelled`, `doctor_anamnesis_ready` | Brevo | Resend | No (transaccional esencial) | Sí (si falló / no entregado y no suprimido) |
| `patient_prescription_ready`, `patient_medical_order_ready`, `patient_certificate_ready` | Brevo | Resend | No (transaccional esencial, aviso clínico discreto) | Sí (si falló / no entregado y no suprimido) |
| `admin_manual` | Brevo | Resend | No | N/A (envío directo) |
| `newsletter`, `nurturing`, `anamnesis_reminder`, `community_new_topic`, `community_new_comment` | Resend | Brevo | Sí (`newsletter_subscribed = false` o evento `unsubscribed`) | Solo no-newsletter elegibles |

Procedimiento de intercambio de proveedor:
1. Verificar credenciales (`BREVO_API_KEY` / `RESEND_API_KEY`) y secreto de webhook (`BREVO_WEBHOOK_SECRET` / `RESEND_WEBHOOK_SECRET`) en el entorno destino.
2. Si el proveedor primario falla en `POST /api/admin/process-email-jobs`, el procesador hace fallback automático al secundario sin duplicar el envío.
3. Si ambos fallan, el trabajo queda en `growth_os.email_jobs` (`pending` hasta `max_attempts`, luego `failed`) con alerta visible en `/admin`.

## Brevo webhook

Endpoint:

```text
https://www.autamedica.com/api/webhooks/brevo
```

Variable requerida en Cloudflare Pages y desarrollo local:

```text
BREVO_WEBHOOK_SECRET=<secreto-compartido-o-hmac>
```

Autenticación aceptada (fail-closed si falta `BREVO_WEBHOOK_SECRET` o si falla verificación):
- Firma HMAC-SHA256 sobre el body crudo en cabecera `x-brevo-signature` o `x-sib-signature` (`hex` o `base64`, con o sin prefijo `sha256=`), o
- Token secreto en `Authorization: Bearer <secret>`, `x-brevo-webhook-token` o `x-webhook-token`.

Eventos recomendados en Brevo:

```text
request
delivered
deferred
soft_bounce
hard_bounce
invalid_email
blocked
spam
unsubscribed
unique_opened
click
error
```

Idempotencia y persistencia:
- Almacena de forma idempotente en `growth_os.email_events` (`provider = 'brevo'`, unique `(provider, provider_event_id)`).
- Espeja eventos nuevos (no duplicados) en `public.email_events_log`.
- Reconcilia rebotes permanentes/reclamos en `growth_os.email_jobs` (normalizando `<message-id>`).
- Actualiza `public.profiles.newsletter_subscribed = false` ante `unsubscribed` o `spam` (solo marketing; el correo transaccional esencial continúa).

## Resend webhook

Endpoint:

```text
https://www.autamedica.com/api/webhooks/resend
```

Variable requerida en Cloudflare Pages y desarrollo local:

```text
RESEND_WEBHOOK_SECRET=whsec_...
```

Eventos recomendados en Resend:

```text
email.sent
email.delivered
email.delivery_delayed
email.complained
email.bounced
email.opened
email.clicked
contact.created
contact.updated
contact.deleted
```

El endpoint valida las cabeceras Svix (`svix-id`, `svix-timestamp`, `svix-signature`) usando el body crudo, guarda los eventos de forma idempotente en `growth_os.email_events`, espeja eventos nuevos en `public.email_events_log` y reconcilia rebotes/reclamos contra `growth_os.email_jobs`.

## Aislamiento de ambientes y QA (#1069 / #1071)

Variables de control de entorno:

```text
EMAIL_ENVIRONMENT=production|staging|qa
EMAIL_SAFE_MODE=false|true
EMAIL_QA_ALLOWLIST=qa@autamedica.test,@autamedica.test
```

- En `EMAIL_ENVIRONMENT=qa` o `EMAIL_SAFE_MODE=true`, `/api/admin/process-email-jobs` bloquea envíos a casillas externas no incluidas en `EMAIL_QA_ALLOWLIST` ni `@autamedica.test`.
- En el panel `/admin` (`/api/admin/email/overview`), el filtro por defecto es **Solo producción (sin QA)** para no contaminar métricas reales.

## Checklist de autenticación de dominio (SPF / DKIM / DMARC)

Dominio remitente canónico: `autamedica.com` (`AutaMedica <contacto@autamedica.com>`).

- [ ] **SPF**: registro TXT en `autamedica.com` autorizando los servidores de Brevo y Resend (sin exceder 10 DNS lookups).
- [ ] **DKIM**: claves DKIM activas y verificadas tanto en el dominio remitente de Brevo como en Resend.
- [ ] **DMARC**: registro `_dmarc.autamedica.com` activo (`p=quarantine` o `p=reject` con reportes `rua`).
- [ ] Variables de estado verificadas en entorno: `EMAIL_DNS_VERIFIED_SPF=verified`, `EMAIL_DNS_VERIFIED_DKIM=verified`, `EMAIL_DNS_VERIFIED_DMARC=verified`.

## Template unico y catálogo PT / ES

Módulos:

```text
apps/web/src/lib/email/autamedica-template.ts
apps/web/src/lib/email/email-templates-catalog.ts
```

Exporta:

```ts
renderAutamedicaEmail();
buildWelcomeEmail();
buildReminderEmail();
buildNewsletterEmail();
renderEmailTemplateByType();
getEmailTemplateCatalogPreviews();
```

Reglas operativas:
- Todos los correos de AutaMedica deben salir usando estos módulos. El GIF va como `background` en tabla, no como `<img>`, para evitar el botón de descarga de Gmail.
- Los correos de documentos clínicos (`patient_prescription_ready`, `patient_medical_order_ready`, `patient_certificate_ready`) utilizan modo **aviso clínico discreto**: no exponen medicamentos, estudios ni diagnósticos en asunto, preheader ni cuerpo; enlazan al portal autenticado.
- Todos los templates críticos cuentan con versiones en **ES (AR, ART, ARS)** y **PT (BR, BRT, BRL)** con vista previa de datos ficticios en `/admin`.

Remitente canonico:

```text
AutaMedica <contacto@autamedica.com>
```
