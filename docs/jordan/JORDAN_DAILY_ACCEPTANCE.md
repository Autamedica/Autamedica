# Jordan + Farmacia Express — Criterios diarios de aceptación

## Definition of Done para cada día

Un día se declara DONE solo cuando:
1. el código de alcance está integrado en `main` mediante PR revisado;
2. CI obligatoria terminó PASS sobre el SHA integrado;
3. migraciones aplicables están verificadas en entorno de destino;
4. prueba funcional demuestra el comportamiento corregido;
5. regresiones AR/BR relevantes pasan por separado;
6. controles de seguridad/RLS/ACL aplicables están verificados;
7. evidencia adjunta: run, artifact, logs redacted, IDs sintéticos o PSP;
8. todo pendiente tiene dueño, severidad y bloqueo/fecha objetivo.

No cuentan como DONE:
- PR abierto o mergeable.
- Código presente sin test.
- Migración creada pero no aplicada/verificada.
- Test mock como sustituto de proveedor real.
- Deploy exitoso de un SHA distinto del revisado.
- Pago aprobado por override manual como si fuera PSP.
- Documento DEMO o borrador como documento final firmado.
- Tarea programada sin ejecución y evidencia.

## Gate de Día 1

Día 1 entrega los siguientes 7 archivos:
- `JORDAN_PRODUCT_RULES.md`
- `JORDAN_BASELINE.md`
- `JORDAN_TECHNICAL_INVENTORY.md`
- `JORDAN_TEST_MATRIX.md`
- `JORDAN_QA_ENVIRONMENT.md`
- `JORDAN_DAILY_ACCEPTANCE.md`
- `JORDAN_RISK_REGISTER.md`

Día 1 permanece BLOCKED hasta:
- línea base SHA/deploy verificada y divergencia de release resuelta/documentada;
- staging recuperado o DB de QA alternativa que refleje esquema actual;
- disponibilidad: un predicado común matcher/capacity/claim que implemente heartbeat O FCM;
- preflight de capacidad idéntico en API para QR y directa;
- revisión de RPC SECURITY DEFINER/ACL legacy y capacidad;
- estrategia de refund AR acreditada;
- rate limit y no enumeration para recuperación Web;
- dueños de ejecución y dependencias externas asignados.

## Criterios especiales del plan de 12 días

| Día | Aceptación |
|---|---|
| 1 | Línea base, inventario, matriz, entornos, riesgos y dueños |
| 2 | País y médico elegible; opt-in de especialista explícito |
| 3 | Matcher/capacidad/claim unificados y pruebas de los estados |
| 4 | QR/referral registrado; preflight servidor idéntico QR/directa antes de crear pago |
| 5 | Máquina de estados pagos, expiración, webhook tardío/duplicado y reconciliación |
| 6 | Refund proveedor AR/BR, idempotencia, respuesta y reversión contable probados |
| 7 | Honorarios, comisiones, costes y neto conciliados por ID de operación |
| 8 | Recuperación Web/Android segura, rate limit, expiración y revocación |
| 9 | E2E AR + documento Farmalink final; E2E BR + documento Memed final |
| 10 | Regresiones completas sobre Web/Android y separación AR/BR |
| 11 | Habilitación controlada solo tras aprobación formal y rollback probado |
| 12 | Reserva por dependencias/regresión; no se usa para declarar pruebas inexistentes como PASS |

No cambia la estimación: 10–12 días hábiles como objetivo, no garantía.
