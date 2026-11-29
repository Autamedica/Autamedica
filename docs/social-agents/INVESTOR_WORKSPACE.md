# AutaMedica — Investor Workspace

## Estado de este incremento

Este incremento entrega un CRM administrativo de inversores, borradores de conexión y exportación XLSX. No implementa envío de invitaciones, mensajería automatizada ni ejecución de agentes en segundo plano.

La base de datos de producción ya contiene `social_agent_investors` y `social_agent_jobs`, con RLS activado, políticas de propiedad y permisos DML solo para `authenticated`; el rol `anon` no tiene permisos. El esquema y las migraciones equivalentes ya están versionados en `main` (migraciones `20261118062840`, `20261118063718` y `20261120231500`). Este PR no vuelve a incorporar versiones duplicadas ni aplica migraciones remotas.

## Funciones entregadas

- CRM de inversores con propiedad por usuario administrador.
- Alta manual y carga explícita de una lista inicial de 24 organizaciones.
- Deduplicación inicial por organización dentro del CRM del propietario.
- Filtros por búsqueda, prioridad y estado.
- Borradores de conexión editables y persistidos como `outreach_message`.
- Apertura del perfil de LinkedIn para que el propietario realice manualmente la conexión.
- Registro del estado `invitation_sent` solo cuando el administrador lo confirma explícitamente.
- Seguimiento y exportación XLSX del conjunto filtrado.

## Seguridad y datos

- La página valida la sesión y el rol administrativo.
- Cada operación API usa `withAuthRole(ADMIN_ROLES)`.
- GET, seed, INSERT y PATCH restringen los registros a `owner_profile_id = auth.user.id`; PATCH también restringe por ID.
- RLS mantiene `owner_profile_id = auth.uid()` como `USING` y `WITH CHECK`.
- Los enlaces externos aceptados por la API requieren HTTPS.
- El XLSX escapa contenido XML antes de serializarlo.
- No se envían invitaciones, mensajes LinkedIn ni mensajes WhatsApp.

## Límite del ledger de trabajos

`social_agent_jobs` está provisionada como esquema para un futuro orquestador con idempotencia y estados, pero este incremento no implementa productores, workers, scheduler, reintentos ni consumo de jobs. No debe describirse como un sistema de ejecución autónoma ya operativo.

## Pendientes separados

- Implementar y probar un worker real antes de usar `social_agent_jobs`.
- Evaluar capacidades oficiales y permisos de escritura de LinkedIn.
- Completar onboarding de Meta y permisos oficiales antes de cualquier outbound de WhatsApp.
- Agregar pruebas autenticadas de navegador para la UI, además de los tests de contrato y XLSX.
- Verificar la vigencia, tesis, tickets y fuentes de los 24 candidatos antes de utilizarlos en una campaña real.

## Evidencia de producción consultada (solo lectura)

Al 29/11/2026, las dos tablas existen; RLS está habilitado; las políticas limitan por propietario; `anon` no tiene permisos y `authenticated` posee SELECT/INSERT/UPDATE/DELETE. Los tres IDs históricos del PR original no figuran en `schema_migrations`; se detectaron las migraciones equivalentes con otros IDs ya versionadas en `main`. No se efectuaron cambios en producción durante esta revisión.
