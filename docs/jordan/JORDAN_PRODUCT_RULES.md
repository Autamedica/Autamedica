# Jordan + Farmacia Express — Reglas de producto congeladas

**Fecha de auditoría:** 2026-11-28  
**Estado:** baseline de producto; no autoriza activación comercial.

Estas reglas son la referencia funcional para los días 2–11. Una modificación requiere decisión explícita registrada; no se infiere de código legado ni de un flag.

| N.º | Decisión congelada | Regla exigida | Evidencia de cierre |
|---|---|---|---|
| 1 | Países | Argentina (AR) y Brasil (BR), con separación de jurisdicción y moneda | E2E AR y BR independientes |
| 2 | Profesionales | Generalistas y especialistas; especialista solo si acepta participar explícitamente y está habilitado/configurado | Tests de opt-in, especialidad y autorización |
| 3 | Elegibilidad | Heartbeat vigente **o** FCM válido habilita una oferta; no prueba entrega, recepción ni aceptación | Tests separados de elegibilidad, entrega, aceptación y asignación |
| 4 | Identidad | CPF/DNI + teléfono son identificadores operativos; no constituyen identidad certificada | Controles de acceso y mensajes sin filtración; no declarar KYC |
| 5 | Reembolsos | Reembolso cuando corresponda según país y estado; evidencia del proveedor + conciliación | Prueba controlada de cada broker y repetición idempotente |
| 6 | Recuperación | Sin OTP; token protegido, expiración, uso controlado, rate limit, no enumeración y revocación | Tests positivos, negativos, concurrencia y abuso |
| 7 | Lanzamiento | No habilitar comercialmente sin consulta completa, documento final válido del proveedor y conciliación financiera en ambos países | GO formal con evidencia AR y BR |

## Distinciones obligatorias

- **Elegibilidad:** el profesional satisface reglas para recibir una oferta.
- **Notificación:** el sistema intenta entregar FCM/push.
- **Recepción:** el dispositivo/proveedor confirma, cuando exista esa señal.
- **Aceptación:** el médico ejecuta la acción autenticada de aceptar antes del vencimiento.
- **Asignación:** la transacción persiste la asignación y sala de consulta.

Un FCM no vacío o un heartbeat reciente no garantizan recepción ni aceptación. Las ofertas deben caducar y el despacho debe avanzar al siguiente candidato sin dejar solicitudes bloqueadas.

## Límites de gobernanza

- AR: no modificar Farmalink, CUIR ni reglas de firma.
- BR: no modificar Memed, ICP-Brasil ni reglas de firma.
- Android: no alterar `versionCode` durante este plan.
- Día 1: solo auditoría, inventario, pruebas y documentación; no cambios funcionales ni cambios en producción.
- Los estados de este documento son evidencia estática, no interruptores ejecutables. La autoridad operativa reside en la configuración viva de la plataforma.
