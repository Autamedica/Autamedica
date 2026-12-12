# Matriz obligatoria de cobertura QA

La fuente canónica y legible por máquina es [`matriz-cobertura.json`](./matriz-cobertura.json). Este archivo explica cómo leerla; no mantiene una segunda copia editable de sus estados.

## Estado del inventario inicial

**NO APTO.** El inventario de `origin/main` contiene suites automatizadas candidatas en varias áreas, pero sus nombres o existencia no demuestran que cubran el producto completo de actor, país, estado del actor, condición del sistema y resultado. No se encontró evidencia manual fechada en la matriz inicial. Las combinaciones permanecen marcadas como `brecha`, cada una con su motivo. No se atribuye cobertura por intuición.

La matriz expande las reglas de cada función sobre el producto cartesiano de sus ejes. El inventario inicial contiene 12 funciones × 5 actores × 2 países × 8 estados del actor × 4 estados del sistema × 3 resultados = **11.520 celdas**. Cada regla llena explícitamente las celdas que selecciona. El validador falla si queda una combinación sin regla, si dos reglas se pisan o si un estado carece de evidencia o motivo.

## Ejes obligatorios

| Eje | Valores versionados |
| --- | --- |
| Actor | paciente, médico, farmacia, admin, invitado anónimo |
| País | AR, BR |
| Estado del actor | completo, incompleto, sin verificar, suspendido, sin sello, sin firma, `care_country` nulo, cuenta fresca recién creada |
| Estado del sistema | externo caído, externo lento, red lenta, sesión expirada |
| Resultado | éxito completo, bloqueo accionable en idioma correcto, error registrado en Sentry y auditoría |

Los estados externos se aplican a la dependencia relevante de cada función (Farmalink, Memed, Mercado Pago o Supabase). Las combinaciones que realmente no correspondan se deben cambiar a `no_aplica` con una razón concreta; no se excluyen en silencio.

## Significado de cada celda

- `automatizado`: ruta del test y comando CI que ejerce la combinación.
- `manual`: referencia durable de evidencia con fecha ISO `AAAA-MM-DD`; la matriz debe guardar el enlace o ruta, no remitir al chat.
- `no_aplica`: motivo escrito, específico a la combinación.
- `brecha`: motivo de cobertura pendiente. Es un dato explícito y visible del inventario, no evidencia de QA ni estado apto.

El workflow `QA Coverage Matrix` valida estructura, ejes, cobertura total sin huecos ni solapamientos, referencias automatizadas y contratos de evidencia. `--require-apto` activa el cierre estricto y falla ante cualquier `brecha`. Conservar esa opción como puerta obligatoria para la declaración APTO.

## Inventario observado en `origin/main`

Los paths que siguen son **candidatos encontrados**, no pruebas que se hayan vuelto a ejecutar o cuya cobertura completa se certifique en PR 1. El estado por función y los motivos de brecha se mantienen únicamente en el JSON.

| Función | Candidatos automatizados observados |
| --- | --- |
| Registro/onboarding | `complete-onboarding.usecase.test.ts`, `DoctorsProfilePage.incomplete-profile.test.ts`, `profile-form.test.ts` |
| Guardia/despacho | `on-duty/{heartbeat,queue,toggle}.test.ts`, `test_dispatch_offer_concurrency.py` |
| WebRTC | `doctor-video-call-flow.spec.ts`, `telemedicine` session/service tests, `call-session.backend.test.ts` |
| Pagos/liquidación | broker Mercado Pago, gobernanza `MANUAL_OVERRIDE`, reconciliación, PIX y contabilidad médica |
| Receta AR | suites Farmalink, emisión, `scripts/qa/prescription-provider-e2e.mjs` y su runbook |
| Certificado AR | emisión, firma y verificación; endpoints de emisión y PDF |
| Receta BR/Memed | servicio y demo E2E Memed, handoff de atestado y workflow de demo |
| Vademécum | contratos de `ar-vademecum-clinical` y su función Supabase |
| Portales/observabilidad | tests de Sentry, redacción de URL y perfil incompleto |
| Seguridad | tests de acceso invitado, emisión y verificación de identidad; CI/RLS existente |
| Notificaciones | triggers, autorización push y clasificación de resultado FCM |
| Android | workflows Android CI/E2E y smoke E2E de proveedor de receta |

## Casos permanentes de regresión

- `CASE-ONBOARDING-BLANK-SCREEN-2026-12-11`: cuenta médica nueva con onboarding en pantalla blanca. El E2E debe usar una cuenta y datos sintéticos aislados; pasa solo si completa el onboarding o da el siguiente paso accionable y conserva lo ingresado.
- `CASE-FARMALINK-AR-1038-2026-12-10`: bloqueo AR de receta/certificado cuando Farmalink falla (issue [#1038](https://github.com/Autamedica/Autamedica/issues/1038)). La regresión usa fixture sintético y Farmalink simulado; pasa cuando concluye el contrato de contingencia, sin éxito falso ni error silencioso, con auditoría verificable y recepción en Sentry.

No guardar nombres, documentos, credenciales, tokens ni contenido clínico real en fixtures, logs, reportes o evidencia. La existencia de estos contratos en la matriz no significa que sus regresiones ya estén automatizadas: PR 1 los registra como brechas para que el cierre futuro no los pierda.

## Puerta APTO

- [ ] `--require-apto` termina en verde y todas las celdas tienen test, evidencia manual fechada o motivo de no aplicación.
- [ ] CI completo y E2E de cuenta fresca AR y BR verdes.
- [ ] Emisión AR con Farmalink caído simulada; auditoría de prueba poblada.
- [ ] Sentry recibe errores de prueba desde cada superficie crítica.
- [ ] Ningún flujo crítico depende de enterarse por WhatsApp.
- [ ] Eduardo autoriza APTO revisando esta matriz.
- [ ] La autorización de APTO no autoriza despliegue a producción; requiere decisión separada.
