# Jordan + Farmacia Express — Línea base

**Corte:** 2026-11-28 (America/Sao_Paulo)  
**Rama auditada:** `main`  
**SHA de main:** `4b0a3cca26d3ca335d0b876df00dff3b84928ee6`  
**Estado del Día 1:** **OPEN / READY FOR DAY 2**. No equivale a DONE ni GO comercial.

## GitHub

- Repositorio: `Autamedica/Autamedica`.
- Rama predeterminada: `main`.
- SHA observado: `4b0a3cca26d3ca335d0b876df00dff3b84928ee6`.
- PR de documentación del Día 1: [#921](https://github.com/Autamedica/Autamedica/pull/921), rama `audit/jordan-day-1-2026-11-28`. Está abierto y listo para revisión; no está mergeado.
- El PR agrega documentación. No incluye cambios funcionales, migraciones, secretos, switches ni despliegues.
- PR #918 Clinical Operations Simulator permanece como simulador de pruebas, no como evidencia E2E ejecutada.

### CI completo del SHA exacto de main

CI run [46201781541](https://github.com/Autamedica/Autamedica/actions/runs/46201781541):
- `head_sha` confirmado: `4b0a3cca26d3ca335d0b876df00dff3b84928ee6`.
- Conclusión: SUCCESS.
- Clinical Edge RX (Deno): SUCCESS.
- Lint: SUCCESS.
- SEO Contract: SUCCESS.
- Database & RLS: SUCCESS. Supabase local aislado iniciado; replay completo de migraciones; pruebas RLS; backup descartable exportado y verificado.
- Build: SUCCESS.
- Tests unitarios: SUCCESS.
- Gate final CI: SUCCESS.

Esta ejecución constituye la alternativa QA aislada aceptada para el Día 1: valida el esquema definido por el repositorio y los contratos SQL sin tocar producción. No demuestra entrega FCM, transacción PSP, SFU ni documento final de proveedor.

### Validaciones del PR #921

Sobre el SHA documental inicial `09a9c7069fe2f08316a6fe0731163567f3e6754c`:
- PR Governance run `46206863922`: SUCCESS.
- Quality Gates run `46206896998`: SUCCESS.
- Security run `46206897040`: SUCCESS.
- PR Validation run `46206897104`: SUCCESS.

Esos checks validan el PR documental. Al actualizarse esta documentación, GitHub debe recalcular los checks del nuevo HEAD antes de considerar el PR listo para integración.

## Supabase

| Entorno | Proyecto | Estado | Región | Migraciones registradas |
|---|---|---|---|---:|
| Producción | `qxjjrpksmwwrmubhvjew` | ACTIVE_HEALTHY | sa-east-1 | 387 |
| Staging | `qqevyncgnanpmvauehys` | ACTIVE_HEALTHY | sa-east-1 | 227 |

Lectura directa de historial al corte:
- Producción: primera versión `20260222000000`, última `20261128150000`.
- Staging: primera versión `20260222000000`, última `20261128140000`.
- Versiones comunes: 175.
- Solo en producción: 212.
- Solo en staging: 52.

No interpretar la diferencia neta (160) como “160 migraciones pendientes”. Son dos conjuntos divergentes.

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

Staging no contiene:
- `pharmacy_guest_dispatch_sessions`
- `dispatch_offers`
- `pharmacy_dispatch_pricing_configs`

Staging sí contiene `pharmacy_dispatch_requests` y `pharmacy_dispatch_payments`, pero su esquema de solicitudes no es equivalente al de producción. Por eso no se autoriza como destino de E2E Gen2 ni se intentará sincronizar su historial durante Día 1.

**Alternativa elegida para Día 1:** CI local aislado con replay de todas las migraciones sobre el SHA exacto de `main`, pruebas RLS y backup descartable verificado (run `46201781541`). Una rama QA persistente o staging reconstruido se evaluará antes de los E2E de proveedor; no se creó una rama Supabase ni se generó costo.

## Cloudflare Pages — divergencia verificada

Lectura directa de los cinco deployments más recientes por proyecto:

| Proyecto | Deployment productivo más reciente | SHA desplegado | Estado |
|---|---|---|---|
| `autamedica-web` | 2026-11-28 22:42:23 UTC | `f6c176b34da4fcd346e34e4788d6589218286141` | SUCCESS |
| `autamedica-doctors` | 2026-11-28 22:42:41 UTC | `f6c176b34da4fcd346e34e4788d6589218286141` | SUCCESS |

Comparación GitHub entre `f6c176b34da4fcd346e34e4788d6589218286141` y `main` `4b0a3cca26d3ca335d0b876df00dff3b84928ee6`:
- `main` está 3 commits adelante; no está detrás.
- Los cambios entre ambos SHA incluyen `apps/android/app/build.gradle.kts`, un test Android y la migración `20261128150000_link_memed_atestados_to_certificate_drafts.sql`.
- No se afirma que Web/Doctors producción estén desplegados desde el SHA actual de `main`.

**Tratamiento del Día 1:** la divergencia quedó verificada y documentada. No se lanzó un deployment desde el PR ni se alteró producción. El despliegue exacto del SHA aprobado corresponde al proceso de release, no al Día 1 documental.

Configuración ya observada:
- `GUEST_TOKEN_SECRET` está definido como secret binding en Web y Doctors producción. No se leyó su valor.
- `autamedica-web` Preview reporta `ENABLE_JORDAN_PAYMENTS=true`. No se verificó aislamiento de DB/PSP; no usar Preview para pagos de QA hasta verificar credenciales y destinos independientes.
- No se cambiaron secretos, variables, dominios ni deployments.
- Android nativo no se considera desplegado por Cloudflare.

## Switches productivos — solo lectura

En `platform_operational_switches`, fila `global`:
- `dispatch_engine_enabled=true`
- `pharmacy_express_payments_enabled=true`
- `jordan_qr_payments_enabled=true`
- `global_pix_mp_payments_enabled=true`

El flujo comercial figura habilitado por configuración. La decisión de rollout/GO es independiente del estado documental. No se tocaron switches; no se ejecutaron pruebas sintéticas ni cobros en producción.

## Actividad observada — conteos agregados

En el corte anterior de la auditoría:
- Solicitudes: 76 cancelled, 56 completed, 89 expired, 35 pending_payment.
- Pagos: 7 approved, 1 cancelled, 5 failed, 34 pending.
- Ofertas: 23 accepted, 2 declined, 24 expired.

Los conteos son indicadores de actividad; no prueban E2E, identidad, entrega FCM, video, reembolso ni documento final.

## ACL/RLS — alcance de la revisión del Día 1

En producción se verificó por SQL la ejecución efectiva de cuatro funciones SECURITY DEFINER por `anon` y `authenticated`:
- `create_pharmacy_consultation_request(...)`
- `get_pharmacy_consultation_request_status(uuid)`
- `cancel_pharmacy_consultation_request(uuid,text)`
- `get_country_on_duty_capacity(text)`

Las tres RPC legacy tienen consumidores actuales en Web y Android y funcionan como capacidades de invitado basadas en UUID opaco; el acceso directo a la tabla legacy está revocado para `anon`. La RPC de capacidad devuelve solo un entero agregado por país y es consumida por las UIs Web/Android. Son excepciones intencionales, no evidencia automática de fuga. Deben conservarse sus pruebas de contrato y no revocarse sin migrar los consumidores.

La revisión es acotada a la superficie de farmacia/capacidad; no declara auditadas individualmente las 67 funciones SECURITY DEFINER ejecutables por authenticated ni todas las 20 tablas con RLS sin políticas señaladas por Advisor.

## Estado de lanzamiento

- Evidencia E2E integral permanece PARTIAL / NO-GO.
- No se ejecutó FCM real, claim real, pago PSP TEST, SFU real, refund real ni documento clínico final de proveedor.
- No se inspeccionaron valores de PII, tokens ni secretos.
- No se modificaron Farmalink/CUIR, Memed/ICP-Brasil, reglas de firma ni `versionCode`.

**Conclusión:** existe una línea base fiable para avanzar a Día 2. La divergencia de deploy, el esquema staging y los defectos funcionales están registrados y asignados; no se presentan como resueltos por documentación.
