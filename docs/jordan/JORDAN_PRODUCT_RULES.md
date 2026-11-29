# Jordan + Farmacia Express — Reglas de producto congeladas

**Fecha de auditoría:** 2026-11-28  
**Estado:** baseline de producto; no autoriza activación comercial.

Estas reglas son la referencia funcional para los días 2–11. Una modificación requiere decisión explícita registrada; no se infiere de código legado ni de un flag.

| N.º | Decisión congelada | Regla exigida | Evidencia de cierre |
|---|---|---|---|
| 1 | Países | Argentina (AR) y Brasil (BR), con separación de jurisdicción y moneda | E2E AR y BR independientes |
| 2 | Profesionales | Generalistas y especialistas; especialista solo si acepta participar explícitamente y está habilitado/configurado | Tests de opt-in, especialidad y autorización |
| 3 | Elegibilidad | Heartbeat vigente **o** FCM válido habilita una oferta; no prueba entrega, recepción ni aceptación | Tests separados de elegibilidad, entrega, aceptación y asignación |
| 4 | Identidad/comisiones | Usar conjuntamente CPF/DNI normalizado + teléfono normalizado como clave operativa; sin verificación externa adicional. No equivale a KYC ni identidad certificada | Pruebas de coincidencia exacta del par, país y deduplicación; no declarar KYC |
| 5 | Reembolsos | Reembolso cuando corresponda según país y estado; evidencia del proveedor + conciliación | Prueba controlada de cada broker y repetición idempotente |
| 6 | Recuperación | Sin OTP; token protegido, expiración, uso controlado, rate limit, no enumeración y revocación | Tests positivos, negativos, concurrencia y abuso |
| 7 | Lanzamiento | No habilitar comercialmente sin consulta completa, documento final válido del proveedor y conciliación financiera en ambos países | GO formal con evidencia AR y BR |
| 8 | QR por acrílico | Cada acrílico físico tendrá un QR individual registrado y revocable, vinculado en servidor a una farmacia y a una ubicación/etiqueta. El acceso directo sigue permitido sin atribución. No se requiere fingerprint ni kiosco. | Pruebas de resolución, revocación, atribución por acrílico y conversiones |

## Distinciones obligatorias

- **Elegibilidad:** el profesional satisface reglas para recibir una oferta.
- **Notificación:** el sistema intenta entregar FCM/push.
- **Recepción:** el dispositivo/proveedor confirma, cuando exista esa señal.
- **Aceptación:** el médico ejecuta la acción autenticada de aceptar antes del vencimiento.
- **Asignación:** la transacción persiste la asignación y sala de consulta.

Un FCM no vacío o un heartbeat reciente no garantizan recepción ni aceptación. Las ofertas deben caducar y el despacho debe avanzar al siguiente candidato sin dejar solicitudes bloqueadas.

## QR individual por acrílico

- Cada acrílico debe tener un QR propio; no reutilizar un único QR genérico para todos los materiales de una farmacia.
- El QR contendrá un token opaco de alta entropía. El servidor lo resolverá contra un registro que vincula el código con la farmacia, una etiqueta/ubicación del acrílico y su estado activo/revocado.
- La consulta conservará el identificador del QR que originó la entrada. La atribución debe continuar hasta pago confirmado y consulta completada para medir conversiones por pieza.
- Se podrán registrar escaneos agregados por código, sin crear perfiles de pacientes ni recolectar fingerprint, características del dispositivo o identificadores persistentes del navegador.
- El acceso directo a Farmacia Express permanece habilitado y no recibe atribución comercial artificial.
- El QR identifica el material comercial, no acredita presencia física ni identidad del paciente.
- No se implementarán kioscos ni se utilizará `pharmacy_kiosks.device_fingerprint` para este circuito. La columna heredada, si permanece, queda fuera del flujo.

## Límites de gobernanza

- AR: no modificar Farmalink, CUIR ni reglas de firma.
- BR: no modificar Memed, ICP-Brasil ni reglas de firma.
- Android: no alterar `versionCode` durante este plan.
- Día 1: solo auditoría, inventario, pruebas y documentación; no cambios funcionales ni cambios en producción.
- Los estados de este documento son evidencia estática, no interruptores ejecutables. La autoridad operativa reside en la configuración viva de la plataforma.
