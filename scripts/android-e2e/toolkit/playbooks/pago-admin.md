# Playbook · Pago de consulta + aceptación vía admin (F3)

Casos: `E3-pago-br`, `E3-pago-ar`, `E3-pago-cancelado-br`, `E3-pago-medico-pendiente`, `E3-admin-acepta-pago-br`, `E3-admin-acepta-pago-ar`.
Ver también: `playbooks/pago-credito.md` (Bricks 3 superficies Android + guardia web, crédito sin repagar, moneda AR/BR y tarifas ARS 38.000 / 15.000).
Compuertas: `--allow-payment` + `--allow-writes`; frases `PAGO-QA` (sesión) y `ADMIN-OK` (cada aceptación).

## Reglas
- Solo entre cuentas QA de la matriz, **monto de prueba**. Si el flujo pide un dato financiero real de Eduardo, el runner **para**: es una compuerta manual (`secret`).
- El runner **nunca** abre el panel admin, nunca ingresa credenciales ni datos de tarjeta, y **no captura pantalla ni cuadros de video** durante el paso `secret`.
- Monedas y referencias vigentes: AR en `ARS` (referencia guardia/consulta `38.000`, honorario `15.000` salvo tarifa de prueba QA autorizada); BR en `BRL`. Distinguir **Bricks embebido** vs **Checkout Pro**.

## Precondiciones
- Consulta QA creada entre paciente QA y médico QA aprobado; paciente logueado por el flujo seguro.
- Gateway en el modo acordado con Eduardo; el medio de pago lo pone Eduardo.
- Sesión admin propia de Eduardo, abierta aparte (`operators.ADMIN_SESSION`).

## Pasos
1. Paciente llega a la pantalla de pago (moneda `ARS`/`BRL` y modo Bricks vs Checkout Pro verificados).
2. **Compuerta manual**: Eduardo ingresa el medio de pago. Runner en pausa, sin captura.
3. El runner espera hasta 90 s el estado "pago aprobado/aprovado". Si aparece → el gateway cerró solo; `E3-admin-acepta-pago-*` queda `BLOCKED` ("no ejercitada") y **no se simula**.
4. Si no cierra → **aceptación admin** (`E3-admin-acepta-pago-*`).

### Aceptación admin: qué pantalla / endpoint
- Pantalla: `matrix.json → admin_payment.screen_hint` (Panel admin → Pagos/Pagamentos → pendientes de conciliación).
- **ANTES** (confirmar cada uno): pertenece a una cuenta QA · monto de prueba ≤ tope · estado pendiente (`q_payment_status.settled=false`, `amount_is_test=true`).
- **Acción manual**: aceptar el pago en admin. Tipear `ADMIN-OK`; informar monto de prueba y últimos 4–6 caracteres del id de pago.
- **DESPUÉS**: `q_payment_status` → `settled=true`, `settled_by=admin`; la app del paciente avanza sola; wallet/notificación generadas (F8) y crédito sin duplicación.

## Qué mirar en pantalla
Moneda correcta por país (`ARS` / `BRL`), distinción clara Bricks vs Checkout Pro, un solo CTA primario, sin disclaimers defensivos; al cancelar vuelve a un estado claro sin cobro ni bloqueo.

## Evidencia a guardar
Screenshots finales inspeccionados (sin datos de tarjeta), video sin cuadros del paso secreto, `q_payment_status` antes/después, captura del panel admin (opcional, sin credenciales).

## Fallas conocidas y cómo se reconocen
| Falla | Cómo se reconoce | Qué hacer |
|---|---|---|
| Moneda mezclada (`BRL` en AR o `ARS` en BR) | regex moneda contraria en pantalla | Fail (#1272/#1298) |
| Gateway no cierra solo | `wait_observe` vence 90 s sin "aprobado"; `settled=false` | Camino admin |
| Monto no es de prueba | monto > tope / `amount_is_test=false` | **Parar. No aceptar.** `FAIL` |
| Doble aceptación/duplica crédito o wallet | 2 movimientos en `q_wallet` / `q_credit_ledger` | Fail de idempotencia |
| Pago de médico pendiente | existe pago para `QA_DOCTOR_PENDING_*` | Fail de seguridad |
