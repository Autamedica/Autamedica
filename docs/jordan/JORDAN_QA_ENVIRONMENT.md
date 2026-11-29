# Jordan + Farmacia Express — Entorno QA y dependencias externas

**Fecha:** 2026-11-28  
**Regla:** ningún test destructivo ni transacción artificial contra producción.

## Entornos Supabase

| Recurso | Estado | Uso autorizado para siguientes días |
|---|---|---|
| Producción `qxjjrpksmwwrmubhvjew` | ACTIVE_HEALTHY; switches activos | Solo lectura para esta auditoría; no usar para pruebas |
| Staging `qqevyncgnanpmvauehys` | ACTIVE_HEALTHY pero schema incompleto/divergente | No sirve aún para E2E de Gen2 sin recuperar esquema/migraciones |
| CI Supabase local | El run CI actual reprodujo migraciones en base aislada y pasó | Primera opción para tests SQL con rollback; pruebas de proveedores deben mockearse si no existe TEST |

Staging debe reconstruirse con secuencia controlada:
1. respaldar/inventariar staging;
2. comparar `supabase_migrations.schema_migrations` con Git y producción;
3. clasificar 52 versiones staging-only y 212 prod-only;
4. obtener diff estructural, no solo comparar nombres de migración;
5. planificar migraciones faltantes en orden de dependencia;
6. aplicar en una rama/entorno desechable primero;
7. no usar `migration repair` para “hacer coincidir” estados si el esquema real no fue comprobado.

## Proveedores

| Servicio | Lo que está implementado | Preparación necesaria | Estado |
|---|---|---|---|
| Mercado Pago BR (MLB) | Checkout/API de consulta y reconciliación | Credenciales TEST, comprador vendedor test, webhook, refund | No probado E2E |
| Mercado Pago AR (MLA) | Broker segregado, firma interna, create/search/get | Verificar cuenta TEST MLA y agregar/definir refund verificable | Refund no demostrado |
| FCM | Push al médico en oferta de 30s | Token de dispositivo QA y prueba de entrega + expiración | No probado |
| Cloudflare Calls/SFU | Binding de sala y token invitado en código | Credenciales QA, habitación sintética y reconexión | No probado E2E |
| Farmalink/CUIR | Integración clínica AR | Ambiente homologación/credencial QA y documento final firmado | No modificar durante esta etapa |
| Memed/ICP-Brasil | Integración clínica BR | Ambiente TEST/credenciales QA, documento final y firma comprobable | No modificar durante esta etapa |

## Cuentas y fixtures requeridos

- Médico AR QA con matrícula sintética permitida en ambiente aislado y aprobación administrativa de test.
- Médico BR QA con CRM/UF sintético solo en entorno no productivo y firma de prueba permitida por el proveedor.
- Especialista QA con opt-in configurable, no activado por defecto.
- Pacientes invitados AR/BR sintéticos.
- Partner JORDAN QA y farmacias/kiosks QA no vinculados a pacientes reales.
- Certificados y documentos DEMO claramente etiquetados; no presentarlos como documentos clínicos legales emitidos.
- Cuenta de operador QA para supervisión y conciliación.

No usar CPF/DNI real ni datos de personas reales. No copiar tokens ni contraseñas a issues, fixtures o logs.

## Configuración y seguridad

- No se leyó valor alguno de secrets.
- Confirmar que production y preview tienen secretos independientes y no comparten DB ni credenciales de PSP.
- Preview del proyecto Web reportó `ENABLE_JORDAN_PAYMENTS=true`; aislarlo con entornos y credenciales TEST antes de permitir pruebas de checkout.
- Verificar `GUEST_TOKEN_SECRET` strong/random, distinto por entorno, en Web y Doctors. Configuración presente no prueba valor fuerte ni runtime efectivo.
- Fijar límites de IP/dispositivo para recuperación Web; registrar métricas agregadas anti-abuso.
- Rate limits y tokens siempre sin logs/telemetría; tabla de recuperación tiene solo digest.

## Dependencias externas bloqueantes

1. TEST MLA con acción refund soportada o procedimiento de broker documentado y probado.
2. TEST MLB con refund y webhook verificados.
3. FCM QA con confirmación de entrega y caso no entregado.
4. Cloudflare Calls/SFU QA de extremo a extremo.
5. Farmalink/CUIR QA y documento AR real de prueba.
6. Memed/ICP-Brasil QA y documento BR real de prueba.
7. Responsable técnico por API/DB, infraestructura, Android, financiero y proveedores.
