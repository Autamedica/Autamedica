# QA Diagnóstico PR #5 — chore(qa): diagnosticar duplicación de perfiles, botón DNI repetido y baja simulada en Perfil Médico

- **Run QA:** `QA-RUN-20261203-064657Z`
- **APK / Commit base:** `com.autamedica.android v1.2.48` (code `58`) · `origin/main` `540b478`
- **Alcance de este PR:** Diagnóstico únicamente (ubicación de archivos + consecuencia para el usuario, sin cambios de código aún).

## Problema encontrado
Existen dos pantallas de perfil independientes con contratos inconsistentes: 1) `PatientProfileScreen` muestra dos botones `'Cadastrar DNI argentino'` en la misma pantalla (tarjeta de info + tarjeta RENAPER) y no permite editar `Nome`, `Sobrenome`, `Telefone`, `Data` ni `Gênero`; 2) `ProfileScreen` (médico) sí edita datos pero en `'Solicitar exclusão da conta'` solo ejecuta `onLogout()` sin abrir `mailto:` ni registrar solicitud, además de mantener secciones dead-code de `patientSnapshot` y duplicar `genderLabel`.

## Ubicación de los archivos
- `apps/android/app/src/main/java/com/autamedica/android/presentation/profile/PatientProfileScreen.kt` — L201-L252, L428-L475 (botón DNI duplicado L456/L205, sin campos editables de perfil, confirmación de logout)
- `apps/android/app/src/main/java/com/autamedica/android/presentation/profile/ProfileScreen.kt` — L234-L266, L745-L777, L931-L969 (confirmación de eliminación de cuenta solo llama `onLogout()`, bloques muertos de `patientSnapshot`)

## Consecuencia para el usuario
El paciente no puede corregir su teléfono, nombre ni fecha de nacimiento desde la app y ve acciones repetidas para el DNI; el médico que pide eliminar su cuenta cree haber iniciado el trámite de baja cuando en realidad la aplicación solo cerró su sesión.

## Evidencia observada
- APK v1.2.48 (`PatientProfileScreen` ARS/BR) e inspección directa de `PatientProfileScreen.kt` y `ProfileScreen.kt`.
