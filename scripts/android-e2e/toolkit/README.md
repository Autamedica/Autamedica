# Toolkit QA AutaMedica (v3 — Matriz Viva)

Herramientas de QA para AutaMedica (Android + Web + API + DB). **Por defecto no ejecuta QA ni toca el teléfono**: todo es dry-run (`0/N` live) salvo `--live` explícito con sus compuertas de seguridad.

## Comandos (rutas relativas al repo)

Plan dry-run completo (matriz v3 + denominador, sin teléfono):

```bash
python3 scripts/android-e2e/toolkit/qa_runner.py --app-version 1.2.59+69 --main-sha "$(git rev-parse --short HEAD)"
```

Validar integridad de `matrix.json`:

```bash
python3 scripts/android-e2e/toolkit/qa_runner.py --validate
```

Listar flujos y casos:

```bash
python3 scripts/android-e2e/toolkit/qa_runner.py --list
```

Dry-run de un flujo o caso puntual:

```bash
python3 scripts/android-e2e/toolkit/qa_runner.py --flow receta
python3 scripts/android-e2e/toolkit/qa_runner.py --case E5-receta-1288-punta-a-punta-ar
```

Snapshot read-only en vivo (requiere teléfono autorizado y puente externo):

```bash
python3 scripts/android-e2e/toolkit/qa_runner.py --live --app-version 1.2.59+69 --main-sha "$(git rev-parse --short HEAD)"
```

Corrida live supervisada (requiere flags de compuerta, operador interactivo e inspección obligatoria del screenshot final):

```bash
python3 scripts/android-e2e/toolkit/qa_runner.py --live --run --flow receta --allow-writes --qa-account QA_DOCTOR_AR_APPROVED --app-version 1.2.59+69 --main-sha "$(git rev-parse --short HEAD)"
```

## Reglas de QA

1. Solo cuentas QA declaradas en `matrix.json`; nunca pacientes/médicos reales ni escrituras sobre `MAXIMILIANO_QA_AR`.
2. Estados válidos únicamente: `PASS`, `FAIL`, `WARN`, `BLOCKED`, `NOT_TESTED`.
3. Sin screenshot final inspeccionado (`final_screenshot_inspected=true`) ningún caso live puede cerrar en `PASS` (degrada a `WARN`).
4. Preferir selectores estables (`resource_id`, `content_desc`, `test_tag`) y marcar WebViews con `0` labels accesibles (`webview-sin-labels`).
5. Verificar diferenciación semántica de colores y tokens Motion (no todo azul, targets ≥48dp, sin texto defensivo).
6. **Merge ≠ APTO:** la suite dry-run verde en GitHub Actions valida los scripts; el estado live permanece `0/N` hasta la corrida supervisada en dispositivo real.
