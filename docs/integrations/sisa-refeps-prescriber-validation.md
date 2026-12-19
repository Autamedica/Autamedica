# SISA / REFEPS — validación de profesionales

**Código de la rama de #1120, 19-12-2026.** El flujo administrativo resuelve el identificador REFEPS a partir de la matrícula y los datos existentes de la ficha, y luego consulta el Bus/FHIR autenticado. La habilitación exige una respuesta oficial explícita.

## Implementación disponible

- `apps/web/src/pages/api/admin/doctors/license-verify-live.ts` efectúa la consulta administrativa por backend, con controles de acceso, auditoría y persistencia opcional.
- `packages/prescriptions/src/infrastructure/adapters/RefepsApiValidator.ts` implementa acceso al **Bus de Interoperabilidad del Ministerio de Salud**, autenticación OAuth por client assertion y consulta FHIR `Practitioner` para validación del profesional.
- `packages/prescriptions/src/infrastructure/adapters/LocalRefepsValidator.ts` permite contraste con datos internos cuando el servicio externo no está disponible. **Esta verificación local NO acredita por sí sola una consulta oficial SISA/REFEPS.**
- La ruta registra el estado en `profiles.sss_validation_status`, la fecha de control `profiles.sss_last_checked_at` y, cuando el servicio retorna un identificador, `doctors.refeps_id`.
- La guarda común conserva el requisito de estado profesional `valid` o excepción autorizada `exempt`, la matrícula activa coincidente y las demás condiciones de emisión. Un bloqueo ReFePS prevalece sobre ambos estados. Los controles específicos de cada proveedor siguen vigentes.

## Verificación administrativa por matrícula

El operador ingresa la matrícula y pulsa «Solo Verificar» o «Verificar y Autoguardar». No debe obtener ni cargar previamente el código federal REFEPS.

1. El formulario envía el número y jurisdicción que están escritos, incluidos cambios aún sin guardar.
2. El backend autorizado lee el nombre y apellido existentes de la ficha.
3. `RefepsPublicDirectory.ts` solicita el formulario público oficial y envía su consulta por matrícula con los campos anónimos `form_build_id` y `form_id`.
4. Extrae mediante `JSON.parse` los datos de `Drupal.settings.refepsProfesionales.allItems`; nunca ejecuta JavaScript recibido. Contrasta profesión médica, número, jurisdicción y nombre, y exige un identificador federal único.
5. El adaptador consulta ese identificador en el Bus/FHIR autenticado y exige coincidencia de identidad, matrícula, emisor, código médico y habilitación explícita.
6. «Solo Verificar» carga el resultado en la ficha sin escribir en la base. «Verificar y Autoguardar» guarda el identificador descubierto y la matrícula normalizada junto con el resultado oficial. El rol de acceso no se modifica.

Se admiten prefijos MN/MP y matrículas provinciales compuestas, por ejemplo `31796/6`; el sufijo no se convierte en otro número. Si los datos son ambiguos o el nombre no coincide, se solicita revisar esos campos de la ficha, sin seleccionar automáticamente al primer profesional.

Durante la consulta se bloquean selección, edición, cierre, guardado y baja para impedir que una respuesta tardía sobrescriba otra ficha. El descubrimiento público tiene un plazo total de 15 segundos; el proxy dispone de 50 segundos para descubrimiento y consulta autenticada.

Las peticiones del directorio usan `redirect: 'manual'`: Workers rechaza el modo `error` antes de enviar la petición, aunque Node lo acepta. Se rechazan todas las respuestas no exitosas, incluidas las redirecciones, sin seguir `Location` ni reenviar credenciales. Una prueba local de Node no sustituye la comprobación del mismo módulo en el runtime de Cloudflare.

La estructura del formulario público es una dependencia externa. Una indisponibilidad o cambio de formato produce un error sin aprobar desde datos locales. La evidencia de habilitación procede del Bus/FHIR, no del descubrimiento.

Fuente pública y contrato observado:
- https://www.argentina.gob.ar/salud/buscador-nacional-de-profesionales-de-la-salud
- https://www.argentina.gob.ar/profiles/argentinagobar/modules/argentinagobar/argentinagobar_formularios/js/REFEPS/loadDetail.js

## Revisión periódica de emisores argentinos · Ref #1120

**Pendiente de autorización y despliegue.** La migración `20261219142000_monthly_refeps_checks.sql` crea el historial privado y las funciones. No carga resultados históricos ni programa ejecuciones.

