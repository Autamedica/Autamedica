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
val PortalDoctorsAction = Color(0xFF0284C7)   // AutaMedica sky-600
val PortalPharmacistsAction = Color(0xFF047857) // 5.48:1 white contrast
val PortalPatientsSoft = Color(0x1F0EA5E9)    // rgba(14, 165, 233, 0.12)
val PortalDoctors = Color(0xFF0EA5E9)         // --portal-doctors (sky-500)
val PortalDoctor = PortalDoctors
val PortalDoctorsSoft = Color(0x1F0EA5E9)     // rgba(14, 165, 233, 0.12)
val PortalDoctorSoft = PortalDoctorsSoft
val PortalPharmacists = Color(0xFF059669)     // --portal-pharmacists (emerald-600)
val PortalPharmacistsSoft = Color(0x1F059669) // rgba(5, 150, 105, 0.12)
val PortalCompanies = Color(0xFF475569)       // --portal-companies (slate-600)
val PortalCompaniesSoft = Color(0x1F475569)   // rgba(71, 85, 105, 0.12)

// Logo Obsidian Jewel (matching Web AuthLogo bg-zinc-950)
val LogoObsidianBg = Color(0xFF09090B)
val LogoRingBorder = Color(0x1AFFFFFF)

// Zero-Yellow Gate & High-Frequency Brand Tokens
val AuNavy = Color(0xFF0A0F1D)             // Deep Navy 950
val AuNavySurface = Color(0xFF0F172A)      // Deep Navy 900
val AuCyan = Color(0xFF06B6D4)             // Clinical Cyan 500
val AuCyanDeep = Color(0xFF0891B2)         // Clinical Cyan 600
val AuCyanSoft = Color(0x1F06B6D4)         // Clinical Cyan 12%
val AuEmerald = Color(0xFF10B981)          // Clinical Emerald (Success/Online)
val AuCrimson = Color(0xFFEF4444)          // Clinical Crimson (Alert/Danger/Decline)

// Semantic
val AuSuccess = Color(0xFF10B981)          // Emerald 500
val AuSuccessText = Color(0xFF047857)      // Emerald 700 (>= 5.4:1 on white)
val AuWarning = Color(0xFF0891B2)          // Clinical Cyan (Zero-Yellow Gate compliant)
val AuDanger = Color(0xFFEF4444)           // Crimson 500
val AuDangerText = Color(0xFFB91C1C)       // Red 700 (6.47:1 on white, 5.6:1 on red-50)
val AuInputBorder = Color(0xFF64748B)      // Slate 500 (4.76:1 on white, >= 3:1 UI contrast)

// Semantic containers
val SuccessContainer = Color(0xFFECFDF5)   // emerald-50
val WarningContainer = Color(0xFFECFEFF)   // cyan-50 (Zero-Yellow Gate compliant)
val ErrorContainer = Color(0xFFFEF2F2)     // red-50

// Blue primary (from shared design system — used in portals/buttons)
val Primary = Color(0xFF0EA5E9)            // AutaMedica sky-500
val PrimaryDark = Color(0xFF0369A1)        // AutaMedica sky-700
val PrimaryLight = Color(0xFF38BDF8)       // AutaMedica sky-400
val PrimaryContainer = Color(0xFFE0F2FE)   // sky-100

// Violet accent (doctor role)
val Tertiary = Color(0xFF0EA5E9)           // AutaMedica sky-500
val TertiaryContainer = Color(0xFFE0F2FE)  // sky-100

// Sky accent (patient role)
val Secondary = Color(0xFF0EA5E9)          // am-patient-500
val SecondaryDark = Color(0xFF0284C7)      // am-patient-600
val SecondaryContainer = Color(0xFFE0F2FE) // sky-100

// Pure white for on-dark text
val OnPrimary = Color(0xFFFFFFFF)

// ── Light theme fallbacks (for potential future light mode) ──
val LightBackground = Color(0xFFF8FAFC)
val LightSurface = Color(0xFFFFFFFF)
val LightOnBackground = Color(0xFF0F172A)
val LightOnSurface = Color(0xFF1E293B)
