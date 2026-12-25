# AutaMedica Android E2E Quality Contract & QA Toolkit

Este directorio contiene el contrato de calidad Android E2E (`qa_contract.py`), el toolkit versionado actualizado a la app vigente (`toolkit/`) y los tests automáticos ejecutados por GitHub Actions (`.github/workflows/android-e2e-quality-contract.yml`).

## Reglas operativas

- **Dry-run por defecto:** `python3 scripts/android-e2e/toolkit/qa_runner.py` genera el plan y el reporte con denominador real (`0/N` ejecutados en vivo) sin tocar teléfono, ADB, login, pagos, guardia ni producción.
- **Live solo supervisado:** ejecutar contra dispositivo requiere `--live --run` más las compuertas explícitas (`--allow-writes`, `--allow-payment`, `--supervised` con frase fechada de Eduardo).
- **Mergeado ≠ APTO:** ningún merge de PR ni corrida dry-run equivale a `APTO`. `APTO` requiere corrida live supervisada con evidencia completa y screenshot final inspeccionado (`final_screenshot_inspected=true`).
- **Validación en CI:** prohibido compilar o correr la suite en el teléfono; validar siempre vía GitHub Actions (`python -m unittest discover -s scripts/android-e2e -p "test_*.py" -v`).
- **Cero PII / secretos:** toda salida pasa por `redact_text`, `redact_payload` y `redact_screenshot`.

## Estructura

- `qa_contract.py` — contrato compartido de aserciones, estados (`PASS`, `FAIL`, `WARN`, `BLOCKED`, `NOT_TESTED`), redacción PII y contexto de corrida.
- `test_qa_contract.py` — tests del contrato base, i18n/copys por rol y privacidad.
- `test_qa_toolkit.py` — tests en seco del toolkit v3 (`matrix.json`, `qa_runner.py`, compuertas, selectores de accesibilidad, WebView 0-labels, inspección obligatoria de screenshot final, fricción UI/Motion/semántica y redacción PII).
- `toolkit/matrix.json` — matriz QA v3 (8 flujos, 9 cuentas QA sin credenciales, cobertura actualizada al estado actual de la app).
- `toolkit/qa_runner.py` — runner modular con soporte para `--app-version`, `--main-sha`, `--qa-account`, `--layer`, selectores de accesibilidad/test IDs y fricción semántica/Motion.
- `toolkit/playbooks/` — 8 playbooks operativos (`receta.md`, `certificado.md`, `examenes.md`, `pago-admin.md`, `pago-credito.md`, `dispatch-escalera.md`, `vademecum.md`, `videollamada.md`).
