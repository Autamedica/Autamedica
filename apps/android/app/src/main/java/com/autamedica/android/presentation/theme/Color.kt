package com.autamedica.android.presentation.theme

import androidx.compose.ui.graphics.Color

// AutaMedica brand colors — matching landing page (dark palette)
// Source: apps/web/src/styles/globals.css

// Core light surfaces (matching Web globals.css / auth.css)
val AuBackground = Color(0xFFFFFFFF)       // --au-bg (clean white)
val AuSurface = Color(0xFFF8FBFF)          // --au-surface (ice white)
val AuSurfaceElevated = Color(0xFFFFFFFF) // elevated card / auth surface
val AuSurfaceHover = Color(0xFFEEF6FF)     // --au-surface-hover
val AuHover = Color(0xFFF3F8FF)            // --au-hover

// Elevation shadows (auth cards / logo)
val AuShadowAmbient = Color(0x99000000)
val AuShadowSpot = Color(0xCC000000)
val AuShadowAccentAmbient = Color(0x140EA5E9) // sky-500 shadow, 8%
val AuShadowAccentSpot = Color(0x1F0EA5E9) // sky-500 shadow, 12%

// Borders with subtle sky tint
val AuBorder = Color(0x1F0EA5E9)           // rgba(14, 165, 233, 0.12)
val AuBorderHover = Color(0x3D0EA5E9)      // rgba(14, 165, 233, 0.24)

// Text hierarchy (high contrast clinical)
val AuTextPrimary = Color(0xFF050505)      // --au-text-primary
val AuTextSecondary = Color(0xFF334155)    // --au-text-secondary (slate-700)
val AuTextTertiary = Color(0xFF64748B)     // --au-text-tertiary (slate-500)

// Accent
val AuAccent = Color(0xFF0EA5E9)           // --au-accent (sky-500)
val AuAccentSoft = Color(0x1F0EA5E9)       // rgba(14, 165, 233, 0.12)

// Portal-specific accent colors (matching web role themes)
val PortalPatients = Color(0xFF0EA5E9)        // --portal-patients (sky-500)
// Interactive accents provide >= 4.5:1 contrast for white button labels.
val PortalPatientsAction = Color(0xFF0369A1)  // 5.93:1 white contrast
val PortalDoctorsAction = Color(0xFF0369A1)   // 5.93:1 white contrast (sky-700)
val PortalPharmacistsAction = Color(0xFF15803D) // green-700 (5.02:1 white contrast, zero emerald)
val PortalPatientsSoft = Color(0xFFE0F2FE)    // sky-100 (solid light surface, zero alpha bleed)
val PortalDoctors = Color(0xFF0EA5E9)         // --portal-doctors (sky-500 brand palette; use PortalDoctorsAction for AA white text)
val PortalDoctor = PortalDoctors
val PortalDoctorsSoft = Color(0xFFE0F2FE)     // sky-100
val PortalDoctorSoft = PortalDoctorsSoft
val PortalPharmacists = Color(0xFF15803D)     // green-700 (5.02:1 on white, AA compliant)
val PortalPharmacistsSoft = Color(0xFFF0FDF4) // green-50
val PortalCompanies = Color(0xFF475569)       // --portal-companies (slate-600)
val PortalCompaniesSoft = Color(0xFFF1F5F9)   // slate-100

// Logo Obsidian Jewel (matching Web AuthLogo bg-zinc-950)
val LogoObsidianBg = Color(0xFF09090B)
val LogoRingBorder = Color(0x1AFFFFFF)

// Legacy aliases routed to sky-blue & neutral tokens (zero cyan/navy/amber in UI)
val AuNavy = Color(0xFFFFFFFF)             // Migrated to pure white canvas
val AuNavySurface = Color(0xFFF8FAFC)      // Migrated to neutral SurfaceSubtle
val AuCyan = Color(0xFF0095E8)             // Migrated to BrandCeleste (sky blue, zero cyan)
val AuCyanDeep = Color(0xFF0369A1)         // Migrated to SkyAction (5.93:1 on white)
val AuCyanSoft = Color(0xFFE0F2FE)         // Migrated to RxSurface (sky-100)
val AuEmerald = Color(0xFF15803D)          // Migrated to Success (5.02:1 on white)
val AuCrimson = Color(0xFFDC2626)          // Migrated to Danger (4.83:1 with white)

// Semantic
val AuSuccess = Color(0xFF15803D)          // Green 700 (5.02:1 on white)
val AuSuccessText = Color(0xFF15803D)      // Green 700 (5.02:1 on white, 4.79:1 on SuccessSurface)
val AuWarning = Color(0xFF050505)          // Neutral dark ink (Zero-Amber & Zero-Cyan Gate)
val AuDanger = Color(0xFFDC2626)           // Red 600 (4.83:1 with white)
val AuDangerText = Color(0xFFB91C1C)       // Red 700 (6.47:1 on white, 5.91:1 on DangerSurface)
val AuInputBorder = Color(0xFF64748B)      // Slate 500 (4.76:1 on white, >= 3:1 UI contrast)

// Semantic containers
val SuccessContainer = Color(0xFFF0FDF4)   // green-50
val WarningContainer = Color(0xFFF8FAFC)   // neutral slate-50 (Zero-Amber & Zero-Cyan Gate)
val ErrorContainer = Color(0xFFFEF2F2)     // red-50

// Blue primary (from shared design system — used in portals/buttons)
val Primary = Color(0xFF0EA5E9)            // AutaMedica sky-500 (brand palette; use PrimaryDark/SkyAction for AA white text)
val PrimaryDark = Color(0xFF075985)        // AutaMedica sky-800
val PrimaryLight = Color(0xFF38BDF8)       // AutaMedica sky-400
val PrimaryContainer = Color(0xFFE0F2FE)   // sky-100

// Role accent (doctor role)
val Tertiary = Color(0xFF0369A1)           // AutaMedica sky-700
val TertiaryContainer = Color(0xFFE0F2FE)  // sky-100

// Sky accent (patient role)
val Secondary = Color(0xFF0369A1)          // AutaMedica sky-700
val SecondaryDark = Color(0xFF075985)      // AutaMedica sky-800
val SecondaryContainer = Color(0xFFE0F2FE) // sky-100

// Pure white for on-dark text
val OnPrimary = Color(0xFFFFFFFF)

// ── Light theme fallbacks (for potential future light mode) ──
val LightBackground = Color(0xFFF8FAFC)
val LightSurface = Color(0xFFFFFFFF)
val LightOnBackground = Color(0xFF050505)
val LightOnSurface = Color(0xFF334155)
