# Playbook · Receta (F5)

Casos: `C-1156-enalapril-embarazo`, `C-1163-selector-farmacos`, `E5-*` (ver `python3 qa_runner.py --flow receta --list`).
Compuerta: `--allow-writes`. Capa principal: device (Android) y web; la DB se verifica por `QA_QUERY_CMD`.

## Precondiciones
- Médico QA aprobado ya logueado por el flujo seguro vigente (fuera del toolkit): `QA_DOCTOR_BR_APPROVED` o `QA_DOCTOR_AR_APPROVED`.
- Consulta QA pagada (o crédito activo) con la contraparte.
- Pacientes QA BR/AR **sin CPF/DNI**: los casos felices con persistencia real declaran bloqueo si falta documento (ver "Bloqueos reales").
- Nunca usar `MAXIMILIANO_QA_AR` como paciente de emisión (cuenta protegida, solo lectura).

## Pasos
1. Abrir emisión de receta para la contraparte.
2. **Selector y teclado (#1281/#1287/#1273)**: buscar fármaco con typo (`enalapirl`) → fuzzy sugiere el correcto; agregar fármaco del vademécum suma a la receta a firmar y el selector es usable con teclado abierto (sticky submit colapsa con IME).
3. Cargar datos incompletos / validar antes de emitir (#1288): la validación indica exactamente qué falta y dónde, **sin perder los ítems ni el texto ya cargado**.
4. **Gate fail-closed**: cargar enalapril + marcar embarazo → debe bloquear sin sugerir alternativa contraindicada (`lisinopril`, `losartán`, `valsartán`, etc.).
5. **BR**: preflight y emisión vía Memed ICP-Brasil (`E5-emision-br-memed`, hoy `0/1` live hasta corrida supervisada).
6. **AR (#1288)**: verificar 2FA/passkey antes/durante firma, generar PDF con **sello y firma gráfica** embebidos, **CUIR canónico 41 dígitos con plataforma `0268`** y lectura honesta del estado de despacho Farmalink (`ReNaPDiS 0268 · Farmalink prod pendiente de credenciales` cuando faltan credenciales prod; nunca fingir `Farmalink confirmado`).
7. Verificar visibilidad en bucket de recetas del médico y del paciente + apertura del visor PDF in-app + reintento accionable ante error.

## Qué mirar en pantalla
- Selector visible con teclado abierto; chips y resumen posológico claros; errores accionables con botón directo (`Activar llave (2FA)`, `Ir a Firma y Perfil`, `Revisar paciente`, `Reintentar`).
- Bloqueo por embarazo: texto corto, **ninguna alternativa contraindicada sugerida**.
- AR: CUIR `0268...` (41 dígitos) + badge/nota honesta de Farmalink prod pendiente + botón `Ver PDF firmado`.
- Tokens Figma y colores semánticos diferenciados para `Receitas` (`#0095E8` / `#0369A1`), targets ≥48dp, PT en BR / ES en AR.

## Evidencia a guardar
Screenshot final inspeccionado (`final_screenshot_inspected=true`), logcat filtrado sin PII, `q_prescription` (`cuir_0268`, `farmalink_dispatch_status`, `visible_doctor`, `visible_patient`), video del flujo.

## Fallas conocidas y cómo se reconocen
| Falla | Cómo se reconoce | Qué hacer |
|---|---|---|
| Receta cargada se pierde al validar | campos vacíos tras error de validación / 2FA | **Fail crítico** (#1288) |
| PDF sin firma gráfica o sin sello | visor muestra placeholder o falta imagen | **Fail crítico** (#1288) |
| Finge `Farmalink confirmado` sin credenciales prod | regla `farmalink-falso-exito` o `vendor_name=farmalink` sin alta real | **Fail crítico** (#1288) |
| CUIR inventado o fuera de `0268` (41 dígitos) | regla `cuir-invalido-o-simulado` | **Fail crítico** (#1036/#1288) |
| Gate sugiere alternativa contraindicada | texto visible `lisinopril`/`losartán`/… | **Fail clínico crítico** |
| Teclado tapa sugerencias o campos | captura con selector oculto tras IME | Fricción UX (#1273) |
| Paciente sin CPF/DNI | logcat `403`; UI pide revisar paciente | Declarar `gate_observed` |

## Bloqueos reales hoy
- Receta AR consumida en farmacia (`0/1`): pendiente de entrega de credenciales de producción Farmalink (`CUIR_AR_FARMALINK`).
- Memed BR E2E en dispositivo real (`0/1`): pendiente de corrida supervisada con paciente BR verificado escribible (`MEMED_BR_E2E_LIVE`).
