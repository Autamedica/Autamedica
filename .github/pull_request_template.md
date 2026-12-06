## Qué cambia

<!-- 1 tarea = 1 branch = 1 PR. Sin mezclar fixes. Incluir referencia al issue si aplica (ej. Closes #123). -->

## Qué caso QA2 corrige

<!-- Indicar ID exacto del caso QA2 (ej. TC-P01, QA2-xxx) o "N/A — gobernanza/mantenimiento" con justificación. -->

## Evidencia

<!-- Capturas, salida de GitHub Actions, logs verificables o consultas SELECT. Un caso sin evidencia = NO DEMOSTRADO. -->

## Riesgos

<!-- Impacto en producción, migraciones, permisos, RLS, integraciones (Farmalink/Memed/Pagos) y plan de rollback. -->

## Cómo probar

<!-- Pasos reproducibles y checks de GitHub Actions que validan el cambio. -->

## Checklist obligatorio

- [ ] 1 tarea acotada (sin mezclar fixes).
- [ ] Branch con prefijo válido (`fix/`, `feat/`, `chore/`, `docs/`, `qa/`, `claude/`, `codex/`).
- [ ] Título cumple `tipo(área): resultado concreto` y etiqueta `priority:P0`..`P3` asignada.
- [ ] Sin secretos, tokens, P12, `.env` ni credenciales.
- [ ] Sin escrituras en Supabase prod ni cambios de switches/secretos/Farmalink/Memed en prod.
- [ ] Todos los checks obligatorios de GitHub Actions en verde (si CI falla, corregir en este mismo PR antes de mergear).
