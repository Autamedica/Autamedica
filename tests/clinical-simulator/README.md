# AutaMedica — Clinical Operations Simulator

Central de simulación clínica independiente que reproduce la operación completa de AutaMedica usando las interfaces, APIs y reglas de negocio reales — sin modificar el código clínico de producción.

## Arquitectura

```text
tests/clinical-simulator/
├── engine/         # Director (scenario-runner), actor-manager, event-coordinator, lifecycle-manager, safety-guard
├── actors/         # Actores independientes (patient Android/Web, doctor Android/Web, pharmacy, admin)
├── scenarios/      # 5 familias + Circuito Jordan (AR/BR, operación normal, recuperación, fallos, concurrencia k6)
├── android/        # Driver unificado: Maestro (CI/emulador) + Companion Bridge (dispositivo local) + dry-run
├── providers/      # Adaptadores Sandbox / WireMock / Read-Only para Farmalink, Memed, VIDaaS y MercadoPago
├── assertions/     # 10 controles clínicos automáticos + verificador read-only de Supabase
├── fixtures/       # Identidades sintéticas (DNI AR, CPF BR válido Mod-11) y configuración tipada
├── reports/        # Generador de informes por consulta (SIM-YYYY-NNNNNN) en JSON, Markdown y HTML
└── __tests__/      # Suite de pruebas unitarias y de contrato
```

## Guardrails Fail-Closed para Producción

Porque AutaMedica es una plataforma sanitaria, el simulador aplica reglas **fail-closed** antes de ejecutar cualquier escenario y antes de cada operación con efectos secundarios:

| Modo | Target permitido | Comportamiento |
| --- | --- | --- |
| `dry-run` | Todos | Cero escrituras de red; ejecuta orquestación, contención en memoria y los 10 controles clínicos. |
| `prod-readonly` *(default en producción)* | Producción / Staging / Local | Sólo sondas `SELECT` de Supabase y verificación pública `/api/verify/:cuir`. **Bloquea toda escritura.** |
| `prod-canary` | Producción *(opt-in explícito)* | Requiere `SIM_PROD_CANARY_CONFIRM=I_UNDERSTAND_PROD_CANARY_LIMITS`, `SIM_CANARY_ALLOWLIST_EMAILS` no vacía y tope estricto de **1 consulta**. Bloquea carga k6, inyección de fallos, creación masiva de cuentas y emisión live en proveedores regulatorios/pago. |
| `staging-full` / `local-full` | **Sólo** Staging o Local | Habilita las 5 familias completas incluyendo identidades sintéticas, WireMock y carga k6. **Rechazado automáticamente** si cualquier URL apunta a `autamedica.com` o al proyecto Supabase de producción (`qxjjrpksmwwrmubhvjew`). |

## Comandos Rápidos

```bash
# Listar escenarios disponibles
npx tsx tests/clinical-simulator/cli.ts --list

# Ejecutar Circuito Fase 1 (QR / Farmacia Express: Paciente Android <-> Médico Web) en dry-run
npx tsx tests/clinical-simulator/cli.ts --scenario jordan-circuit --country AR --mode dry-run
npx tsx tests/clinical-simulator/cli.ts --scenario jordan-circuit --country BR --mode dry-run

# Ejecutar con Companion Bridge local (Android físico / pantalla secundaria)
SIM_ANDROID_DRIVER=companion-bridge npx tsx tests/clinical-simulator/cli.ts --scenario jordan-circuit --country AR --mode dry-run

# Auditoría segura read-only contra producción (cero escrituras)
npx tsx tests/clinical-simulator/cli.ts --scenario prod-readonly-probe --env production --mode prod-readonly

# Ejecutar suite de pruebas unitarias y de contrato del simulador
npx vitest run --config tests/clinical-simulator/vitest.config.ts

# Carga de concurrencia k6 (SÓLO contra local o staging; bloqueado en producción)
k6 run -e SIM_WEB_URL=http://127.0.0.1:4321 tests/clinical-simulator/scenarios/concurrency/k6-clinical-load.js
```

## Controles Clínicos Automáticos

Cada ejecución evalúa automáticamente los 10 controles de integridad clínica bajo `scenario_id` (`SIM-YYYY-NNNNNN`) y `correlation_id`:

1. **Identidad**: cada documento pertenece al paciente correcto.
2. **Asignación**: una consulta no termina con dos médicos asignados.
3. **Pagos**: no hay doble cobro y la moneda coincide con la jurisdicción (`ARS`/`BRL`).
4. **Cola**: los pacientes no desaparecen por perder la sesión.
5. **Recetas**: un atestado nunca se clasifica ni persiste como receta.
6. **Firma**: un documento rechazado o sin firma nunca se registra como firmado ni verificable.
7. **Jurisdicción**: AR no utiliza reglas BR (Memed/VIDaaS/CPF/CRM) y viceversa (Farmalink/CUIR/DNI/MN).
8. **Historial**: Web y Android reflejan el mismo estado clínico y documental.
9. **Farmacia**: recibe y valida el documento correcto.
10. **Auditoría**: cada transición queda correlacionada con `scenario_id`, `correlation_id` y timestamps monotónicos.
