# QA Diagnóstico PR #8 — chore(qa): diagnosticar fuga de caché entre cuentas, desfase horario +3h y reserva sin cobro en Agenda

- **Run QA:** `QA-RUN-20261203-064657Z` (Olas 4 / 4B–4F sin límites)
- **APK / Commit base:** `com.autamedica.android v1.2.48` (code `58`) · `origin/main` `540b478`
- **Alcance de este PR:** Diagnóstico únicamente (ubicación de archivos + consecuencia para el usuario, sin cambios de código aún).

## Problema encontrado
La ejecución en vivo de reservas AR (`QA_PATIENT_AR_A`) y BR (`QA_PATIENT_BR_A`) detectó cuatro defectos críticos acoplados:
1) **Fuga de caché inter-sesión (`PatientClinicStore`):** el singleton conserva `availableDoctors` en memoria tras `logout()` sin limpiarse; al entrar con un paciente brasileño después de uno argentino, la app muestra los 22 médicos de Argentina (`MN`, `$ 25.000`) hasta forzar cierre (`am force-stop`);
2) **Desfase de +3 horas UTC vs hora local:** el slot confirmado (`15:00 h` AR o `09:00 h` BR) se muestra correcto en el toast de confirmación, pero la tarjeta `PRÓXIMA CONSULTA` imprime `+3h` UTC (`18:00 hs` y `12:00 hs`) porque `formatHeroDate()` formatea el `OffsetDateTime` sin convertirlo a la zona local;
3) **Reserva nativa omite el cobro:** `bookAppointment()` inserta directamente `status = "scheduled"` incluso para consultas pagas (`$25.000` / `R$ 100.000`) sin crear `payment_pending` ni disparar `create-appointment-payment`;
4) **Moneda hardcoded (`$`) y contraste/idioma:** el chip de médico seleccionado formatea `"$100.000"` en lugar de usar `DoctorFeeFormatter` (`R$`) y el banner de confirmación/cancelación mezcla es-AR en texto blanco casi ilegible sobre verde pálido.

## Ubicación de los archivos
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/PatientClinicStore.kt` — L41-L126 (`@Singleton` sin método de limpieza al cambiar de sesión)
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/AuthRepositoryImpl.kt` — L134-L143 (`logout()` no reinicia `PatientClinicStore`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/appointments/AppointmentsScreen.kt` — L1245-L1247 (anteponer `$` hardcoded omitiendo `DoctorFeeFormatter`), L2056 y L2175-L2215 (`formatHeroDate`/`parseLocalDate` sin `.atZoneSameInstant(...)`)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/appointments/AppointmentsViewModel.kt` — L165, L313-L336 (banner es-AR `'¡Turno confirmado para el ...'` frente a slots locales)
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/AppointmentRepositoryImpl.kt` — L413-L418 (normalización `rawFee >= 10000.0` que expone `R$ 100.000` en picker BR) y L502-L514 (`bookAppointment()` inserta `status = "scheduled"` omitiendo pago)
- `apps/android/app/src/main/java/com/autamedica/android/domain/model/DoctorFeeFormatter.kt` — Formateador canónico (`$` vs `R$`) reutilizado en el picker pero omitido en la ficha seleccionada

## Consecuencia para el usuario
Un paciente en Brasil que comparte sesión tras un usuario AR puede ver e intentar agendar médicos argentinos; cualquier usuario que agenda un turno ve una hora diferente en la tarjeta (+3h UTC respecto al horario elegido, o el día siguiente en turnos nocturnos); los turnos pagos se confirman gratis sin pasar por Mercado Pago; y los usuarios ven montos de hasta `R$ 100.000` / `$100.000` con mensajes en blanco casi ilegibles.

## Evidencia observada
- APK v1.2.48: `WAVE4B_LIVE/06_ar_booking_real/ar_03_after_book_confirm.png` (`15:00` vs `18:00`), `WAVE4B_LIVE/wave4b_report.json` (`br_doctor_picker`: 22 médicos AR), `WAVE4C_LIVE/08_br_picker_fresh/01_picker_after_forcestop.png` (`1 disponível` tras force-stop), `WAVE4D_LIVE/05_br_eduardo_slots/{01_today_slots,03_booked}.png` (`$100.000`, `09:00` vs `12:00`).
