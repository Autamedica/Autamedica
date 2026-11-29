# Jordan + Farmacia Express — Registro de riesgos

**Fecha:** 2026-11-28  
**Estado global:** NO-GO para habilitación comercial hasta completar ambos E2E.

| ID | Riesgo | Evidencia | Severidad | Acción requerida | Bloquea |
|---|---|---|---|---|---|
| JR-001 | Producción tiene switches de despacho/checkout/Jordan encendidos antes de E2E verificado | Lectura de `platform_operational_switches` | CRÍTICO | Decisión ejecutiva y control rollout; no modificar flags en auditoría | Lanzamiento/operación |
| JR-002 | Staging no es paridad de producción ni permite E2E Gen2 completo | 387 vs 227 registros; 175 comunes, 212 prod-only, 52 staging-only; faltan offers, recovery sessions, pricing | CRÍTICO | Reconstruir de forma controlada o disponer de QA DB aislada actual | Día 2–9 |
| JR-003 | Eligibility matcher vs capacity RPC inconsistente | Matcher ignora heartbeat/FCM; capacity exige heartbeat <90s, ignora FCM | ALTO | Predicado único heartbeat vigente OR FCM validado; tests | Día 2–3 |
| JR-004 | Acceso directo omite preflight backend de capacidad | request.ts solo hace preflight para referral/QR/pharmacy/kiosk | ALTO | Unificar check antes de crear fila cobrable para cualquier origen | Día 4 |
| JR-005 | Exposición de RPC legacy SECURITY DEFINER a anon | Supabase advisor: create/get/cancel legacy Pharmacy APIs | ALTO | Trazar consumidores; retirar grants o envolver en endpoint autenticado sin romper clientes | Día 2–3 |
| JR-006 | get_country_on_duty_capacity SECURITY DEFINER público a anon/auth | SQL grants + advisor | ALTO | Revisar si es divulgación agregada aceptada; reducir permisos/limitar método, no romper preflight cliente | Día 3 |
| JR-007 | Recuperación Web por DNI/CPF+teléfono sin OTP y sin rate limit visible | recover-queue.ts | ALTO | Rate limit distribuido/IP/huella, bloqueo, métricas sin PII y respuesta anti-enumeración | Día 8 |
| JR-008 | Refund AR no probado/acción broker refund ausente | argentina-broker.ts solo create/get/search | CRÍTICO | Diseñar y probar ruta AR de devolución y reconcile; no simular aprobación | Día 6 |
| JR-009 | Refund BR existe para expired paid dispatch pero no se probó proveedor | admin/approvals.ts con X-Idempotency-Key; reconciliación aún requerida | ALTO | Test TEST Mercado Pago y webhooks duplicados; verify status provider | Día 6 |
| JR-010 | Deploy prod queda detrás de main | main 4b0a3cca; Web/Doctors production f6c176b; Production Deploy de 4b0a3cca cancelled | ALTO | Verificar workflow y despliegue a SHA exacto tras revisión; no deploy desde auditoría | Release |
| JR-011 | Preview web tiene pagos Jordan habilitados | env var ENABLE_JORDAN_PAYMENTS=true en preview | ALTO | Confirmar aislamiento de cuentas/entornos y credenciales TEST | Antes de pruebas |
| JR-012 | E2E clínico no acreditado | release evidence existente NO-GO; PSP TEST/SFU/documento final pendientes | CRÍTICO | E2E AR Farmalink/CUIR y BR Memed/ICP-Brasil con evidencia del proveedor | Lanzamiento |
| JR-013 | Identidad para atribución primera visita no certificada | docs existentes registran que phone/CPF typed no son KYC y #728 pendiente | ALTO | No autorizar payout por dato autodeclarado; revisar legal/identity gate | Liquidación de partner |
| JR-014 | 20 tablas con RLS sin políticas, algunas relevantes a despacho/pagos | Supabase advisor INFO | MEDIO/ALTO | Confirmar grants y acceso efectivo; no asumir RLS enabled = aislamiento probado | Seguridad |
| JR-015 | 67 RPC SECURITY DEFINER ejecutables por authenticated global | Supabase advisor WARN | MEDIO/ALTO | Revisar lista por superficie; reducir solo con pruebas de contrato | Seguridad |
| JR-016 | Protección de contraseñas filtradas deshabilitada | Supabase advisor WARN | MEDIO | Evaluar activación en ventana de seguridad independiente | Seguridad general |
| JR-017 | Comisiones/reembolsos contables requieren conciliar parcial refund y provider status | trigger invierte comisión cuando local payment status cambia | ALTO | Probar refund total/parcial, charged back, webhook duplicado y ledger | Día 6–7 |
| JR-018 | Sin evidencia de owners asignados | No se obtuvo roster de responsables por área | MEDIO | Asignar nombres a responsables técnicos/operativos antes del Día 2 | Día 1 gate |

## Tratamiento

- No cambiar switches o credenciales en este inventario.
- No ejecutar casos sintéticos en producción.
- No corregir políticas mediante concesiones amplias de RLS.
- No confundir revisión de código con prueba de proveedor.
- No clasificar riesgo como cerrado por solo cambiar un flag, abrir PR o pasar test mock.
