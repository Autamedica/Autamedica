# Rediseño UI AutaMedica — Fase 0: Tokens, Mapeo e Inventario Fuera del Sistema

> Base: `main` (`1a7f160`, release `1.2.51`).
> Alcance de Fase 0: fundación centralizada en `AutamedicaTokens.kt` + mapeo de paleta + inventario completo por pantalla. **Sin cambios visuales en ninguna pantalla.**

## 1. Fundación centralizada (`AutamedicaTokens`)

Fuente única de verdad: `apps/android/app/src/main/java/com/autamedica/android/presentation/theme/AutamedicaTokens.kt`, provista en `AutamedicaTheme` mediante `LocalAutamedicaTokens` (`AutamedicaDesign.tokens`) sin alterar `AutamedicaScheme` ni `AutamedicaTypography` actuales.

### 1.1 Paleta de marca (verificada WCAG 2.1 AA)

| Grupo | Token | Valor | Contraste verificado | Regla de uso |
|---|---|---|---|---|
| **Acento primario** | `Colors.BrandCyan` | `#009CD8` | `3.11:1` sobre blanco (`>= 3:1` UI) | **Solo el 1 botón primario por pantalla** (calibrado de la cruz `#08B9F6` de `logo_autamedica.png`). |
| **Acento primario (pressed)** | `Colors.BrandCyanPressed` | `#0082B4` | `4.33:1` sobre blanco, `4.71:1` con `OnBrandCyan` | Estado presionado del CTA primario. |
| **Texto sobre cian** | `Colors.OnBrandCyan` | `#050505` | `6.55:1` sobre `BrandCyan` | Texto e icono del CTA primario. |
| **Identidad (aislado)** | `BrandIdentity.DeepNavy` | `#001B61` | — | **Solo logo, splash e identidad.** Nunca fondo de pantalla ni botón. |
| **Éxito / Afirmar** | `Colors.Success` / `OnSuccess` | `#15803D` / `#FFFFFF` | `5.02:1` | Confirmar, aceptar, guardar, disponible, pago confirmado, consulta creada. |
| **Éxito (chip/texto)** | `Colors.SuccessSurface` / `SuccessBorder` / `SuccessText` | `#F0FDF4` / `#BBF7D0` / `#15803D` | `4.79:1` (`SuccessText` en `SuccessSurface`) | Siempre icono + etiqueta. |
| **Peligro / Negativo** | `Colors.Danger` / `OnDanger` | `#DC2626` / `#FFFFFF` | `4.83:1` | Cancelar, eliminar, colgar (rojo relleno, el más grande), error, no disponible. |
| **Peligro (chip/texto)** | `Colors.DangerSurface` / `DangerBorder` / `DangerText` | `#FEF2F2` / `#FECACA` / `#B91C1C` | `5.91:1` (`DangerText` en `DangerSurface`) | Errores visibles, siempre icono + etiqueta. |
| **Advertencia (SIN ÁMBAR)** | `Colors.WarningSurface` / `WarningBorder` / `WarningContent` / `WarningSecondaryText` | `#F8FAFC` / `#CBD5E1` / `#050505` / `#334155` | `19.48:1` / `9.90:1` | Sin color propio: fondo neutro claro + icono de advertencia + texto oscuro en negrita. |
| **Neutros (superficies)** | `Background`, `Surface`, `SurfaceSubtle`, `SurfaceMuted` | `#FFFFFF`, `#FFFFFF`, `#F8FAFC`, `#F1F5F9` | — | Fondo blanco y mayoría neutra de pantalla. |
| **Neutros (bordes)** | `Border`, `BorderStrong`, `BorderInteractive` | `#E2E8F0`, `#CBD5E1`, `#64748B` | `4.76:1` (`BorderInteractive` sobre blanco) | Borde legible en botones secundarios e inputs. |
| **Neutros (texto)** | `TextPrimary`, `TextSecondary`, `TextMuted` | `#050505`, `#334155`, `#64748B` | `20.38:1`, `10.35:1`, `4.76:1` | Jerarquía clínica sobre blanco. |
| **Deshabilitado** | `DisabledSurface`, `DisabledBorder`, `DisabledContent` | `#F1F5F9`, `#E2E8F0`, `#475569` | `6.92:1` | Legible; al tocarlo explica el motivo. |
| **Vidrio videollamada** | `VideoOverlay.Scrim`, `ScrimStrong`, `GlassBorder`, `OnScrim`, `OnScrimMuted` | `#80000000`, `#A6000000`, `#3DFFFFFF`, `#FFFFFF`, `#B8FFFFFF` | Scrim neutro sin marino | Exclusivo para controles flotantes y etiquetas cortas sobre vídeo (Fase 2). Nunca texto largo. |

### 1.2 Escala espacial, radios, tamaños, tipografía e iconografía

- **Espaciado (grilla 4 dp):** `Xxs = 4.dp`, `Xs = 8.dp`, `Sm = 12.dp`, `Md = 16.dp`, `Lg = 24.dp`, `Xl = 32.dp`, `Xxl = 48.dp`.
- **Radios:** `Sm = 8.dp` (`Shapes.Tag`), `Md = 12.dp` (`Shapes.Card`), `Lg = 16.dp` (`Shapes.Dialog`), `Sheet = 24.dp` (`Shapes.SheetTop`), `Pill = 999.dp` (`Shapes.Pill` — obligatorio para todos los botones y chips).
- **Botones y toque:** `MinTouchTarget = 48.dp`, `ButtonHeight = 48.dp`, `CallControlSize = 52.dp`, `HangupButtonSize = 64.dp` (colgar siempre el más grande), `ButtonTier` estrictamente 3 niveles (`PRIMARY`, `SECONDARY`, `TEXT`), `MaxPrimaryInfoLines = 2`, `CallControlsAutoHideMs = 3000L`.
- **Tipografía (3 tamaños reales sobre `InterFont`):** `Title = 22.sp / 28.sp Bold`, `Body = 15.sp / 22.sp Normal` (`BodyStrong = 15.sp SemiBold`), `Caption = 12.sp / 16.sp Medium`.
- **Iconografía:** una sola familia redondeada en Android (`Icons.Rounded.*` / `Icons.AutoMirrored.Rounded.*` para estado activo relleno; `Icons.Outlined.*` / `Icons.AutoMirrored.Outlined.*` para estado inactivo de línea). Prohibido mezclar `Icons.Default`, `Icons.Filled`, `Icons.Sharp` o `Icons.TwoTone`. Toda acción clínica o de pago lleva icono + etiqueta corta.

