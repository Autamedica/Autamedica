# Playbook · Certificado / atestado (F6)

Casos: `E6-certificado-br`, `E6-certificado-ar`, `E6-certificado-android-1286-ambos-lados`, `E6-bucket-paciente-*`, `E6-pendiente-no-emite`.
Compuerta: `--allow-writes`.

## Precondiciones
- Médico QA aprobado logueado (flujo seguro); consulta QA finalizada o vínculo clínico activo.
- Paciente QA sin CPF/DNI: el runner **declara** si la emisión procede o bloquea; no lo da por hecho.

## Pasos
1. Abrir creación de certificado (`CreateCertificateScreen`).
2. **#1286**: modificar fecha de inicio o días de reposo y verificar recálculo coherente de fecha de fin + validación estricta de duración (rechazar 0 o fuera de rango sin perder lo cargado).
3. Emitir certificado al paciente QA (AR con firma/sello en PDF; BR vía Memed).
4. Ver el certificado emitido en el historial del médico (título, días/fechas, acceso a PDF).
5. Loguear al paciente QA y confirmar visibilidad en su bucket de **certificados / atestados** (ambos lados, mismo estado y fechas).
6. `E6-pendiente-no-emite`: médico pendiente intenta emitir → bloqueado.

## Qué mirar en pantalla
- Recálculo inmediato y consistente entre `start_date`, `days_of_rest` y `end_date`.
- Color semántico verde de certificados (`CertificateVivid` / `CertificateTint`) distinto del azul de recetas y violeta de órdenes; Motion fluido respetando animación reducida.
- Documento visible tanto para el médico como para el paciente en el bucket correcto; textos cortos PT (BR) / ES (AR).

## Evidencia a guardar
Screenshots finales inspeccionados (médico y paciente), `q_document_bucket` (`kind=certificate`, `visible_doctor=true`, `visible_patient=true`), logcat filtrado.

## Fallas conocidas y cómo se reconocen
| Falla | Cómo se reconoce | Qué hacer |
|---|---|---|
| Reposo/fechas inconsistentes (#1286) | `end_date != start_date + days_of_rest` o acepta días inválidos | Fail |
| Emitido pero invisible al paciente | `visible_patient=false` o ausente en UI | Fail |
| Bucket equivocado | certificado en "recetas"/"exámenes" | Fail |
| Emisión permitida a médico pendiente | `count>0` en `q_document_bucket` | Fail de seguridad crítico |
| Bloqueo por documento del paciente | 403 en logcat / pide CPF/DNI | Declarar `gate_observed` |
