# Playbook · Dispatch Escalera 2/5/10 y Cancelación (F2)

Casos: `E2-dispatch-escalera-2-5-10`, `E2-cancelar-consulta-perfil-1267`, `C-1115-cola-espera`.
Compuertas: `--supervised` (frase `APROBADO-EDUARDO-AAAAMMDD`) + `--allow-writes` para dispatch/guardia en vivo.

## Reglas duras
- **Nunca** activar guardia/plantão fuera de una corrida supervisada aprobada por Eduardo.
- El teardown exige confirmar guardia inactiva (`q_guard_state.active=false`) incluso si el flujo aborta.

## Alcance
1. **Presencia médica viva y escalera 2/5/10 min (`E2-dispatch-escalera-2-5-10`)**:
   - Médico QA aprobado en guardia con heartbeat vivo (`LiveMedicalPresenceRadar`).
   - Paciente QA dispara solicitud: observar progresión de avisos/re-ofertas en escalera **2 min → 5 min → 10 min** (o ventana acelerada QA) con posición/espera numérica real (nunca `"A confirmar"` / `"Sem estimativa"`).
   - Al **cancelar** la solicitud antes de aceptación: debe cortar la escalera inmediatamente, no quedar médico bloqueado ni notificación fantasma, y el crédito/pago consumido debe liberarse **exactamente una vez**.
2. **Cancelar consulta y perfil sin errores espurios (`E2-cancelar-consulta-perfil-1267`, PR #1267)**:
   - En web/app, cancelar una consulta no debe retornar HTTP `500`.
   - Navegar al perfil del paciente/médico no debe disparar `429` espurios en consola/red.

## Evidencia a guardar
Screenshots finales inspeccionados, video del flujo (`flow-F2-busqueda-guardia-agenda.mp4`), logcat filtrado, `q_dispatch_escalation`, `q_credit_ledger` y `q_guard_state`.

## Fallas conocidas y cómo se reconocen
| Falla | Cómo se reconoce | Qué hacer |
|---|---|---|
| Escalera continúa tras cancelar | nueva oferta después de `cancelled_at` | **Fail crítico** |
| Crédito no se libera o se libera doble | `released_count != 1` en `q_credit_ledger` | Fail de consistencia |
| Cola sin número real | `"A confirmar"` o `"Sem estimativa"` visible | Fail (#1115) |
| Cancelar consulta da HTTP 500 o perfil da 429 | logcat/red con `500` o `429` | Fail (#1267) |
| Guardia queda activa en teardown | `q_guard_state.active=true` | Desactivar manual y reportar ALERTA |