## 2. Mapeo de tokens actuales (`Color.kt` y `res/values/colors.xml`) a la paleta de marca

### 2.1 Todos los tokens de `presentation/theme/Color.kt` (56 tokens)

| Token actual | Valor actual | Token destino (`AutamedicaTokens`) | Rol semántico | Notas de migración |
|---|---|---|---|---|
| `AuBackground` | `Color(0xFFFFFFFF)` | `Colors.Background` | `NEUTRAL` | Pure white app canvas |
| `AuSurface` | `Color(0xFFF8FBFF)` | `Colors.Surface` | `NEUTRAL` | Remove blue tint (#F8FBFF -> #FFFFFF) |
| `AuSurfaceHover` | `Color(0xFFEEF6FF)` | `Colors.SurfaceSubtle` | `NEUTRAL` | Replace blue hover tint with neutral SurfaceSubtle |
| `AuHover` | `Color(0xFFF3F8FF)` | `Colors.SurfaceSubtle` | `NEUTRAL` | Replace blue hover tint with neutral SurfaceSubtle |
| `LightBackground` | `Color(0xFFF8FAFC)` | `Colors.Background` | `NEUTRAL` | Consolidate to pure white Background |
| `LightSurface` | `Color(0xFFFFFFFF)` | `Colors.Surface` | `NEUTRAL` | Consolidate to pure white Surface |
| `LightOnBackground` | `Color(0xFF0F172A)` | `Colors.TextPrimary` | `NEUTRAL` | Consolidate to TextPrimary |
| `LightOnSurface` | `Color(0xFF1E293B)` | `Colors.TextSecondary` | `NEUTRAL` | Consolidate to TextSecondary |
| `AuBorder` | `Color(0x1F0EA5E9)` | `Colors.Border` | `NEUTRAL` | Replace translucent sky border with neutral hairline |
| `AuBorderHover` | `Color(0x3D0EA5E9)` | `Colors.BorderStrong` | `NEUTRAL` | Replace translucent sky border with neutral BorderStrong |
| `AuInputBorder` | `Color(0xFF64748B)` | `Colors.BorderInteractive` | `NEUTRAL` | Accessible >= 3:1 interactive outline |
| `AuTextPrimary` | `Color(0xFF050505)` | `Colors.TextPrimary` | `NEUTRAL` | Primary near-black ink |
| `AuTextSecondary` | `Color(0xFF334155)` | `Colors.TextSecondary` | `NEUTRAL` | Secondary body ink |
| `AuTextTertiary` | `Color(0xFF64748B)` | `Colors.TextMuted` | `NEUTRAL` | Caption & inactive label ink |
| `AuAccent` | `Color(0xFF0EA5E9)` | `Colors.BrandCyan` | `BRAND_CYAN_PRIMARY_ONLY` | Single primary CTA only; non-primary uses migrate to neutral |
| `AuAccentSoft` | `Color(0x1F0EA5E9)` | `Colors.SurfaceSubtle` | `NEUTRAL` | No decorative cyan fills outside primary CTA |
| `AuCyan` | `Color(0xFF06B6D4)` | `Colors.BrandCyan` | `BRAND_CYAN_PRIMARY_ONLY` | Single primary CTA only |
| `AuCyanDeep` | `Color(0xFF0891B2)` | `Colors.BrandCyanPressed` | `BRAND_CYAN_PRIMARY_ONLY` | Primary CTA pressed state only |
| `AuCyanSoft` | `Color(0x1F06B6D4)` | `Colors.SurfaceSubtle` | `NEUTRAL` | No decorative cyan fills outside primary CTA |
| `Primary` | `Color(0xFF0EA5E9)` | `Colors.BrandCyan` | `BRAND_CYAN_PRIMARY_ONLY` | Single primary CTA only |
| `PrimaryDark` | `Color(0xFF0369A1)` | `Colors.BrandCyanPressed` | `BRAND_CYAN_PRIMARY_ONLY` | Primary CTA pressed state; migrate misapplied dark text to TextPrimary |
| `PrimaryLight` | `Color(0xFF38BDF8)` | `Colors.BrandCyan` | `BRAND_CYAN_PRIMARY_ONLY` | Remove decorative sky-400 glows |
| `PrimaryContainer` | `Color(0xFFE0F2FE)` | `Colors.SurfaceSubtle` | `NEUTRAL` | Replace blue decorative containers with neutral SurfaceSubtle |
| `Secondary` | `Color(0xFF0EA5E9)` | `Colors.BorderInteractive` | `NEUTRAL` | Secondary actions use neutral outlined pills |
| `SecondaryDark` | `Color(0xFF0284C7)` | `Colors.TextPrimary` | `NEUTRAL` | Secondary labels use neutral dark ink |
| `SecondaryContainer` | `Color(0xFFE0F2FE)` | `Colors.SurfaceSubtle` | `NEUTRAL` | Replace blue container with neutral SurfaceSubtle |
| `Tertiary` | `Color(0xFF0EA5E9)` | `Colors.TextSecondary` | `NEUTRAL` | Remove redundant role accent |
| `TertiaryContainer` | `Color(0xFFE0F2FE)` | `Colors.SurfaceSubtle` | `NEUTRAL` | Replace blue container with neutral SurfaceSubtle |
| `OnPrimary` | `Color(0xFFFFFFFF)` | `Colors.OnBrandCyan` | `NEUTRAL` | Electric cyan CTA uses dark ink (#050505); green/red fills use white |
| `PortalPatients` | `Color(0xFF0EA5E9)` | `Colors.BrandCyan` | `BRAND_CYAN_PRIMARY_ONLY` | Single primary CTA only; non-primary uses migrate to neutral |
| `PortalPatientsAction` | `Color(0xFF0369A1)` | `Colors.BrandCyan` | `BRAND_CYAN_PRIMARY_ONLY` | Single primary CTA |
| `PortalPatientsSoft` | `Color(0x1F0EA5E9)` | `Colors.SurfaceSubtle` | `NEUTRAL` | Neutral container |
| `PortalDoctors` | `Color(0xFF0EA5E9)` | `Colors.BrandCyan` | `BRAND_CYAN_PRIMARY_ONLY` | Single primary CTA only; non-primary uses migrate to neutral |
| `PortalDoctor` | `PortalDoctors` | `Colors.BrandCyan` | `BRAND_CYAN_PRIMARY_ONLY` | Duplicate alias of PortalDoctors; primary CTA only |
| `PortalDoctorsAction` | `Color(0xFF0284C7)` | `Colors.BrandCyan` | `BRAND_CYAN_PRIMARY_ONLY` | Single primary CTA |
| `PortalDoctorsSoft` | `Color(0x1F0EA5E9)` | `Colors.SurfaceSubtle` | `NEUTRAL` | Neutral container |
| `PortalDoctorSoft` | `PortalDoctorsSoft` | `Colors.SurfaceSubtle` | `NEUTRAL` | Duplicate alias of PortalDoctorsSoft; neutral container |
| `PortalCompanies` | `Color(0xFF475569)` | `Colors.TextSecondary` | `NEUTRAL` | Neutral ink |
| `PortalCompaniesSoft` | `Color(0x1F475569)` | `Colors.SurfaceMuted` | `NEUTRAL` | Neutral surface |
| `PortalPharmacists` | `Color(0xFF059669)` | `Colors.Success` | `SUCCESS` | Affirmative/success semantic only |
| `PortalPharmacistsAction` | `Color(0xFF047857)` | `Colors.Success` | `SUCCESS` | Affirmative filled CTA |
| `PortalPharmacistsSoft` | `Color(0x1F059669)` | `Colors.SuccessSurface` | `SUCCESS` | Success chip surface |
| `AuEmerald` | `Color(0xFF10B981)` | `Colors.Success` | `SUCCESS` | Consolidate emerald into Success |
| `AuSuccess` | `Color(0xFF10B981)` | `Colors.Success` | `SUCCESS` | WCAG AA filled green (5.02:1 with white) |
| `AuSuccessText` | `Color(0xFF047857)` | `Colors.SuccessText` | `SUCCESS` | WCAG AA success ink on white & SuccessSurface |
| `SuccessContainer` | `Color(0xFFECFDF5)` | `Colors.SuccessSurface` | `SUCCESS` | Light green semantic container |
| `AuCrimson` | `Color(0xFFEF4444)` | `Colors.Danger` | `DANGER` | Consolidate crimson into WCAG AA Danger |
| `AuDanger` | `Color(0xFFEF4444)` | `Colors.Danger` | `DANGER` | WCAG AA filled red (4.83:1 with white) |
| `AuDangerText` | `Color(0xFFB91C1C)` | `Colors.DangerText` | `DANGER` | WCAG AA error ink on white & DangerSurface |
| `ErrorContainer` | `Color(0xFFFEF2F2)` | `Colors.DangerSurface` | `DANGER` | Light red error container |
| `AuWarning` | `Color(0xFF0891B2)` | `Colors.WarningContent` | `WARNING_NEUTRAL` | No amber and no cyan for warnings: dark bold ink + warning icon |
| `WarningContainer` | `Color(0xFFECFEFF)` | `Colors.WarningSurface` | `WARNING_NEUTRAL` | Neutral light surface (#F8FAFC) instead of cyan/amber tint |
| `AuNavy` | `Color(0xFF0A0F1D)` | `Colors.Background` | `NEUTRAL` | FORBIDDEN as UI screen/button background; migrate surfaces to white and dark ink to TextPrimary |
| `AuNavySurface` | `Color(0xFF0F172A)` | `Colors.SurfaceSubtle` | `NEUTRAL` | FORBIDDEN as app card/sheet background; migrate to light SurfaceSubtle (or VideoOverlay.Scrim over live video only) |
| `LogoObsidianBg` | `Color(0xFF09090B)` | `BrandIdentity.DeepNavy` | `BRAND_IDENTITY_ONLY` | Logo/splash identity only; remove from in-app UI cards |
| `LogoRingBorder` | `Color(0x1AFFFFFF)` | `Colors.Border` | `NEUTRAL` | Neutral hairline border on white app surfaces |

### 2.2 Recursos XML (`res/values/colors.xml`, `res/values-night/colors.xml` y drawables)

| Archivo XML | Recurso | Valor actual | Destino en paleta de marca |
|---|---|---|---|
| `values/colors.xml` | `primary` / `primary_dark` | `#2563EB` / `#1D4ED8` | Azul rey fuera de sistema -> `BrandCyan` (`#009CD8`) o `BrandIdentity.DeepNavy` (`#001B61`) solo para splash/identidad |
| `values/colors.xml` | `secondary` | `#0EA5E9` | Consolidar en `BrandCyan` (CTA primario únicamente) |
| `values/colors.xml` | `background` / `surface` / `splash_background` | `#09090B` / `#141416` / `#09090B` | Fondo app -> `#FFFFFF`; splash -> `BrandIdentity.DeepNavy` (`#001B61`) |
| `values/colors.xml` | `warning` | `#F59E0B` | **ÁMBAR PROHIBIDO** -> eliminar uso; avisos en neutro (`#F8FAFC` + `#050505`) |
| `values/colors.xml` | `success` / `error` | `#22C55E` / `#EF4444` | Migrar a contraste AA: `Success` (`#15803D`) y `Danger` (`#DC2626`) |
| `values/colors.xml` | `notification_countdown_accent` | `#0284C7` | Mantener contrato de notificación / migrar en fase de notificaciones |
| `values-night/colors.xml` | `notification_*` | `#0F172A`, `#38BDF8`, `#94A3B8`, `#F8FAFC` | Exclusivo para notificaciones del sistema en tema oscuro |
| `drawable/ic_launcher_background.xml` | launcher adaptive icon bg | `#FF021736` | Identidad/launcher (`#001B61` zona identidad, fuera de UI) |
| `drawable/ic_doctor_presence.xml`, `ic_response_time.xml`, `ic_shield_priority.xml`, `ic_telemetry_broadcast.xml` | vectores con gradiente/azul `#2563EB` | `#0EA5E9`, `#2563EB` | Unificar a familia redondeada monocromática sin degradados en fases correspondientes |

## 3. Resumen cuantitativo del estado actual fuera del sistema

- **Archivos `.kt` en `presentation/` (excluyendo `AutamedicaTokens.kt`):** `180`
- **Archivos con valores fuera del sistema** (inline `Color(0x...)`, tokens legados `AuNavy`/`AuWarning`/`LogoObsidianBg`, o `Brush.*Gradient`): **`73`**
- **Ocurrencias inline `Color(0x...)` fuera de `theme/`:** **`1045`** (`159` valores hex únicos)
- **Degradados en UI (`Brush.*Gradient`):** **`21` ocurrencias en `14` archivos**
- **Familias de iconos mezcladas:** `Icons.Outlined` (`324`), `Icons.Default` (`197`), `Icons.Filled` (`78`), `Icons.AutoMirrored.Filled` (`54`), `Icons.AutoMirrored.Outlined` (`6`), **`Icons.Rounded` (`0`)**
- **Variantes distintas de `RoundedCornerShape(...)`:** **`27`** (se consolidan a 5 radios en `AutamedicaTokens.Radius`)

### 3.1 Valores inline por categoría fuera de `theme/`

| Categoría | Valores únicos | Ocurrencias | Regla de remediación |
|---|---:|---:|---|
| **AMBER** | 12 | 59 | Eliminar por completo -> `Colors.WarningSurface` + `WarningBorder` + `WarningContent` + icono advertencia |
| **NAVY_DARK** | 19 | 103 | Prohibido en fondos/botones de app -> `Colors.Background` / `SurfaceSubtle` (o `VideoOverlay.Scrim` neutro solo sobre vídeo) |
| **DECORATIVE** | 20 | 35 | Eliminar violetas, teals, rosas y azul rey decorativos -> neutros o semántica verde/rojo según corresponda |
| **CYAN_SKY** | 35 | 205 | Restringir a `Colors.BrandCyan` únicamente en el 1 botón primario por pantalla; el resto pasa a neutros |
| **GREEN** | 25 | 116 | Consolidar 25 tonos de verde en `Colors.Success` / `SuccessSurface` / `SuccessBorder` / `SuccessText` |
| **RED** | 16 | 85 | Consolidar 16 tonos de rojo en `Colors.Danger` / `DangerSurface` / `DangerBorder` / `DangerText` |
| **NEUTRAL** | 32 | 442 | Consolidar 32 neutros inline en `Colors.Background`..`TextMuted` (y `VideoOverlay.*` solo sobre vídeo) |

### 3.2 Degradados en UI detectados (`Brush.*Gradient` — prohibidos en UI)

| Archivo | Ocurrencias | Líneas | Fase objetivo |
|---|---:|---|---|
| `dashboard/DoctorDashboardScreen.kt` | 1 | L1355 | Fase 1 |
| `dashboard/components/DoctorCockpitHeader.kt` | 2 | L153, L195 | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/HealthReserveCard.kt` | 1 | L269 | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/LivePatientRadarDrawer.kt` | 1 | L178 | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/PatientHeroSection.kt` | 1 | L97 | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/UberIncomingDispatchAlert.kt` | 1 | L376 | Fase 1 |
| `incomingcall/IncomingCallActivity.kt` | 3 | L227, L384, L435 | Lockscreen (contrato intacto) |
| `ondemand/DoctorOnDemandScreen.kt` | 1 | L728 | Fase 3 |
| `patients/PatientDetailScreen.kt` | 1 | L1106 | Post-Fase 4 / Limpieza progresiva |
| `patients/continuity/ContinuityStatusScreen.kt` | 1 | L249 | Post-Fase 4 / Limpieza progresiva |
| `pharmacy/components/LiveMedicalPresenceRadar.kt` | 4 | L261, L283, L297, L326 | Fase 3 |
| `videocall/components/DoctorClinicalGuidePanel.kt` | 1 | L199 | Fase 2 |
| `videocall/components/PatientWaitingRoomOverlay.kt` | 2 | L132, L143 | Fase 2 |
| `videocall/components/RemoteAvatarFallback.kt` | 1 | L111 | Fase 2 |

## 4. Inventario completo por pantalla / componente (`presentation/`)

Listado exhaustivo de los **73 archivos** que usan colores inline fuera de `theme/`, tokens legados prohibidos (`AuNavy`, `AuNavySurface`, `AuWarning`, `WarningContainer`, `LogoObsidianBg`, `LogoRingBorder`) o degradados `Brush.*Gradient`.

| Archivo (`presentation/...`) | Inline | Grads | Tokens legados | Categorías y valores hex fuera del sistema | Fase |
|---|---:|---:|---|---|---|
| `appointments/AppointmentsScreen.kt` | 2 | 0 | — | **CYAN_SKY**: `0xFF0284C7`<br>**NEUTRAL**: `0xFFE2E8F0` | Fase 4 |
| `auth/AuthComponents.kt` | 4 | 0 | `LogoObsidianBg`, `LogoRingBorder` | **CYAN_SKY**: `0x140EA5E9`, `0x1F0EA5E9`<br>**NEUTRAL**: `0x99000000`, `0xCC000000` | Post-Fase 4 / Limpieza progresiva |
| `auth/ForgotPasswordScreen.kt` | 0 | 0 | `LogoObsidianBg`, `LogoRingBorder` | — | Post-Fase 4 / Limpieza progresiva |
| `auth/LoginScreen.kt` | 0 | 0 | `LogoObsidianBg`, `LogoRingBorder` | — | Post-Fase 4 / Limpieza progresiva |
| `auth/RegisterScreen.kt` | 4 | 0 | `LogoObsidianBg`, `LogoRingBorder` | **GREEN**: `0xFF4CAF50`, `0xFFE8F5E9` | Post-Fase 4 / Limpieza progresiva |
| `common/InAppDocumentViewerDialog.kt` | 9 | 0 | — | **NAVY_DARK**: `0xE6111827`, `0xFF0F172A`, `0xFF111827`<br>**NEUTRAL**: `0xFF475569`, `0xFF94A3B8`, `0xFFCBD5E1` | Post-Fase 4 / Limpieza progresiva |
| `consultation/ConsultationHubScreen.kt` | 8 | 0 | — | **CYAN_SKY**: `0xFFBAE6FD`, `0xFFF0F9FF`<br>**GREEN**: `0xFF15803D`<br>**NEUTRAL**: `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `consultation/PatientConsultTabScreen.kt` | 1 | 0 | — | **NEUTRAL**: `0xFFF1F5F9` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/DashboardScreen.kt` | 1 | 0 | — | **NEUTRAL**: `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/DoctorDashboardScreen.kt` | 31 | 1 | — | **AMBER**: `0xFF78350F`, `0xFF92400E`, `0xFFB45309`, `0xFFF59E0B`, `0xFFFFFBEB`<br>**NAVY_DARK**: `0xFF0F172A`, `0xFF1E293B`<br>**CYAN_SKY**: `0x1E0EA5E9`, `0xFF0284C7`, `0xFF0EA5E9`, `0xFFE0F2FE`, `0xFFF0F9FF`<br>**GREEN**: `0xFF16C784`, `0xFFECFDF5`, `0xFFF0FDF4`<br>**RED**: `0xFF991B1B`, `0xFFFEF2F2`, `0xFFFF4D4F`<br>**NEUTRAL**: `0x0A000000`, `0xFF334155`, `0xFF475569`, `0xFF64748B`, `0xFF94A3B8`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Fase 1 |
| `dashboard/components/AppointmentCard.kt` | 19 | 0 | — | **AMBER**: `0xFFD97706`, `0xFFFEF3C7`<br>**CYAN_SKY**: `0x330EA5E9`, `0xFF0284C7`, `0xFFE0F2FE`, `0xFFF0F9FF`<br>**GREEN**: `0xFF047857`<br>**NEUTRAL**: `0x3364748B`, `0xFF475569`, `0xFF64748B`, `0xFFF1F5F9`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/AvailableDoctorsCarousel.kt` | 2 | 0 | — | **CYAN_SKY**: `0xFFE0F2FE`<br>**NEUTRAL**: `0xFFF1F5F9` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/ClinicalServicesGrid.kt` | 5 | 0 | — | **NAVY_DARK**: `0xFF09090B`<br>**CYAN_SKY**: `0xFF22D3EE`<br>**NEUTRAL**: `0xFF64748B`, `0xFFE2E8F0`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/CompactServicesSection.kt` | 5 | 0 | — | **CYAN_SKY**: `0xFFF0F9FF`<br>**NEUTRAL**: `0xFFF1F5F9` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/DoctorCockpitHeader.kt` | 18 | 2 | `AuNavy`, `AuNavySurface` | **NAVY_DARK**: `0xFF0F172A`<br>**CYAN_SKY**: `0xFFE0F2FE`, `0xFFF0F9FF`<br>**GREEN**: `0xFF065F46`, `0xFFECFDF5`<br>**NEUTRAL**: `0x0A000000`, `0x15000000`, `0xFF64748B`, `0xFF94A3B8`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/DoctorPharmacyOnDutyCard.kt` | 9 | 0 | `AuNavy`, `AuNavySurface`, `LogoObsidianBg`, `LogoRingBorder` | **NEUTRAL**: `0xFF94A3B8`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/HealthReserveCard.kt` | 38 | 1 | — | **NAVY_DARK**: `0xFF09090B`, `0xFF0F172A`, `0xFF27272A`<br>**CYAN_SKY**: `0x3306B6D4`, `0x6606B6D4`, `0xFF0284C7`, `0xFF06B6D4`, `0xFF38BDF8`, `0xFF67E8F9`<br>**NEUTRAL**: `0x0DFFFFFF`, `0x14FFFFFF`, `0x1FFFFFFF`, `0x26FFFFFF`, `0x33FFFFFF`, `0xFF94A3B8`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/LivePatientRadarDrawer.kt` | 24 | 1 | `AuNavy` | **NAVY_DARK**: `0xFF0F172A`<br>**DECORATIVE**: `0xFFEBF1FF`<br>**CYAN_SKY**: `0xFFE0F2FE`, `0xFFECFEFF`<br>**GREEN**: `0xFFECFDF5`<br>**RED**: `0xFFFEF2F2`<br>**NEUTRAL**: `0x06000000`, `0x0A000000`, `0x10000000`, `0x15000000`, `0xFF334155`, `0xFF64748B`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/NotificationsBottomSheet.kt` | 21 | 0 | — | **AMBER**: `0xFFD97706`, `0xFFFEF3C7`<br>**NAVY_DARK**: `0xFF0F172A`<br>**DECORATIVE**: `0xFF0D9488`, `0xFF6366F1`, `0xFFCCFBF1`, `0xFFEDE9FE`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFFBAE6FD`, `0xFFE0F2FE`<br>**GREEN**: `0xFF10B981`<br>**RED**: `0xFFDC2626`, `0xFFEF4444`<br>**NEUTRAL**: `0xFF334155`, `0xFFF1F5F9`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/OnboardingChecklistSection.kt` | 3 | 0 | — | **GREEN**: `0xFF10B981`<br>**NEUTRAL**: `0xFFCBD5E1`, `0xFFE2E8F0` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/PatientDashboardHeader.kt` | 6 | 0 | — | **NAVY_DARK**: `0xFF1E293B`<br>**RED**: `0xFFDC2626`<br>**NEUTRAL**: `0xFF475569`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/PatientHeroSection.kt` | 5 | 1 | — | **CYAN_SKY**: `0x000369A1`, `0x1A0369A1`, `0x8A0369A1`, `0xFFBAE6FD`, `0xFFF0F9FF` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/PatientWalletBottomSheet.kt` | 14 | 0 | — | **NAVY_DARK**: `0xFF0F172A`<br>**CYAN_SKY**: `0xFF0284C7`<br>**NEUTRAL**: `0xFF334155`, `0xFF64748B`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/ProfileReadinessCompactBanner.kt` | 2 | 0 | — | **DECORATIVE**: `0xFFDBEAFE`<br>**CYAN_SKY**: `0xFFF0F9FF` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/QuickClinicalActionsBar.kt` | 1 | 0 | — | **NEUTRAL**: `0x0A000000` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/ReadinessMetricsSection.kt` | 14 | 0 | — | **NAVY_DARK**: `0xFF0F172A`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFFBAE6FD`, `0xFFF0F9FF`<br>**GREEN**: `0xFF047857`, `0xFFA7F3D0`, `0xFFECFDF5`<br>**NEUTRAL**: `0xFF64748B`, `0xFFE2E8F0`, `0xFFF1F5F9` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/UberIncomingDispatchAlert.kt` | 14 | 1 | — | **NAVY_DARK**: `0xFF090E1A`, `0xFF0F172A`, `0xFF1E293B`<br>**CYAN_SKY**: `0xFF06B6D4`, `0xFF38BDF8`<br>**GREEN**: `0xFF10B981`<br>**RED**: `0xFFEF4444`<br>**NEUTRAL**: `0xFF334155`, `0xFF475569`, `0xFF94A3B8` | Fase 1 |
| `dashboard/components/UpcomingAppointmentHeroCard.kt` | 15 | 0 | — | **NAVY_DARK**: `0xFF0F172A`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFF0EA5E9`, `0xFFECFEFF`, `0xFFF0F9FF`<br>**RED**: `0xFFDC2626`, `0xFFFEF2F2`<br>**NEUTRAL**: `0xFFE2E8F0` | Post-Fase 4 / Limpieza progresiva |
| `dashboard/components/WalletTopupDialog.kt` | 11 | 0 | — | **AMBER**: `0xFF92400E`, `0xFFFDE68A`, `0xFFFFFBEB`<br>**NAVY_DARK**: `0xFF0F172A`<br>**CYAN_SKY**: `0xFF0369A1`, `0xFF38BDF8`, `0xFFE0F2FE`<br>**RED**: `0xFFDC2626`<br>**NEUTRAL**: `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `doctors/accounting/DoctorAccountingScreen.kt` | 1 | 0 | — | **NEUTRAL**: `0xFF64748B` | Post-Fase 4 / Limpieza progresiva |
| `doctors/agenda/DoctorAgendaScreen.kt` | 4 | 0 | — | **NEUTRAL**: `0xFF475569`, `0xFFE2E8F0`, `0xFFF1F5F9` | Fase 4 |
| `doctors/agenda/components/AppointmentDetailsBottomSheet.kt` | 38 | 0 | — | **AMBER**: `0xFFD97706`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFF0369A1`, `0xFFBAE6FD`, `0xFFE0F2FE`<br>**GREEN**: `0xFF047857`, `0xFF059669`, `0xFF166534`, `0xFFA7F3D0`, `0xFFDCFCE7`, `0xFFF0FDF4`<br>**NEUTRAL**: `0xFF334155`, `0xFF475569`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Fase 4 |
| `doctors/agenda/components/AppointmentListItem.kt` | 5 | 0 | — | **GREEN**: `0xFF86EFAC`, `0xFFA7F3D0`, `0xFFECFDF5`, `0xFFF0FDF4`<br>**NEUTRAL**: `0xFFF1F5F9` | Fase 4 |
| `doctors/agenda/components/AppointmentStatusBadge.kt` | 14 | 0 | — | **AMBER**: `0xFFB45309`, `0xFFFEF3C7`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFFE0F2FE`<br>**GREEN**: `0xFF047857`, `0xFFD1FAE5`<br>**RED**: `0xFFB91C1C`, `0xFFFEE2E2`<br>**NEUTRAL**: `0xFF334155`, `0xFF475569`, `0xFFF1F5F9` | Fase 4 |
| `doctors/agenda/components/AvailabilityEditor.kt` | 18 | 0 | — | **AMBER**: `0xFF92400E`, `0xFFB45309`, `0xFFD97706`, `0xFFFDE68A`, `0xFFFEF3C7`, `0xFFFFFBEB`<br>**GREEN**: `0xFF047857`, `0xFF059669`, `0xFFD1FAE5`<br>**RED**: `0xFFEF4444`, `0xFFFECACA`, `0xFFFEF2F2`<br>**NEUTRAL**: `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Fase 4 |
| `doctors/agenda/components/ClinicalContextSummary.kt` | 7 | 0 | — | **AMBER**: `0xFFB45309`, `0xFFD97706`, `0xFFFDE68A`, `0xFFFFFBEB`<br>**RED**: `0xFFB91C1C`, `0xFFFECACA`, `0xFFFEF2F2` | Fase 4 |
| `doctors/agenda/components/CreateDoctorAppointmentBottomSheet.kt` | 23 | 0 | — | **CYAN_SKY**: `0xFFE0F2FE`<br>**GREEN**: `0xFF15803D`, `0xFF16A34A`, `0xFF86EFAC`, `0xFFF0FDF4`<br>**RED**: `0xFFFECACA`, `0xFFFEF2F2`<br>**NEUTRAL**: `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Fase 4 |
| `doctors/agenda/components/DoctorTimelineView.kt` | 16 | 0 | — | **CYAN_SKY**: `0xFF0284C7`, `0xFFE0F2FE`<br>**GREEN**: `0xFF15803D`, `0xFF16A34A`, `0xFF86EFAC`, `0xFFF0FDF4`<br>**NEUTRAL**: `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC`, `0xFFFAFAFA`, `0xFFFFFFFF` | Fase 4 |
| `doctors/agenda/components/ThirtyDayWaffleCalendar.kt` | 22 | 0 | — | **NAVY_DARK**: `0xFF09090B`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFF0369A1`, `0xFF38BDF8`, `0xFFE0F2FE`<br>**NEUTRAL**: `0xFF334155`, `0xFF475569`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Fase 4 |
| `doctors/agenda/components/TurnoActualHeroCard.kt` | 9 | 0 | — | **CYAN_SKY**: `0xFF0284C7`, `0xFF0369A1`, `0xFFBAE6FD`, `0xFFE0F2FE`, `0xFFF0F9FF`<br>**NEUTRAL**: `0xFFE2E8F0`, `0xFFF1F5F9` | Fase 4 |
| `doctors/agenda/components/WeekDaySelectorStrip.kt` | 1 | 0 | — | **NEUTRAL**: `0xFFE2E8F0` | Fase 4 |
| `doctors/components/MemedPrescriberWebView.kt` | 7 | 0 | — | **NAVY_DARK**: `0xFF0F172A`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFF0EA5E9`<br>**NEUTRAL**: `0xFF334155`, `0xFF64748B`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `doctors/prescriptions/DoctorDocumentsTabScreen.kt` | 1 | 0 | — | **NEUTRAL**: `0xFFF1F5F9` | Post-Fase 4 / Limpieza progresiva |
| `doctors/prescriptions/DoctorPrescriptionsScreen.kt` | 1 | 0 | — | **CYAN_SKY**: `0xFF0284C7` | Post-Fase 4 / Limpieza progresiva |
| `doctors/signature/DoctorSignatureScreen.kt` | 29 | 0 | — | **AMBER**: `0xFF92400E`, `0xFFFEF3C7`<br>**NAVY_DARK**: `0xFF0F172A`, `0xFF1E3A8A`<br>**DECORATIVE**: `0xFF0F766E`, `0xFF1D4ED8`, `0xFFBFDBFE`, `0xFFEFF6FF`<br>**GREEN**: `0xFF166534`, `0xFFDCFCE7`<br>**NEUTRAL**: `0xFF475569`, `0xFF94A3B8`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `documents/ClinicalDocumentsScreen.kt` | 1 | 0 | — | **RED**: `0xFFFEE2E2` | Post-Fase 4 / Limpieza progresiva |
| `health/AnamnesisFormScreen.kt` | 20 | 0 | — | **NAVY_DARK**: `0xFF09090B`, `0xFF18181B`, `0xFF1E293B`<br>**DECORATIVE**: `0xFF1D4ED8`<br>**GREEN**: `0xFF14532D`, `0xFF15803D`, `0xFF16A34A`, `0xFFDCFCE7`<br>**RED**: `0xFF7F1D1D`, `0xFFB91C1C`, `0xFFDC2626`<br>**NEUTRAL**: `0xFFE2E8F0` | Post-Fase 4 / Limpieza progresiva |
| `health/HealthReserveDetailScreen.kt` | 53 | 0 | — | **NAVY_DARK**: `0xFF09090B`, `0xFF0F172A`, `0xFF1E293B`, `0xFF27272A`<br>**DECORATIVE**: `0xFF8B5CF6`<br>**CYAN_SKY**: `0x260EA5E9`, `0x330EA5E9`, `0x4D0EA5E9`, `0xFF0EA5E9`, `0xFF38BDF8`<br>**GREEN**: `0xFF059669`, `0xFF064E3B`, `0xFF10B981`, `0xFF34D399`, `0xFFD1FAE5`<br>**NEUTRAL**: `0x0DFFFFFF`, `0x14FFFFFF`, `0x24FFFFFF`, `0xFF334155`, `0xFF64748B`, `0xFF94A3B8`, `0xFFCBD5E1` | Post-Fase 4 / Limpieza progresiva |
| `health/HealthScreen.kt` | 10 | 0 | — | **NAVY_DARK**: `0xFF0C4A6E`, `0xFF0F172A`, `0xFF172554`<br>**DECORATIVE**: `0xFF1D4ED8`, `0xFF2E1065`<br>**GREEN**: `0xFF052E16`, `0xFF14532D`<br>**RED**: `0xFF7F1D1D`, `0xFFB91C1C` | Post-Fase 4 / Limpieza progresiva |
| `health/PreventiveHealthScreen.kt` | 8 | 0 | `AuWarning`, `WarningContainer` | **AMBER**: `0xFFFDE68A`<br>**DECORATIVE**: `0xFFD8B4FE`<br>**CYAN_SKY**: `0xFF7DD3FC`<br>**GREEN**: `0xFF065F46`, `0xFF6EE7B7`<br>**RED**: `0xFF2B1517`, `0xFF5F2026`, `0xFFFCA5A5` | Post-Fase 4 / Limpieza progresiva |
| `incomingcall/IncomingCallActivity.kt` | 16 | 3 | — | **NAVY_DARK**: `0xFF09090B`, `0xFF0F172A`, `0xFF1E293B`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFF0369A1`, `0xFF0EA5E9`, `0xFF38BDF8`<br>**GREEN**: `0xFF16A34A`, `0xFF22C55E`<br>**RED**: `0xFFDC2626`<br>**NEUTRAL**: `0x1AFFFFFF`, `0x33FFFFFF`, `0x66000000`, `0xFF94A3B8`, `0xFFF1F5F9` | Lockscreen (contrato intacto) |
| `main/MainScreen.kt` | 5 | 0 | `LogoObsidianBg`, `LogoRingBorder` | **CYAN_SKY**: `0x1F0EA5E9`<br>**NEUTRAL**: `0xFF64748B` | Post-Fase 4 / Limpieza progresiva |
| `ondemand/DoctorOnDemandScreen.kt` | 14 | 1 | `AuNavy` | **DECORATIVE**: `0xFFE11D48`<br>**GREEN**: `0xFF065F46`, `0xFFECFDF5`<br>**RED**: `0xFFB91C1C`, `0xFFFECACA`, `0xFFFEF2F2`<br>**NEUTRAL**: `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Fase 3 |
| `patients/PatientDetailScreen.kt` | 11 | 1 | — | **AMBER**: `0xFF92400E`, `0xFFD97706`, `0xFFFEF3C7`<br>**GREEN**: `0xFF065F46`, `0xFFA7F3D0`, `0xFFECFDF5` | Post-Fase 4 / Limpieza progresiva |
| `patients/PatientsScreen.kt` | 1 | 0 | — | **CYAN_SKY**: `0xFFE0F2FE` | Post-Fase 4 / Limpieza progresiva |
| `patients/continuity/ContinuityStatusScreen.kt` | 56 | 1 | — | **AMBER**: `0x33F59E0B`, `0xFFF59E0B`, `0xFFFFFBEB`<br>**NAVY_DARK**: `0xFF0F172A`, `0xFF1E293B`<br>**CYAN_SKY**: `0x330284C7`, `0xFF0284C7`, `0xFFF0F9FF`<br>**GREEN**: `0x3310B981`, `0xFF10B981`, `0xFFECFDF5`<br>**RED**: `0x33EF4444`, `0xFF991B1B`, `0xFFEF4444`, `0xFFFEF2F2`<br>**NEUTRAL**: `0x26FFFFFF`, `0xFF475569`, `0xFF64748B`, `0xFF94A3B8`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `pharmacy/PharmacyIntakeScreen.kt` | 1 | 0 | `AuNavy` | **RED**: `0xFFFEF2F2` | Fase 3 |
| `pharmacy/components/LiveMedicalPresenceRadar.kt` | 2 | 4 | `AuNavy` | **CYAN_SKY**: `0xFF38BDF8`<br>**GREEN**: `0xFF065F46` | Fase 3 |
| `prescriptions/PrescriptionsScreen.kt` | 102 | 0 | — | **AMBER**: `0xFFB45309`, `0xFFFEF3C7`<br>**NAVY_DARK**: `0xFF0C4A6E`, `0xFF0F172A`, `0xFF1E293B`<br>**DECORATIVE**: `0xFFEFF6FF`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFF0369A1`, `0xFFE0F2FE`, `0xFFF0F9FF`<br>**GREEN**: `0xFF15803D`, `0xFF16A34A`, `0xFFDCFCE7`<br>**RED**: `0xFFB91C1C`, `0xFFDC2626`, `0xFFFEE2E2`<br>**NEUTRAL**: `0xFF334155`, `0xFF475569`, `0xFF64748B`, `0xFF737373`, `0xFF94A3B8`, `0xFFA3A3A3`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF5F5F5`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `prescriptions/components/MedicalOrdersSection.kt` | 4 | 0 | — | **GREEN**: `0xFF15803D`<br>**NEUTRAL**: `0xFFF1F5F9`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `profile/AvatarPickerHelper.kt` | 1 | 0 | — | **NAVY_DARK**: `0xFF0F172A` | Post-Fase 4 / Limpieza progresiva |
| `profile/PatientProfileScreen.kt` | 27 | 0 | — | **NAVY_DARK**: `0xFF0F172A`<br>**GREEN**: `0xFF15803D`<br>**RED**: `0xFFDC2626`<br>**NEUTRAL**: `0xFF334155`, `0xFF475569`, `0xFF64748B`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `profile/RenaperIdentityCard.kt` | 17 | 0 | — | **AMBER**: `0xFF92400E`, `0xFFFDE68A`, `0xFFFFFBEB`<br>**NAVY_DARK**: `0xFF1E40AF`<br>**DECORATIVE**: `0xFFBFDBFE`, `0xFFEFF6FF`<br>**GREEN**: `0xFF166534`, `0xFFBBF7D0`, `0xFFF0FDF4`<br>**NEUTRAL**: `0xFFE2E8F0`, `0xFFF8FAFC` | Post-Fase 4 / Limpieza progresiva |
| `videocall/VideoCallScreen.kt` | 18 | 0 | — | **AMBER**: `0x66FCD34D`, `0xD9B45309`<br>**NAVY_DARK**: `0xD90F172A`, `0xFF0F172A`, `0xFF1E293B`<br>**CYAN_SKY**: `0x6638BDF8`, `0xCC0284C7`, `0xFF38BDF8`, `0xFFE0F2FE`<br>**NEUTRAL**: `0x26FFFFFF`, `0x33FFFFFF`, `0x99000000`, `0xFF94A3B8` | Fase 2 |
| `videocall/components/CallActionsOverflowSheet.kt` | 14 | 0 | — | **NAVY_DARK**: `0xFF0F172A`<br>**CYAN_SKY**: `0xFF06B6D4`, `0xFF38BDF8`<br>**RED**: `0xFFEF4444`<br>**NEUTRAL**: `0x14FFFFFF`, `0x1FFFFFFF`, `0xFF94A3B8` | Fase 2 |
| `videocall/components/CallControlsBar.kt` | 7 | 0 | — | **NAVY_DARK**: `0xA80F172A`<br>**DECORATIVE**: `0xFF0D9488`<br>**CYAN_SKY**: `0x4DE0F2FE`, `0xFF0284C7`<br>**NEUTRAL**: `0x1AFFFFFF`, `0x26FFFFFF` | Fase 2 |
| `videocall/components/CallTopBar.kt` | 16 | 0 | — | **AMBER**: `0xFFF59E0B`, `0xFFFBBF24`<br>**NAVY_DARK**: `0xA80F172A`<br>**CYAN_SKY**: `0x4DE0F2FE`, `0xFF38BDF8`<br>**GREEN**: `0xFF10B981`<br>**RED**: `0x33EF4444`, `0x66EF4444`, `0xFFEF4444`, `0xFFF87171`, `0xFFFCA5A5`, `0xFFFECACA`<br>**NEUTRAL**: `0x33FFFFFF`, `0xFFE2E8F0` | Fase 2 |
| `videocall/components/ClinicalHudLayer.kt` | 17 | 0 | — | **NAVY_DARK**: `0x8C1E293B`, `0xB80F172A`<br>**DECORATIVE**: `0x662DD4BF`, `0xFF0D9488`, `0xFFCCFBF1`<br>**CYAN_SKY**: `0x38E0F2FE`, `0x4DE0F2FE`, `0xFF0284C7`, `0xFF06B6D4`, `0xFF38BDF8`, `0xFFE0F2FE`<br>**GREEN**: `0xFF22C55E`<br>**RED**: `0xFFEF4444`, `0xFFFCA5A5`<br>**NEUTRAL**: `0x22FFFFFF`, `0xFFCBD5E1`, `0xFFF1F5F9` | Fase 2 |
| `videocall/components/DoctorClinicalGuidePanel.kt` | 36 | 1 | — | **NAVY_DARK**: `0xA80F172A`<br>**DECORATIVE**: `0x260D9488`, `0x662DD4BF`, `0x665EEAD4`, `0xFF0D9488`, `0xFF2DD4BF`, `0xFF5EEAD4`, `0xFFCCFBF1`<br>**CYAN_SKY**: `0x2438BDF8`, `0x2606B6D4`, `0x33E0F2FE`, `0x4DE0F2FE`, `0x6606B6D4`, `0x66E0F2FE`, `0xFF0284C7`, `0xFF06B6D4`, `0xFF38BDF8`, `0xFFE0F2FE`<br>**RED**: `0x33EF4444`, `0x80EF4444`, `0xFFEF4444`, `0xFFFCA5A5`, `0xFFFECACA`<br>**NEUTRAL**: `0x22FFFFFF`, `0x4DFFFFFF`, `0xFFCBD5E1`, `0xFFF1F5F9` | Fase 2 |
| `videocall/components/PatientPreconsultationSection.kt` | 46 | 0 | — | **NAVY_DARK**: `0xFF0F172A`<br>**CYAN_SKY**: `0xFF0284C7`, `0xFFE0F2FE`<br>**GREEN**: `0xFF10B981`, `0xFF15803D`, `0xFF86EFAC`, `0xFFF0FDF4`<br>**RED**: `0xFFDC2626`, `0xFFEF4444`, `0xFFFCA5A5`, `0xFFFEE2E2`, `0xFFFEF2F2`<br>**NEUTRAL**: `0xFF334155`, `0xFF475569`, `0xFF64748B`, `0xFF94A3B8`, `0xFFCBD5E1`, `0xFFE2E8F0`, `0xFFF1F5F9`, `0xFFF8FAFC` | Fase 2 |
| `videocall/components/PatientWaitingRoomOverlay.kt` | 36 | 2 | — | **NAVY_DARK**: `0xCC0F172A`, `0xEB0A1324`<br>**CYAN_SKY**: `0x3338BDF8`, `0x4D38BDF8`, `0xFF0284C7`, `0xFF38BDF8`<br>**GREEN**: `0x4D10B981`, `0xFF10B981`, `0xFF22C55E`<br>**RED**: `0xFFDC2626`<br>**NEUTRAL**: `0x1FFFFFFF`, `0x26FFFFFF`, `0x33FFFFFF`, `0x66000000`, `0x88000000`, `0xFF94A3B8`, `0xFFE2E8F0`, `0xFFF1F5F9` | Fase 2 |
| `videocall/components/RemoteAvatarFallback.kt` | 22 | 1 | — | **AMBER**: `0x33F59E0B`, `0xFFF59E0B`<br>**NAVY_DARK**: `0x801E293B`, `0xFF0F172A`, `0xFF1E293B`<br>**DECORATIVE**: `0xFFF43F5E`<br>**CYAN_SKY**: `0xFF38BDF8`<br>**RED**: `0xFFDC2626`<br>**NEUTRAL**: `0x08FFFFFF`, `0x0DFFFFFF`, `0x26FFFFFF`, `0x33FFFFFF`, `0xFF334155`, `0xFF94A3B8`, `0xFFF8FAFC` | Fase 2 |
| `videocall/components/VideoRenderer.kt` | 2 | 0 | — | **CYAN_SKY**: `0x2238BDF8`, `0xFF38BDF8` | Fase 2 |
