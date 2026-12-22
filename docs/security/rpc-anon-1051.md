# Acceso anónimo a funciones de aplicación · #1051

Revisión del 22 de diciembre de 2026 sobre `e663bcf657dc174218da55b2ef4981042f269333`.
La migración `20261220120000` sigue pendiente en producción. Tanto su aplicación como el lote merge → migración → redeploy esperan autorización explícita de Eduardo.

## Evidencia del replay y control de producción

El PR [#1183](https://github.com/Autamedica/Autamedica/pull/1183) incorporó la [migración de permisos y RLS](../../supabase/migrations/20261220120000_restrict_anonymous_rpc_and_rls.sql), la sesión de invitados y el contrato de regresión. Las migraciones posteriores `20261220140000` y `20261220180000` revocan la ejecución de sus RPC a PUBLIC y anon.

El PR [#1205](https://github.com/Autamedica/Autamedica/pull/1205) unificó el inventario de lectura y la prueba de CI en la misma matriz de firmas y amplió las pruebas de vínculos y sesiones. [Migration Replay](../../.github/workflows/migration-replay-audit.yml) ejecuta [el contrato](../../supabase/tests/anonymous_rpc_contract.sql) con `ON_ERROR_STOP=1`. Falla ante cualquier `EXECUTE` de `PUBLIC`, incluso en Farmacia, o de `anon` fuera de las cuatro firmas exactas con `allow_anon = true` en [el inventario](../../supabase/tests/anonymous_rpc_inventory.sql). Una sobrecarga requiere su propia revisión.

| Evidencia histórica en GitHub Actions | Funciones de aplicación en los esquemas expuestos | anon | authenticated | EXECUTE inesperados | Definer con ruta por revisar |
|---|---:|---:|---:|---:|---:|
| [Replay de #1183](https://github.com/Autamedica/Autamedica/actions/runs/50625572666/job/156212634498) | 289 | 4 | 101 | 0 | 102 |
| [Replay de #1193](https://github.com/Autamedica/Autamedica/actions/runs/50721183049/job/156513568527) | 291 | 4 | 101 | 0 | 102 |

Ambos replays pasaron el control que falla ante cualquier EXECUTE de PUBLIC, acceso de anon fuera de las cuatro firmas o tabla propia de public sin RLS. El árbol de migraciones de `9c8f597a42bedb2c94bf12d6019a0c02b3567eef` (#1193) coincide con el de esta revisión. Estos resultados corresponden a bases descartables y a la versión anterior de los tests.

Para registrar el antes y el después de qx, [anonymous_rpc_inventory.sql](../../supabase/tests/anonymous_rpc_inventory.sql) se ejecuta por separado con psql en una conexión de lectura. En ese modo abre una transacción `READ ONLY`, consulta solo catálogos y termina con `ROLLBACK`. Informa las 13 firmas revisadas, incluidas las ausentes, y cualquier otra firma ejecutable por anon o PUBLIC. La comparación se hace por tipos de entrada. Un permiso a PUBLIC siempre cuenta como inesperado. Solo se extrae `search_path` de la configuración de cada función.

Después del lote se espera cero en `unexpected_execute`, `public_execute`, `reviewed_mismatches` y `tables_without_rls`. El conteo `reviewed_mismatches` incluye firmas ausentes y diferencias de modo definer, ruta o permisos respecto de las 13 decisiones documentadas. Registrar diferencias por firma antes de decidir sobre objetos ajenos al repo. El catálogo real de qx, los advisors y los flujos completos de login, atención y documentos quedan **NO DEMOSTRADOS**.

## Proyección histórica del PR #1183

Proyección estática de 436 archivos de migración hasta `20261219220000` frente a `20261220120000`, con base en `f4f05e28b1d0cd3e324420a08dbf8e314dd4a92f`. La cifra histórica de 13 coincide con el subconjunto definer del repo. Sin las firmas originales de qx no se puede establecer que sean las mismas 13.

| Objetos propios en public | Antes | Después previsto |
|---|---:|---:|
| Funciones, incluidas 96 de trigger | 288 | 288 |
| Funciones ordinarias sin triggers | 192 | 192 |
| EXECUTE de anon sobre funciones ordinarias | 25 | 4 |
| De ellas, SECURITY DEFINER | 13 | 4 |
| De ellas, SECURITY INVOKER | 12 | 0 |
| EXECUTE de anon sobre funciones de trigger | 39 | 0 |
| EXECUTE de anon en total | 64 | 4 |
| EXECUTE de PUBLIC en total | 51 | 0 |
| EXECUTE de authenticated, incluidos triggers | 143 | 101 |
| SECURITY DEFINER sin search_path fijo | 2 | 0 |
| SECURITY DEFINER fuera del criterio estricto de ruta, entre las 13 | 2 | 0 |
| SECURITY DEFINER fuera de ese criterio, sobre 200 | 106 | 102 |
| Tablas propias sin RLS sobre 208 | 0 | 0 |
| Vistas ordinarias con security_invoker sobre 6 | 4 | 6 |

Se leyeron las sentencias por orden de versión, agrupando los parámetros de entrada por tipo, preservando ACL en reemplazos y siguiendo bajas, renombres, cambios de esquema y bucles de permisos. Se modelan el EXECUTE implícito de PUBLIC y los permisos por defecto de postgres en la línea base, incluidos los grants independientes a anon. Un REVOKE solo a PUBLIC deja vigente el grant directo, como ocurría en el selector y los dos normalizadores. El cambio de [privilegios predeterminados de PostgreSQL 17](https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html) quita PUBLIC globalmente para las funciones futuras de postgres y los grants explícitos de clientes en public. Otros propietarios requieren revisión separada.

`supabase/config.toml` lista public, auth y storage. El repo no define funciones propias en los dos últimos. Se excluyen miembros de extensiones, objetos administrados de la plataforma, archivos archivados y scripts solo de staging. La prueba examina las tres áreas y las firmas completas. `get_content_mode()` aparece como opcional en tests antiguos, sin definición versionada ni caller encontrado en web o Android. Si existe, pierde acceso anónimo. La migración no recrea funciones ausentes.

El criterio estricto acepta la ruta vacía y pg_catalog. Las otras 102 rutas fijas de funciones ya privadas se remiten a #548 para revisión de dependencias y esquemas de confianza. El conteo no presupone que cada ruta sea explotable. Se fijan también las dos rutas ausentes de `trg_schedule_appointment_reminders()` y `enqueue_notification(uuid,text,text,text,text,jsonb,text,timestamptz)`, que ya calificaban sus referencias. Ver [seguridad de funciones definer](https://www.postgresql.org/docs/17/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY).

## Inventario por firma

Todas pertenecen a public. En las ACL, P representa PUBLIC, A anon, U authenticated y S service_role. La flecha indica permisos previos y finales. En la ruta, ∅ significa cadena vacía, C pg_catalog, B public y E public,extensions. Las relaciones indicadas son las directas. Se incluyen las principales dependencias de los predicados de autorización. Ninguna de estas RPC consulta vistas.

### Allowlist pública de Farmacia, cuatro SECURITY DEFINER

El dueño técnico de las cuatro excepciones es `@ecucondorSA`, responsable de `/supabase/migrations/` según [CODEOWNERS](../../.github/CODEOWNERS). Revisar cada excepción cuando cambie la firma, el permiso o la respuesta y antes del 20 de marzo de 2027. El motivo común es permitir el flujo de Farmacia Express sin login. Cada operación tiene el alcance indicado en la tabla.

Las cuatro usan `SET search_path = ''` y delegan en `app_private.check_guest_rpc_budget` la validación de `auth.role()`. Solo se admiten `anon`, `authenticated` y `service_role`. Para `authenticated` se exige además `auth.uid()` no nulo. Comparten el limitador `consume_guest_recovery_rate_limit` sobre `app_private.guest_recovery_rate_limits`. Los límites propuestos por minuto y operación son 12 altas o cancelaciones y 120 lecturas de estado o capacidad por grupo. La consulta interna de capacidad de service_role queda exenta para no interferir en pagos. Se agrupan los orígenes en 4096 valores. Los encabezados solo ayudan a limitar tráfico. Puede haber grupos compartidos, particularmente detrás del servidor web. El control de acceso depende de la sesión de solicitud.

| Firma | Decisión | Ruta | ACL | Relaciones y motivo |
|---|---|---|---|---|
| `create_pharmacy_consultation_request(uuid,text,text,text,text,text,text)` | Mantener `anon` | ∅ | AUS → AUS | pharmacies, pharmacy_consultation_requests. Alta sin login con campos acotados, mercado y farmacia comprobados. Devuelve sesión, estado, fecha y posición. |
| `get_pharmacy_consultation_request_status(uuid)` | Mantener `anon` | ∅ | AUS → AUS | pharmacy_consultation_requests. Elimina las consultas a profiles y doctors. Una sesión solo ve su estado, posición del país, tiempos y acceso a su llamada activa. |
| `cancel_pharmacy_consultation_request(uuid,text)` | Mantener `anon` | ∅ | AUS → AUS | pharmacy_consultation_requests. Solo una transición pendiente de la sesión presentada. Motivo normalizado y fallo indistinguible para solicitudes ajenas o inexistentes. |
| `get_country_on_duty_capacity(text)` | Mantener `anon` | ∅ | AUS → AUS | doctors, doctor_duty_status, dispatch_offers. Radar previo al login, un entero por AR o BR, cero para otras entradas. Conserva aprobación y presencia compartidas con despacho. |

El ID de la fila deja de funcionar como credencial. El campo opaco id de la respuesta de alta contiene el identificador aleatorio de sesión. Solo se guarda su digest en metadata y se impide su sustitución por clientes. Se mantienen las firmas del cliente Android. En web, cada solicitud recibe un identificador público independiente de la credencial. Una cookie Secure, HttpOnly y SameSite=Strict, limitada a `/api/pharmacy/on-demand/`, vincula ambos mediante una firma con la clave de invitados. Tanto el estado como la cancelación verifican esa firma y usan la credencial de la cookie para la RPC correspondiente. El servicio web proyecta solo los campos permitidos y no reintenta contra la tabla. Coordinar el despliegue web y aplicar el SQL cuando no haya solicitudes anteriores de primera generación pendientes, asignadas o en llamada. Las sesiones previas carecen de digest. No cerrar solicitudes para acelerar el cambio. El despacho de segunda generación conserva su sesión firmada.

### Nueve SECURITY DEFINER restringidas

Las nueve tienen `SET search_path = ''` en el esquema previsto. Los [cinco predicados clínicos](../../supabase/migrations/20261111120000_enforce_clinical_approval_in_rls.sql) comparan `doctors.user_id` con `auth.uid()`. Sin sujeto devuelven `false`, incluso con `service_role`. Las otras cuatro comprueban `auth.uid()` y `mfa_admin_access()` en la migración de #1183. Sin sujeto el selector devuelve cero filas y triaje, chat y revocación rechazan la operación con `42501`.

| Firma | Decisión | Ruta | ACL | Relaciones y motivo |
|---|---|---|---|---|
| `doctor_has_patient_read_access(uuid)` | Revocar a `anon` | ∅ | AUS → US | doctors, patients, app_private.clinical_legacy_read_grants y doctor_has_patient_access. Lectura por vínculo del sujeto o permiso vigente. |
| `has_clinical_legacy_patient_read_grant(uuid)` | Revocar a `anon` | ∅ | AUS → US | doctors, app_private.clinical_legacy_read_grants. Médico activo y permiso temporal para el paciente solicitado. |
| `is_clinically_approved_doctor()` | Revocar a `anon` | ∅ | AUS → US | doctors y predicado privado de aprobación. Solo evalúa al médico de la sesión. |
| `is_clinically_authorized_doctor_read()` | Revocar a `anon` | ∅ | AUS → US | doctors, app_private.clinical_legacy_read_grants. Habilitación de lectura del sujeto, sin devolver filas. |
| `is_clinically_authorized_doctor_read_for_patient(uuid)` | Revocar a `anon` | ∅ | AUS → US | doctors, app_private.clinical_legacy_read_grants. Evalúa la habilitación del propio médico o el permiso temporal del paciente concreto. Las policies verifican la relación por fila, incluida la oferta pendiente previa a la asignación. |
| `search_doctor_eligible_patients(text,integer,text,uuid,uuid)` | Restringir a `authenticated` | ∅ | AUS → U | doctors, patients, profiles, appointments, doctor_patient, patient_care_team, pharmacy_dispatch_requests, patient_private_identities. Médico activo y vínculo previo a la lectura, sin relaciones finalizadas como única fuente. |
| `take_triage_case(uuid)` | Restringir a `authenticated` | ∅ | PAUS → U | clinical_case_states, doctors, patients. Médico aprobado y caso pendiente en su país, libre o propio. |
| `get_or_create_p2p_chat_session(uuid,uuid,text)` | Restringir a `authenticated` | B → ∅ | PAUS → U | conversation_sessions, doctors, patients, patient_care_team, appointments. Ambos sentidos requieren participación, médico aprobado y vínculo. |
| `revoke_medical_record_authorization(uuid)` | Restringir a `authenticated` | E → ∅ | PAUS → U | medical_record_authorizations, profiles. Otorgante o platform_admin activo con control MFA. |

La comprobación de vínculo por ID que usa doctor_has_patient_read_access consulta patients, doctors, patient_care_team, doctor_patient, appointments, pharmacy_dispatch_requests y patient_private_identities. El selector web usa el cliente de withAuth y deja de reconstruir resultados con permisos administrativos. El chat comprueba sesión y las recomendaciones conservan el cliente del llamador.

### Doce SECURITY INVOKER ordinarias

| Firma | Ruta | ACL | Relaciones y motivo |
|---|---|---|---|
| `_vademecum_norm(text)` | ∅ | AUS → US | Sin tablas. Normalización interna de consultas autorizadas. |
| `_vademecum_strip_dosage(text)` | ∅ | AUS → US | Sin tablas. Preparación de búsquedas autorizadas. |
| `find_nearby_health_centers(double precision,double precision,double precision,integer)` | E | PAUS → S | health_centers. Sin caller público identificado, radio y cantidad controlados por el cliente. |
| `format_user_id(bigint,text)` | E | PAUS → S | Sin tablas. Formateador interno sin caller cliente identificado. |
| `generate_external_id(text)` | E | PAUS → US | Sin tablas. Necesario desde el trigger invoker de profiles. |
| `get_recommended_screenings(uuid,boolean)` | E | PAUS → US | patients, preventive_screenings, patient_screenings. RLS del llamador sobre datos preventivos. |
| `mark_overdue_screenings()` | E | PAUS → S | patient_screenings. Actualización masiva reservada al backend. |
| `select_primary_role_for_profile(uuid)` | E | PAUS → US | user_roles. Usada por el trigger invoker de sincronización. |
| `sync_community_comment_reactions(uuid)` | B | PAUS → US | community_post_comments, community_comment_reactions. Contador del trigger invoker sujeto a RLS. |
| `sync_community_group_counts(uuid)` | B | PAUS → US | community_groups, community_posts, group_memberships. Contador del trigger invoker sujeto a RLS. |
| `sync_community_post_comments(uuid)` | B | PAUS → US | community_posts, community_post_comments. Contador del trigger invoker sujeto a RLS. |
| `sync_community_post_reactions(uuid)` | B | PAUS → US | community_posts, post_reactions. Contador del trigger invoker sujeto a RLS. |

### Funciones de trigger con EXECUTE, 39 SECURITY INVOKER

Todas pierden ejecución directa de clientes. Su uso legítimo es el disparo por eventos ya registrados. La tabla incluye las vinculaciones estáticas vigentes y las relaciones adicionales consultadas. Se preservan los triggers y su modo de ejecución.

| Firma | Ruta | ACL | Relaciones |
|---|---|---|---|
| `auto_generate_external_id()` | E | PAUS → S | profiles |
| `br_cid_preserve_signed_certificate()` | ∅ | AUS → S | medical_certificates |
| `calculate_session_duration()` | E | PAUS → S | telemedicine_sessions |
| `enforce_appointment_metadata_immutable()` | ∅ | PAUS → S | appointments |
| `enforce_appointment_participant_updates()` | ∅ | PAUS → S | appointments |
| `enforce_bridge_immutability()` | C | PAUS → S | dispensation_orders |
| `enforce_doctor_prescription_template_limit()` | C | PAUS → S | doctor_prescription_templates |
| `enforce_extraordinary_dose_review()` | C | PAUS → S | dispensation_orders, dispensation_validations |
| `enforce_substitution_controls()` | C | PAUS → S | dispensation_events, dispensation_orders |
| `guard_pharmacy_dispatch_update()` | ∅ | PAUS → S | pharmacy_dispatch_requests, doctors |
| `handle_community_comment_reaction_counts()` | B | PAUS → S | community_comment_reactions, community_post_comments |
| `handle_community_post_comment_counts()` | B | PAUS → S | community_post_comments, community_posts |
| `handle_community_post_counts()` | B | PAUS → S | community_posts, community_groups, group_memberships |
| `handle_group_membership_counts()` | B | PAUS → S | group_memberships, community_groups, community_posts |
| `handle_post_reaction_counts()` | B | PAUS → S | post_reactions, community_posts |
| `handle_updated_at()` | C | PAUS → S | appointments, companies, doctor_licenses, doctor_specialties, doctors, medical_records, patients, profiles |
| `prevent_modification_on_audit_log()` | Sin fijar | PAUS → S | pharmacy_audit_events, prescription_audit_events |
| `prevent_safety_audit_mutation()` | C | PAUS → S | clinical_incident_events, clinical_rule_audit_events, clinical_rule_executions, clinical_rule_overrides, equipment_events |
| `set_clinical_case_state_updated_at()` | C | PAUS → S | clinical_case_states |
| `set_patient_care_team_updated_at()` | E | PAUS → S | patient_care_team |
| `set_platform_operational_switches_updated_at()` | ∅ | PAUS → S | platform_operational_switches |
| `set_updated_at()` | E | PAUS → S | adverse_drug_reactions, anmat_trace_events, appointment_inbound_messages, appointment_waitlist, doctor_availability, doctor_reviews, doctor_scheduling_config, informed_consents, insurance_authorizations, medication_intake_events, medication_schedules, renpre_registrations, shipments, signature_certificates, whatsapp_peer_activity |
| `sync_profile_primary_role()` | E | PAUS → S | user_roles, profiles |
| `touch_clinical_ai_updated_at()` | C | PAUS → S | clinical_ai_lab_analyses |
| `touch_clinical_observability_updated_at()` | E | PAUS → S | lab_results, medication_logs, patient_ai_insights, patient_alerts, patient_derived_alerts, symptom_reports, vital_signs |
| `touch_community_updated_at()` | E | PAUS → S | community_comment_reactions, community_groups, community_post_comments, community_posts, group_memberships, post_reactions |
| `touch_doctor_prescription_template_updated_at()` | C | PAUS → S | doctor_prescription_templates |
| `touch_patient_wallets_updated_at()` | C | PAUS → S | patient_wallets |
| `touch_portal_notifications_updated_at()` | E | PAUS → S | portal_notifications |
| `trigger_set_updated_at()` | E | PAUS → S | anamnesis, anamnesis_sections, dispensation_orders, pharmacies, pharmacists, psychiatry_intake_sections, psychiatry_intakes |
| `update_anamnesis_extractions_updated_at()` | E | PAUS → S | anamnesis_extractions |
| `update_consultation_recordings_updated_at()` | E | PAUS → S | Sin vinculación estática vigente |
| `update_doctor_heartbeat()` | C | PAUS → S | doctors, doctor_on_duty_sessions |
| `update_medical_records_updated_at()` | E | PAUS → S | medical_records |
| `update_preventive_care_updated_at()` | E | PAUS → S | patient_screenings, preventive_screenings |
| `update_rh_specialists_updated_at()` | E | PAUS → S | health_centers, medical_chats, reproductive_health_appointments, reproductive_health_specialists |
| `update_telemedicine_sessions_timestamp()` | E | PAUS → S | telemedicine_sessions |
| `update_updated_at_column()` | E | PAUS → S | org_members, organizations |
| `update_wifi_leads_updated_at()` | C | PAUS → S | wifi_leads |

## RLS por operación y rol

La reconstrucción estática encuentra RLS en todas las tablas propias. La migración elimina privilegios de anon y PUBLIC sobre las relaciones sensibles y, en las demás tablas con RLS, por cada operación sin policy permisiva aplicable a anon. No introduce policies permisivas. En las siguientes relaciones se retira todo acceso directo anónimo. El cuadro resume predicados para authenticated, que también necesita el privilegio SQL y satisfacer las políticas restrictivas aplicables. Un guion indica que no hay autorización general para esa operación.

| Relaciones | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| pharmacy_consultation_requests | Médico asignado o guardia del país | — | Asignación y ciclo de atención, sin editar metadata | — |
| pharmacy_dispatch_requests | Solicitante, médico u oferta dentro del mercado, administración | Propietario | Ciclo de atención por columnas | — |
| doctor_duty_status, dispatch_offers | Identidad, mercado y oferta del médico | Solo guardia propia | Solo guardia propia | Solo guardia propia |
| patients, doctors, profiles | Propio, vínculo o directorio habilitado | Propio | Propio o autorizado | Administración |
| doctor_patient, patient_care_team | Participantes autorizados | Vínculo autorizado | Vínculo autorizado | Participantes autorizados |
| clinical_case_states | Paciente o médico habilitado | Paciente propio | Paciente propio, toma médica por RPC | — |
| appointments | Participantes y mercado | Participantes y agenda de invitados | Participantes | Administración |
| conversation_sessions, conversation_events | Participantes | Participantes | Sesión propia del paciente | — |
| medical_record_authorizations | Participantes autorizados | — | Revocación por RPC | Denegada |
| patient_screenings, user_roles | Titular | — | Solo seguimiento propio | — |
| patient_private_identities | — | — | — | — |

El backend conserva sus ACL y el bypass RLS de service_role. Las políticas restrictivas mfa_admin, los triggers mfa_* y los controles de emisión permanecen intactos. Se pasan user_identifiers y jordan_reconciliation_status a security_invoker y se restringe v_db_health al backend. La proyección materializada clínica ya tenía ACL de servidor. Se mantienen las políticas visibles de directorio de empresas activas, catálogos, precios y kioscos. Confirmar su alcance con producto antes de restringirlas. Las políticas restrictivas de disponibilidad médica siguen vigentes.

En Migration Replay, `anonymous_rpc_contract.sql` verifica permisos efectivos, modo definer, ruta de las 13 firmas, privilegios predeterminados, RLS y vistas. Prueba el detector con una sobrecarga y un nombre ajeno al inventario. También comprueba las nueve RPC restringidas sin sujeto y con un sujeto sin vínculo. [guest_pharmacy_and_wifi_access.sql](../../supabase/tests/guest_pharmacy_and_wifi_access.sql) prueba las cuatro excepciones como invitado, sus límites y el rechazo de un rol ausente, desconocido o `authenticated` sin sujeto. `clinical_approval_rls_contract.sql` cubre vínculos vigentes, ausentes y caducados.

En Database & RLS, `rls_core_tables.sql` reutiliza una cita y dos pacientes sintéticos para comprobar el selector, el chat en ambos sentidos, la toma de triaje y la revocación por el otorgante. También prueba el rechazo de terceros sobre los mismos recursos. Los tests con escrituras son exclusivos de bases descartables.

Android usa el cliente Supabase y el selector puede reintentar en el endpoint web autenticado cuando un error menciona la firma. Ese endpoint exige sesión y aprobación y ya no reintenta la búsqueda con service_role. No se modificó Kotlin. Quedan para #548 la revisión más amplia de rutinas privadas y la divergencia entre catálogos, para #547 el origen de los vínculos de atención, para #598 las transiciones de citas y para #605 la procedencia de auditoría.
