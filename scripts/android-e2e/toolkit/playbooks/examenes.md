# Playbook · Órdenes / exámenes (F6)

Casos: `E6-ordenes-br`, `E6-ordenes-ar`, `E6-ordenes-doble-factor-1289`, `E6-bucket-paciente-*`.
Compuerta: `--allow-writes`.

## Precondiciones
Igual que certificado: médico QA aprobado logueado, consulta o vínculo activo, paciente QA (sin CPF/DNI → se declara el gate).

## Pasos
1. **#1289 (Pre-flight 2FA)**: al abrir `CreateMedicalOrderScreen`, verificar si la app detecta el estado de doble factor/passkey **antes** de perder tiempo cargando la orden.
   - Si falta 2FA o fue revocado: mostrar tarjeta de guía (`OrderTwoFactorSetupCard`) con CTA `Activar doble factor` (Custom Tab `/auth/2fa`) y `Ya lo activé, verificar`, conservando lo que ya se escribió al volver (`RefreshTwoFactorOnReturn`).
2. Cargar **2 estudios**, diagnóstico y emitir la orden médica.
3. Verificar la orden en el lado médico (ambos estudios listados, PDF accesible, color semántico violeta `OrdersVivid`).
4. Paciente QA: verificar la orden en su bucket de **órdenes / exámenes**.

## Qué mirar en pantalla
- Detección temprana de 2FA sin callejón; regreso a la pantalla conserva estudios y diagnóstico cargados.
- Ambos estudios visibles; bucket correcto; teclado no tapa buscador de estudios; textos cortos PT/ES.

## Evidencia a guardar
Screenshots finales inspeccionados (médico + tarjeta 2FA si aplica + paciente), `q_document_bucket` (`kind=exam_order`, `visible_doctor`, `visible_patient`), logcat.

## Fallas conocidas y cómo se reconocen
| Falla | Cómo se reconoce | Qué hacer |
|---|---|---|
| No detecta falta de 2FA antes de cargar (#1289) | falla recién al enviar y borra estudios cargados | Fail |
| Falta un estudio en la orden | solo 1 de 2 en pantalla/DB | Fail |
| Orden en bucket de recetas/certificados | UI del paciente | Fail |
| Paciente no la ve | `visible_patient=false` | Fail |
| Médico pendiente emite | `count>0` | Fail de seguridad (`E6-pendiente-no-emite`) |