- El worker `autamedica-newsletter` reutiliza su cron por minuto. Solo con `REFEPS_MONTHLY_ENABLED=true` llama cada diez minutos a `POST /api/admin/process-refeps-checks` en el portal canónico. Usa el mismo `x-trigger-key` que los trabajos de correo. Comprobar la correspondencia con `CRON_SECRET` o, si falta, `TRIGGER_KEY` del servidor sin imprimir valores.
- Cada lote toma hasta cinco médicos activos con perfil emisor activo, país de atención AR y matrícula MN o MP, incluso si tenían un bloqueo anterior. Con identificador federal de 12 dígitos consulta directamente el Bus y contrasta el titular. Si falta, hace el descubrimiento oficial por matrícula y nombre. El directorio y el Bus conservan sus límites de 15 segundos y 10 segundos por petición autenticada, respectivamente.
- Cada intento persistido deja fecha UTC, origen, fuente consultada, resultado, motivo acotado, vigencia y próxima consulta en `app_private.doctor_refeps_checks`. «Solo Verificar» sigue siendo una vista previa sin escrituras. Al autoguardar, la decisión del registro se conserva separada de la aprobación administrativa y de RENAPER.
- Un resultado válido se renueva a los 27 días, antes de un mes calendario o antes si vence la matrícula. El fin de `qualification.period` limita la emisión aunque el próximo lote se demore. Una fecha sin hora incluye el último día argentino. La antigüedad de una consulta por sí sola no demuestra vencimiento.
- Una respuesta oficial negativa bloquea receta, certificado y orden. El Bus puede informar inhabilitación sin distinguir suspensión de revocación. Ambas generan el mismo bloqueo y una notificación urgente en el portal a `admin` y `platform_admin`. Al cargar la lista de Médicos, «Revisar matrículas» filtra las fichas bloqueadas. Para regularizar, actualizar la ficha en Administración → Médicos y usar «Verificar y Autoguardar». Una respuesta activa posterior levanta solo el bloqueo ReFePS.
- Un error técnico, una identidad ambigua o una respuesta sin habilitación explícita se registra por separado y se reintenta a las seis horas. Conserva la última decisión concluyente. La tarea no aprueba perfiles ni cambia roles. Los resultados de lotes concurrentes sobre una ficha ya modificada se descartan.
- La guarda compartida `can_issue_doctor_document` cubre las rutas Web, Edge y RLS. La base vuelve a comprobar la decisión al emitir con privilegios de servidor. Se preservan los documentos ya emitidos.

### Evidencia agregada para Farmalink

Con acceso de servidor, consultar el mes UTC. Se puede pasar el primer día de otro mes como parámetro de tipo `date`.

```sql
SELECT reviewed, valid, irregular, errors, attempts
FROM public.refeps_monthly_report();
```

Exportar solo mes, fuente y totales. Se cuenta el último intento programado de cada médico dentro del mes. Así, revisados = válidos + irregulares + errores. Los reintentos incrementan `attempts` y el historial conserva los errores previos. Una consulta administrativa no suma al denominador del job.

### Activación con autorización de Eduardo

1. En QA aislado, verificar emisión argentina válida, rechazo de receta y certificado con matrícula irregular, alerta en el portal y continuidad de cada decisión tras un timeout. Comprobar el mensaje en dispositivo y la recuperación mediante nueva verificación oficial.
2. Con autorización separada, aplicar la migración en qx junto al despliegue de Web, Edge y worker. Mantener la programación deshabilitada hasta comprobar la conexión oficial y la autenticación del job.
3. Activar `REFEPS_MONTHLY_ENABLED=true` únicamente en el worker autorizado. Verificar el informe y los reintentos. Desactivar la variable detiene los lotes y conserva las decisiones.

## Evidencia no nominativa de producción (consulta read-only de 27-10-2026)

- 14 perfiles profesionales con `doctors.refeps_id` informado.
- 26 perfiles con estado `sss_validation_status = valid`; 9 de ellos poseen fecha registrada de comprobación.
- Última comprobación histórica registrada en esos perfiles: 08-10-2026 (UTC).

Estas cifras muestran registros operativos e históricos. **No constituyen una prueba directa de conectividad en vivo con SISA el 27-10-2026** ni confirman que los 26 perfiles se validaron por fuente nacional; también existen vías internas de validación. Para acreditar una emisión concreta, registrar fuente `national_refeps_api`, fecha, matrícula y estado activo en el flujo clínico.

## Diferencia entre Bus/FHIR y WS020

La implementación actual utiliza el Bus/FHIR de SISA. El servicio **WS020** (consulta nominal REST/SOAP) descrito en la documentación anterior representa **otra interfaz posible**, y la documentación existente no acredita que esa modalidad específica esté integrada. Esto **no implica** que la integración SISA que ya opera por Bus/FHIR esté pendiente.

Antes de declarar equivalencia normativa entre canales, confirmar los requisitos que efectivamente exige la autoridad y conservar la evidencia de consulta para la habilitación de cada médico.

## Seguridad operativa

- Las credenciales del Bus se leen exclusivamente del runtime de servidor. No publicarlas en el repositorio, archivos de cliente, logs, propuestas ni PDF.
- La ruta administrativa debe distinguir validación `national_refeps_api`, validación `local_database_fallback` y datos de prueba.
- `RefepsApiValidator.ts` rechaza credenciales ausentes y no aprueba mediante `offline_mock` ni fallback local. La matrícula sin identificador dispara descubrimiento oficial, no una aprobación sin consulta.
- Los códigos se interpretan dentro de su namespace: los catálogos históricos usan código médico `1`; el sistema actual `http://fhir.msal.gob.ar/CodeSystem/profesionesREFEPSCS` observado usa `35`. No transferir códigos numéricos entre catálogos.
- Registrar fuentes y errores sanitizados para poder demostrar a una institución cómo se comprobó la habilitación profesional.

## Criterio de entrega hospitalaria

Para el Hospital Regional Río Gallegos, documentar y probar que cada médico prescriptor posee matrícula habilitante en la jurisdicción aplicable y que su verificación es atribuible a SISA/REFEPS. La operación general de SISA no sustituye esa comprobación individual ni la firma que corresponda a la modalidad documental: firma electrónica para receta electrónica; firma digital y sello de competencia para receta digital. No convertir la firma digital en requisito universal de toda prescripción.

## Referencias

- Código de la API administrativa: `apps/web/src/pages/api/admin/doctors/license-verify-live.ts`
- Adaptador SISA/FHIR: `packages/prescriptions/src/infrastructure/adapters/RefepsApiValidator.ts`
- Validador local: `packages/prescriptions/src/infrastructure/adapters/LocalRefepsValidator.ts`

