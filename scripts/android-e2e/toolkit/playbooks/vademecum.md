# Playbook · Vademécum (F7)

Casos: `E7-validar-interacciones-br|ar`, `E7-historia-publica`, `E7-sin-etiqueta-pendiente`, `E7-medico-pendiente-no-valida`, `E7-paciente-no-valida`, `E7-vademecum-validador-android-1291`.
Compuerta: `--allow-writes`. Capas: **web** y **device (Android #1291)**.

## Precondiciones
- Médico QA **verificado** (`QA_DOCTOR_BR_APPROVED` / `QA_DOCTOR_AR_APPROVED`) logueado por el flujo seguro.
- Una entrada del vademécum con interacciones, sin validar (anotar cuál sin datos de pacientes reales).

## Pasos
1. **Web**: abrir la entrada con interacciones, validarla como médico verificado (`q_vademecum_entry.validated_by_verified=true`).
2. Abrir vista **pública** (sin login): verificar historia de validación visible y ausencia total de etiqueta `"validación pendiente / validação pendente"`.
3. **Android Validador (#1291 / PR #1303, en curso)**: abrir la nueva pantalla de validador en la app médico, verificar paridad de ranking, badges de estado semántico y flujo completo sin salir de Android.
4. Médico pendiente y paciente: confirmar que no pueden validar ni publicar.

## Qué mirar en pantalla
Una decisión por vez; historia pública con fecha y médico; paridad ranking/badge entre web y Android; colores semánticos diferenciados por severidad/estado; textos cortos PT/ES; sin disclaimers defensivos.

## Evidencia a guardar
Screenshots finales inspeccionados (web + Android), `q_vademecum_entry` (`validated`, `validated_by_verified`, `public_history`, `pending_label`).

## Fallas conocidas y cómo se reconocen
| Falla | Cómo se reconoce | Qué hacer |
|---|---|---|
| Etiqueta pendiente persiste | regla hard `text_none` o `pending_label=true` | Fail |
| Historia no pública | vista sin login vacía / `public_history=false` | Fail |
| Desalineación ranking/badge en Android #1291 | badge o score distinto al web | Fail (#1291) |
| Validación por médico no verificado o paciente | `validated_by_verified=false` o botón visible al paciente | Fail de seguridad |
