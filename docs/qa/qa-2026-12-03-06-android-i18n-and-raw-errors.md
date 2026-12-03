# QA Diagnóstico PR #6 — chore(qa): diagnosticar strings es-AR hardcoded en UI pt-BR, errores crudos en inglés y truncamientos

- **Run QA:** `QA-RUN-20261203-064657Z`
- **APK / Commit base:** `com.autamedica.android v1.2.48` (code `58`) · `origin/main` `540b478`
- **Alcance de este PR:** Diagnóstico únicamente (ubicación de archivos + consecuencia para el usuario, sin cambios de código aún).

## Problema encontrado
Varios componentes clave ignoran `strings.xml` / `values-pt-rBR` dejando español argentino hardcoded en dispositivos `pt-BR`, exponen errores crudos del proveedor en inglés y sufren truncamiento visual de etiquetas largas en português.

## Ubicación de los archivos
- `apps/android/app/src/main/java/com/autamedica/android/presentation/dashboard/components/NotificationsBottomSheet.kt` — L120-L195 (`Notificaciones`, `Turnos, recetas y avisos en tiempo real`, `No tenés notificaciones pendientes.` hardcoded)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/auth/LoginViewModel.kt` — L89, L101, L136, L144 (`Por favor ingresá tu correo electrónico`, `Correo o contraseña incorrectos...` hardcoded)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/auth/ForgotPasswordScreen.kt` — Muestra error crudo `validation_failed (Unable to validate email address: invalid format: validation_failed)`
- `apps/android/app/src/main/java/com/autamedica/android/presentation/auth/ForgotPasswordViewModel.kt` — Propagación sin mapeo localizado del error de Auth
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/prescriptions/CreatePrescriptionScreen.kt` — L446, L938 (`Sin medicamento seleccionado` hardcoded; encabezado dice `Máximo 3 por receita` con límite 1)
- `apps/android/app/src/main/java/com/autamedica/android/data/repository/PrescriptionRepositoryImpl.kt` — L1051 (`Validación profesional SISA / REFEPS pendiente (Decreto 63/2024)` hardcoded)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/doctors/signature/DoctorSignatureScreen.kt` — Truncamiento en TopBar y botón `Salvar assinatura desenhada`
- `apps/android/app/src/main/res/values-pt-rBR/strings_doctor_identity.xml` — L4 (`Identidade profissional, assinatura e carimbo`), L18 (`Salvar assinatura desenhada`)

## Consecuencia para el usuario
Pacientes y médicos en idioma portugués ven mezclas de español argentino, mensajes técnicos crudos en inglés y textos clínicos contradictorios (`Máximo 3` vs límite 1) o cortados con elipsis en botones y cabeceras.

## Evidencia observada
- APK v1.2.48 (`notif_sheet.png`, `03_login_empty_submit.png`, `05_forgot_password_validation.png`, `07_ar_doctor_signature/01_top.png`, `08_ar_create_rx/01_top.png`).
