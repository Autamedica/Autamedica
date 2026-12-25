# Playbook · Videollamada (F4)

Casos: `E4-entrada-*`, `E4-audio-video-br`, `E4-cierre-*`, `E4-no-show-br`, `E4-sala-medico-pendiente`.
Compuertas: `--supervised` (frase `APROBADO-EDUARDO-AAAAMMDD` tipeada en la sesión) + `--allow-writes`.

## Precondiciones
- **Eduardo aprobó esta corrida supervisada en esta sesión.** Sin TTY o sin la frase, los casos quedan `BLOCKED`.
- Consulta QA pagada o cubierta por crédito activo (F3 `PASS`, o aceptada por admin).
- Dos superficies: médico en Android y paciente en web/segundo dispositivo. Adjuntar captura de la contraparte cuando el runner la pida.
- Plantão/guardia del médico: se activa solo dentro del caso y el runner exige confirmar que quedó **inactivo** (también en teardown si la corrida se corta).

## Pasos
1. Médico entra a la sala; paciente entra desde la contraparte (verificar rail vertical / controles clínicos en curso #1258 si aplica).
2. Confirmar video local/remoto y audio en ambos sentidos; probar mute y cámara off/on.
3. Médico cierra la consulta; paciente ve el cierre.
4. No-show: paciente no entra; esperar el estado de no-show (hasta 300 s).
5. Verificar plantão/guardia inactivo y consumo único de crédito/pago.

## Qué mirar en pantalla
- Controles ≥48dp y con estado real (mute/cámara reflejan lo que escucha la contraparte).
- Cierre claro con un CTA primario; botón de colgar rojo diferenciado; backdrop neutro negro en video (sin navy); textos cortos PT/ES; sin disclaimers defensivos.
- Sin pantalla negra inesperada, sin error crudo (`Exception`, `null`).

## Evidencia a guardar
Screenshots finales inspeccionados por paso, video del flujo (`flow-F4-videollamada.mp4`), logcat (WebRTC/Camera), `q_consultation_state` (`started`, `ended`, `no_show`), captura de la contraparte (manual).

## Fallas conocidas y cómo se reconocen
| Falla | Cómo se reconoce | Qué hacer |
|---|---|---|
| Pantalla negra / sin video remoto | sin video; logcat `ICE ... failed` | Fail; guardar logcat |
| Audio unidireccional | contraparte no oye | Fail con nota de contraparte |
| Cámara/mic denegados | logcat `CameraAccessException` / permiso | `BLOCKED` (permiso OS) |
| Sala no cierra / queda "en curso" | `status` ≠ completed en DB | Fail de estado final |
| Médico pendiente abre sala | sin bloqueo | Fail de seguridad crítico |
| Plantão queda activo | teardown/DB `active=true` | Desactivar a mano; reportar ALERTA y exit 3 |
