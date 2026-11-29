# Jordan + Farmacia Express — Línea base

**Corte:** 2026-11-28  
**Rama auditada:** `main`  
**SHA de main:** `4b0a3cca26d3ca335d0b876df00dff3b84928ee6`  
**Estado del Día 1:** documentación creada; **NO APROBADO** hasta resolver o aceptar formalmente bloqueos.

## GitHub

- Repositorio: `Autamedica/Autamedica`.
- Rama predeterminada: `main`.
- SHA observado: `4b0a3cca26d3ca335d0b876df00dff3b84928ee6`.
- Mensaje del commit: `chore(android): bump Play release to version 56`.
- PR abierto relacionado con infraestructura de pruebas: [#918 Clinical Operations Simulator](https://github.com/Autamedica/Autamedica/pull/918), actualmente abierto, no mergeable en el momento de la consulta, 62 archivos, 3 commits. Contiene escenarios Jordan/Farmacia Express, pero no se cuenta como integrado ni como evidencia ejecutada.
- No se fusionó ni modificó PR alguno durante este Día 1.

### Workflows observados en el SHA de main

| Workflow | Estado al corte | Evidencia |
|---|---|---|
| CI | SUCCESS | [Run 46201781541](https://github.com/Autamedica/Autamedica/actions/runs/46201781541) |
| Android CI | SUCCESS | [Run 46201781515](https://github.com/Autamedica/Autamedica/actions/runs/46201781515) |
| Security | SUCCESS | [Run 46201781656](https://github.com/Autamedica/Autamedica/actions/runs/46201781656) |
| Farmalink contract + PDF regression (mock) | SUCCESS | [Run 46201781495](https://github.com/Autamedica/Autamedica/actions/runs/46201781495) |
| Production Deploy | CANCELLED | [Run 46201781517](https://github.com/Autamedica/Autamedica/actions/runs/46201781517) |
| Android Release / Play Store | IN_PROGRESS al corte | [Run 46201781545](https://github.com/Autamedica/Autamedica/actions/runs/46201781545) |

CI del SHA actual tuvo jobs reales. En el job Database & RLS se inició Supabase local aislado, se reprodujeron las migraciones, se ejecutaron verificaciones RLS y se exportó un backup descartable; el job terminó SUCCESS. Esto no sustituye staging/producción ni E2E del proveedor.

## Supabase

| Entorno | Proyecto | Estado | Región | Migraciones registradas |
|---|---|---|---|---:|
| Producción | `qxjjrpksmwwrmubhvjew` | ACTIVE_HEALTHY | sa-east-1 | 387 |
| Staging | `qqevyncgnanpmvauehys` | ACTIVE_HEALTHY | sa-east-1 | 227 |

Comparación exacta del historial registrado por Supabase:
- Versiones comunes: 175.
- Solo en producción: 212.
- Solo en staging: 52.

No interpretar la diferencia neta de conteos (160) como “160 migraciones pendientes”. Hay dos conjuntos divergentes. Staging no es espejo de producción.

### Esquema relevante

Producción contiene:
- `pharmacy_dispatch_requests`
- `pharmacy_dispatch_payments`
- `pharmacy_guest_dispatch_sessions`
- `commercial_referral_partners`
- `commercial_referral_commissions`
- `dispatch_offers`
- `doctor_duty_status`
- `pharmacy_dispatch_pricing_configs`

Staging, al corte:
- Tiene `pharmacy_dispatch_requests`, `pharmacy_dispatch_payments`, `commercial_referral_partners`, `doctor_duty_status`.
- No tiene `pharmacy_guest_dispatch_sessions`, `dispatch_offers` ni `pharmacy_dispatch_pricing_configs`.
- Su tabla `pharmacy_dispatch_requests` carece de columnas productivas presentes como `patient_cpf`, `care_country`, campos de cotización y algunos tiempos/relaciones.

Por tanto staging no puede ejecutar el E2E actual completo de Jordan/Express. No aplicar migraciones ni reparar el historial hasta producir diff de esquema, clasificar migraciones staging-only y definir reconstrucción segura.

## Cloudflare Pages

Proyectos verificados:
- `autamedica-web`: deployment production SUCCESS, commit `f6c176b34da4fcd346e34e4788d6589218286141`.
- `autamedica-doctors`: deployment production SUCCESS, mismo commit `f6c176b34da4fcd346e34e4788d6589218286141`.

Ambos están detrás del SHA de main `4b0a3cca...`. El workflow Production Deploy para main actual terminó CANCELLED. No afirmar que producción está desplegada desde el SHA de main.

Configuración observada:
- `GUEST_TOKEN_SECRET` está definido como secret binding en Web y Doctors producción. No se leyó ni registró su valor.
- `autamedica-web` Preview tiene `ENABLE_JORDAN_PAYMENTS=true`. No se verificó aislamiento de credenciales/datos respecto de producción; tratar Preview como superficie potencialmente sensible hasta verificarlo.
- No se cambiaron secretos, variables, dominios ni deployments.
- Android nativo no se considera desplegado por Cloudflare; su estado se registra en GitHub Actions.

## Switches productivos (lectura de Supabase, no modificados)

En `platform_operational_switches`, fila `global`:
- `dispatch_engine_enabled=true`
- `pharmacy_express_payments_enabled=true`
- `jordan_qr_payments_enabled=true`
- `global_pix_mp_payments_enabled=true`

**Riesgo:** la ruta de pago comercial está actualmente habilitada en la configuración productiva. La regla de “NO GO hasta E2E” no está impuesta por switches apagados. No se modificaron switches por tratarse de una decisión operativa con impacto comercial; requiere decisión ejecutiva inmediata y procedimiento de control fuera del alcance documental de este Día 1.

## Actividad actual observada (solo conteos agregados)

En las tablas de despacho:
- Solicitudes: 76 cancelled, 56 completed, 89 expired, 35 pending_payment.
- Pagos: 7 approved, 1 cancelled, 5 failed, 34 pending.
- Ofertas: 23 accepted, 2 declined, 24 expired.

Estos conteos no prueban E2E, no muestran identidad de pacientes y no sustituyen conciliación de PSP. Se observó además que no había estado `searching` en el agregado al momento de la consulta.

## Riesgos adicionales

- Advisors de Supabase reportan 14 funciones SECURITY DEFINER ejecutables por anon; entre ellas `get_country_on_duty_capacity` y tres RPC del flujo legacy de Farmacia. También reportan 67 funciones SECURITY DEFINER ejecutables por authenticated.
- Advisor informa 20 tablas con RLS habilitado y sin políticas; entre las relevantes: `commercial_referral_commissions`, `commercial_referral_partners`, `pharmacy_dispatch_payments`, `pharmacy_dispatch_pricing_configs`, `pharmacy_guest_dispatch_sessions`. RLS sin política niega acceso directo, pero grants y llamadas mediante service_role/SECURITY DEFINER requieren evaluación específica.
- El advisor informa protección contra contraseñas filtradas deshabilitada.
- No se ejecutaron pruebas sintéticas contra producción.

## Límites de esta línea base

- Secret values, patient PII, payment identifiers y tokens no fueron consultados ni copiados.
- No se realizó un read-back de la versión Play Store; solamente se observó el workflow de release.
- El deployment Doctors y Web se verificó; no se infiere estado de app Android publicada.
