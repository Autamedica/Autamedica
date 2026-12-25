package com.autamedica.android.presentation.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Centralized Design System foundation for the AutaMedica Android UI redesign (Phase 0).
 *
 * Non-negotiable brand & visual hierarchy contracts:
 * - Pure white app canvas ([Colors.Background]) with crisp neutral grays so vivid semantic colors
 *   read cleanly with generous breathing room and hierarchy.
 * - Brand sky blue ([Colors.BrandCeleste] / [Colors.SkyAction]) anchors primary brand and
 *   prescription actions — NEVER cyan, teal, or emerald.
 * - Distinct semantic colors per clinical document and function (Figma file `6DprZ1ick6ODeG9iwEVFxp`):
 *   sky blue for Receitas ([Colors.RxVivid]), vivid green for Atestados ([Colors.CertificateVivid]),
 *   vivid violet for Exames/Orders ([Colors.OrdersVivid]), vivid cobalt for Imaging ([Colors.ImagingVivid]),
 *   vivid crimson for Cardiology ([Colors.CardioVivid]), and vivid magenta for Other orders ([Colors.OtherOrdersVivid]).
 * - Deep logo navy ([BrandIdentity.DeepNavy], `#001B61`) is isolated to logo, splash, and brand
 *   identity only — NEVER as a screen background, card surface, or interactive button.
 * - Green ([Colors.Success]) is strictly affirmative / success / certificates.
 * - Red ([Colors.Danger]) is strictly negative / destructive / danger (hangup is filled red, largest).
 * - Warning / pending carries NO amber or yellow: neutral light surface + bold dark ink
 *   + warning icon ([Colors.WarningSurface], [Colors.WarningBorder], [Colors.WarningContent]).
 * - No UI gradients and no decorative per-screen accent colors. Color is meaning, not decoration.
 * - Every status pairs icon + text label (never color-only).
 * - Pill-shaped buttons ([Shapes.Pill]), >= 48 dp touch target ([Sizing.MinTouchTarget]), strictly
 *   3 tiers ([ButtonTier.PRIMARY], [ButtonTier.SECONDARY], [ButtonTier.TEXT]).
 * - Single rounded icon family: `Icons.Rounded.*` / `Icons.AutoMirrored.Rounded.*` (active filled)
 *   and `Icons.Outlined.*` / `Icons.AutoMirrored.Outlined.*` (inactive line). Never mix `Default`,
 *   `Filled`, `Sharp`, or `TwoTone`.
 *
 * Phase 0 introduces this foundation and its legacy-to-brand inventory without altering the visual
 * appearance of existing screens. Screens adopt [AutamedicaTokens] progressively in Phases 1–5.
 */
@Immutable
object AutamedicaTokens {

    /**
     * Brand identity colors intentionally excluded from UI surface/button palettes.
     */
    @Immutable
    object BrandIdentity {
        /** Deep navy from the official AutaMedica logo (`#001B61`). Logo, splash, and identity ONLY. */
        val DeepNavy: Color = Color(0xFF001B61)
    }

    /**
     * Semantic UI color tokens for light-canvas screens.
     * Every foreground/background pair satisfies WCAG 2.1 AA (>= 4.5:1 text, >= 3.0:1 UI components).
     */
    @Immutable
    object Colors {
        // ── Brand Primary Sky Accent (strictly sky blue, zero cyan/teal) ──
        /** Vivid sky celeste primary CTA (`#0095E8`, `3.25:1` vs white, `6.27:1` with [OnBrandCeleste]). */
        val BrandCeleste: Color = Color(0xFF0095E8)

        /** Pressed sky-600 state for primary celeste CTA (`#0284C7`, `4.10:1` vs white, `4.98:1` with [OnBrandCeleste]). */
        val BrandCelestePressed: Color = Color(0xFF0284C7)

        /** High-contrast dark ink placed on [BrandCeleste] (`6.27:1` WCAG AA). */
        val OnBrandCeleste: Color = Color(0xFF050505)

        /** Compatibility alias pointing to [BrandCeleste] (zero cyan). */
        val BrandCyan: Color = BrandCeleste

        /** Compatibility alias pointing to [BrandCelestePressed] (zero cyan). */
        val BrandCyanPressed: Color = BrandCelestePressed

        /** Compatibility alias pointing to [OnBrandCeleste]. */
        val OnBrandCyan: Color = OnBrandCeleste

        // ── Semantic: Affirmative / Success (confirm, accept, save, available, paid, created) ──
        /** Filled affirmative action & strong indicator (`5.02:1` with [OnSuccess]). */
        val Success: Color = Color(0xFF15803D)

        /** Label & icon on [Success]. */
        val OnSuccess: Color = Color(0xFFFFFFFF)

        /** Subtle green container for confirmed chips/status pills. */
        val SuccessSurface: Color = Color(0xFFF0FDF4)

        /** Subtle green border for confirmed chips/status pills. */
        val SuccessBorder: Color = Color(0xFFBBF7D0)

        /** High-contrast green label & icon on white (`5.02:1`) and [SuccessSurface] (`4.79:1`). */
        val SuccessText: Color = Color(0xFF15803D)

        // ── Semantic: Negative / Danger (cancel, delete, hangup, error, unavailable) ──
        /** Filled destructive / danger action (`4.83:1` with [OnDanger]). */
        val Danger: Color = Color(0xFFDC2626)

        /** Label & icon on [Danger]. */
        val OnDanger: Color = Color(0xFFFFFFFF)

        /** Subtle red container for error banners/chips. */
        val DangerSurface: Color = Color(0xFFFEF2F2)

        /** Subtle red border for error banners/chips. */
        val DangerBorder: Color = Color(0xFFFECACA)

        /** High-contrast red label & icon on white (`6.47:1`) and [DangerSurface] (`5.91:1`). */
        val DangerText: Color = Color(0xFFB91C1C)

        // ── Neutrals (majority of every screen) ──
        /** Pure white app canvas. */
        val Background: Color = Color(0xFFFFFFFF)

        /** Elevated cards & sheets on white canvas (differentiated by [Border]). */
        val Surface: Color = Color(0xFFFFFFFF)

        /** Soft neutral fill for subtle cards, neutral chips, and warning banners. */
        val SurfaceSubtle: Color = Color(0xFFF8FAFC)

        /** Recessed neutral fill for inactive pills and disabled containers. */
        val SurfaceMuted: Color = Color(0xFFF1F5F9)

        /** Hairline divider and resting card border. */
        val Border: Color = Color(0xFFE2E8F0)

        /** Emphasized neutral border for banners and secondary containers. */
        val BorderStrong: Color = Color(0xFFCBD5E1)

        /** Interactive outline for secondary pill buttons & inputs (`4.76:1` on white, >= 3:1 WCAG 1.4.11). */
        val BorderInteractive: Color = Color(0xFF64748B)

        /** Primary dark ink (`20.38:1` on white). */
        val TextPrimary: Color = Color(0xFF050505)

        /** Secondary body ink (`10.35:1` on white). */
        val TextSecondary: Color = Color(0xFF334155)

        /** Muted caption & inactive icon/label ink (`7.6:1` on white, `7.1:1` on [SurfaceSubtle]). */
        val TextMuted: Color = Color(0xFF475569)

        // ── Figma Vivid Functional Tokens (file 6DprZ1ick6ODeG9iwEVFxp) ──
        /** Vivid sky celeste icon badge for Prescriptions (`#0095E8`). */
        val RxVivid: Color = BrandCeleste

        /** Soft celeste chip/banner surface (`#E0F2FE`). */
        val RxSurface: Color = Color(0xFFE0F2FE)

        /** Soft celeste chip/banner border (`#BAE6FD`). */
        val RxBorder: Color = Color(0xFFBAE6FD)

        /** WCAG AA dark celeste text on light surfaces (`#0369A1`). */
        val RxText: Color = Color(0xFF0369A1)

        /** Vivid green icon badge & active switch track for Certificates (`#00A846`). */
        val CertificateVivid: Color = Color(0xFF00A846)

        /** Bright vivid green for active day tiles & Certificate CTA (`#00C853`, `9.35:1` with [TextPrimary]). */
        val CertificateBright: Color = Color(0xFF00C853)

        /** Soft mint surface for active Certificate pills & safe strips (`#ECFDF3`). */
        val CertificateTint: Color = Color(0xFFECFDF3)

        /** WCAG AA dark green text on white & [CertificateTint] (`#0A7A34`). */
        val CertificateText: Color = Color(0xFF0A7A34)

        /** Vivid violet for Medical Orders / Laboratory badge & Order CTA (`#6D28D9`). */
        val OrdersVivid: Color = Color(0xFF6D28D9)

        /** Soft violet surface for selected order chips/cards (`#F3EEFF`). */
        val OrdersSurface: Color = Color(0xFFF3EEFF)

        /** Soft violet border for order cards/chips (`#DDD6FE`). */
        val OrdersBorder: Color = Color(0xFFDDD6FE)

        /** WCAG AAA dark violet text on light surfaces (`#5B21B6`). */
        val OrdersText: Color = Color(0xFF5B21B6)

        /** Vivid cobalt blue icon badge for Imaging orders & consultations (`#2563EB`, 5.17:1 with white, zero cyan). */
        val ImagingVivid: Color = Color(0xFF2563EB)

        /** Vivid crimson icon badge for Cardiology orders (`#E60039`). */
        val CardioVivid: Color = Color(0xFFE60039)

        /** Vivid magenta icon badge for Other clinical orders (`#C026D3`). */
        val OtherOrdersVivid: Color = Color(0xFFC026D3)

        /** Vivid radioactive crimson for Contraindicated/Major badges, borders & swap CTAs (`#E5002B`). */
        val DangerVivid: Color = Color(0xFFE5002B)

        /** Crisp rose alert surface tint (`#FFF5F5`). */
        val DangerTint: Color = Color(0xFFFFF5F5)

        /** Disabled pill fill (tapping a disabled control still explains why it is unavailable). */
        val DisabledSurface: Color = Color(0xFFF1F5F9)

        /** Disabled pill border. */
        val DisabledBorder: Color = Color(0xFFE2E8F0)

        /** Disabled pill content ink (`6.92:1` on [DisabledSurface] so labels stay legible). */
        val DisabledContent: Color = Color(0xFF475569)

        /** Primary interactive sky accent meeting WCAG AA (`5.93:1` with white text). */
        val SkyAction: Color = Color(0xFF0369A1)

        /** Pressed state for [SkyAction] (`7.35:1` with white text). */
        val SkyActionPressed: Color = Color(0xFF075985)

        /** High-contrast white ink on [SkyAction]. */
        val OnSkyAction: Color = Color(0xFFFFFFFF)

        // ── Semantic: Warning / Pending (ZERO AMBER — neutral surface + warning icon + bold dark text) ──
        val WarningSurface: Color = SurfaceSubtle
        val WarningBorder: Color = BorderStrong
        val WarningContent: Color = TextPrimary
        val WarningSecondaryText: Color = TextSecondary
    }

    /**
     * Explicit elevation scale replacing ad-hoc shadowElevation literals.
     */
    @Immutable
    object Elevation {
        val None: Dp = 0.dp
        val Subtle: Dp = 1.dp
        val Card: Dp = 2.dp
        val Modal: Dp = 6.dp
    }

    /**
     * Translucent neutral scrim & emulated frosted-glass tokens strictly for live video call overlays.
     * Pure neutral black/charcoal glass (zero navy, zero cyan, zero amber) so live patient video
     * stays visible and recognizable behind clinical panels and floating controls.
     *
     * Backdrop blur decision: live WebRTC video keeps [org.webrtc.SurfaceViewRenderer] for HWC
     * efficiency, `zOrderMediaOverlay` micro-PiP, system PiP, rear camera/torch lifecycle stability,
     * and API 26+ parity without an unverified `TextureView` + `EglRenderer` rewrite or `Haze`.
     * Because Android `RenderEffect` cannot sample a separate `SurfaceView` HWC layer, frosted glass
     * is emulated via neutral translucency, a crisp 1dp specular white rim (`#4DFFFFFF`–`#66FFFFFF`),
     * and a soft neutral-black floating shadow (`2–4dp`, zero colored glow).
     */
    @Immutable
    object VideoOverlay {
        /** Opaque neutral black backdrop behind live video and camera-off placeholders (zero navy). */
        val Backdrop: Color = Color(0xFF000000)

        /** Neutral 50% black scrim behind frosted floating controls (zero navy). */
        val Scrim: Color = Color(0x80000000)

        /** Stronger 65% black scrim for active controls & guaranteed legibility on bright video. */
        val ScrimStrong: Color = Color(0xA6000000)

        /** Strong emulated frosted neutral glass panel floating over live video (zero navy/solid bar). */
        val GlassPanel: Color = Color(0xBA111317)

        /** Secondary emulated frosted glass card inside clinical panels. */
        val GlassCard: Color = Color(0x8C181B20)

        /** Pure neutral charcoal base for alpha-modulated floating glass controls (rim alpha stays independent). */
        val GlassControlBase: Color = Color(0xFF141414)

        /** Subtle translucent fill for secondary media tray controls and frosted inputs. */
        val GlassControl: Color = Color(0x66000000)

        /** Discreet 30% white specular glass rim (`#4DFFFFFF`) for collapsed secondary media toggle. */
        val GlassBorderSubtle: Color = Color(0x4DFFFFFF)

        /** Visible 35% white specular glass rim (`#59FFFFFF`) around floating frosted controls, pills, and panels. */
        val GlassBorder: Color = Color(0x59FFFFFF)

        /** Crisp 40% white specular glass rim (`#66FFFFFF`) for selected matte controls and expanded toggle (zero glow/halo). */
        val GlassBorderStrong: Color = Color(0x66FFFFFF)

        /** Subtle pure-black ambient shadow tint (`#38000000`, zero chromatic halo) for floating glass. */
        val GlassShadowAmbient: Color = Color(0x38000000)

        /** Subtle pure-black spot shadow tint (`#52000000`, zero chromatic glow) for floating glass. */
        val GlassShadowSpot: Color = Color(0x52000000)

        /** Soft neutral floating shadow elevation (`3dp`, within `2–4dp`) for circular controls and pills. */
        val FloatingGlassShadowElevation: Dp = 3.dp

        /** Soft neutral floating shadow elevation (`4dp`, within `2–4dp`) for detached clinical sheets. */
        val FloatingPanelShadowElevation: Dp = 4.dp

        /** Active icon & clinical text ink on frosted glass scrim. */
        val OnScrim: Color = Color(0xFFFFFFFF)

        /** Secondary label ink on frosted glass scrim. */
        val OnScrimMuted: Color = Color(0xCCFFFFFF)

        /** Low-emphasis icon ink for unselected rail actions until tapped. */
        val OnScrimSubtle: Color = Color(0x99FFFFFF)

        /** Semantic quality & safety indicators over video (zero amber). */
        val QualityGood: Color = Colors.Success
        val QualityFair: Color = Colors.BrandCeleste
        val QualityPoor: Color = Colors.Danger

        /** Translucent clinical alert chip over live video (allergies / red flags). */
        val AlertSurface: Color = Color(0x47DC2626)
        val AlertBorder: Color = Color(0x99F87171)
        val AlertText: Color = Color(0xFFFECACA)

        /** Unselected circular rail fill & icon alpha (applied to fill/icon only so 1dp rim stays crisp). */
        const val RailUnselectedAlpha: Float = 0.38f

        /** Nearly-invisible resting fill & icon alpha for collapsed secondary media toggle (1dp rim stays crisp). */
        const val SecondaryMediaCollapsedAlpha: Float = 0.28f

        /** Resting fill & icon alpha for patient collapsed secondary media toggle (1dp rim stays crisp). */
        const val PatientMediaCollapsedAlpha: Float = 0.72f

        /** Selected circular rail button alpha (matte, fully visible, zero glow). */
        const val RailSelectedAlpha: Float = 1.0f

        /** Discreet doctor self-check micro-PiP bounds (smaller than traditional telemedicine PiP). */
        val DoctorMicroPipWidth: Dp = 48.dp
        val DoctorMicroPipHeight: Dp = 64.dp
    }

    /**
     * Strict 4 dp spacing grid.
     */
    @Immutable
    object Spacing {
        val Xxs: Dp = 4.dp
        val Xs: Dp = 8.dp
        val Sm: Dp = 12.dp
        val Md: Dp = 16.dp
        val Lg: Dp = 24.dp
        val Xl: Dp = 32.dp
        val Xxl: Dp = 48.dp
    }

    /**
     * Consolidated corner-radius scale replacing ad-hoc `RoundedCornerShape(...)` literals.
     */
    @Immutable
    object Radius {
        val Sm: Dp = 8.dp
        val Md: Dp = 12.dp
        val Lg: Dp = 16.dp
        val Sheet: Dp = 24.dp
        val Pill: Dp = 999.dp
    }

    /**
     * Canonical shapes derived from [Radius].
     */
    @Immutable
    object Shapes {
        val Tag: RoundedCornerShape = RoundedCornerShape(Radius.Sm)
        val Card: RoundedCornerShape = RoundedCornerShape(Radius.Md)
        val Dialog: RoundedCornerShape = RoundedCornerShape(Radius.Lg)
        val SheetTop: RoundedCornerShape = RoundedCornerShape(topStart = Radius.Sheet, topEnd = Radius.Sheet)
        val Sheet: RoundedCornerShape = RoundedCornerShape(Radius.Sheet)
        val Pill: RoundedCornerShape = RoundedCornerShape(Radius.Pill)
    }

    /**
     * Touch-target, button, icon, and behavioral timing invariants.
     */
    @Immutable
    object Sizing {
        /** Mandatory minimum interactive touch target across the entire app. */
        val MinTouchTarget: Dp = 48.dp

        /** Standard pill button height (>= [MinTouchTarget]). */
        val ButtonHeight: Dp = 48.dp

        /** Floating frosted controls in video call (mic, camera, chat) — >= [MinTouchTarget]. */
        val CallControlSize: Dp = 52.dp

        /** Filled red hangup button in video call — always visible and larger than every other control. */
        val HangupButtonSize: Dp = 64.dp

        /** Inline icon size paired with button/chip labels. */
        val IconInline: Dp = 20.dp

        /** Navigation bar and top bar icon size. */
        val IconNav: Dp = 24.dp

        /** Resting hairline border width. */
        val BorderHairline: Dp = 1.dp

        /** Interactive outline width (secondary pill buttons and focused inputs). */
        val BorderInteractive: Dp = 1.5.dp

        /** Reserved blur radius constant for future device-verified backdrop blur; live video uses emulated frosted glass over SurfaceViewRenderer. */
        val VideoGlassBlur: Dp = 16.dp

        /** Maximum lines allowed for an informational block on a primary screen. */
        const val MaxPrimaryInfoLines: Int = 2

        /** Inactivity delay before floating video controls auto-hide (hangup remains visible). */
        const val CallControlsAutoHideMs: Long = 3_000L
    }

    /**
     * Figma type scale on [InterFont] (Heading/Page 22/28 bold, Heading/Section 16/22 semibold,
     * Body 15/22, BodyStrong 15/22 semibold, Label/Button 15/20 semibold, Caption 12/16,
     * Badge 11/14 bold). Values live in Type.kt and are shared with the Material3 theme.
     */
    @Immutable
    object Typography {
        val Title: TextStyle = FigmaHeadingPage

        val Section: TextStyle = FigmaHeadingSection

        val Body: TextStyle = FigmaBody

        /** Same font size as [Body] with semibold weight for numbers-first states, CTA labels, and neutral warnings. */
        val BodyStrong: TextStyle = FigmaBodyStrong

        val LabelButton: TextStyle = FigmaLabelButton

        val Caption: TextStyle = FigmaCaption

        val Badge: TextStyle = FigmaBadge
    }

    /**
     * Strict 3-level button hierarchy. Every button is pill-shaped, >= 48 dp tall, with icon + label.
     */
    enum class ButtonTier {
        /** Filled pill: electric cyan (1 per screen), green (affirmative), or red (destructive). */
        PRIMARY,

        /** Bordered neutral pill on white surface ([Colors.BorderInteractive]). */
        SECONDARY,

        /** Borderless text pill with icon + label. */
        TEXT,
    }

    /**
     * Semantic palette bucket used in the Phase 0 legacy color mapping.
     */
    enum class SemanticRole {
        BRAND_CYAN_PRIMARY_ONLY,
        BRAND_IDENTITY_ONLY,
        SUCCESS,
        DANGER,
        WARNING_NEUTRAL,
        NEUTRAL,
    }

    /**
     * Traceable mapping entry from a legacy `Color.kt` token to its redesign target in [AutamedicaTokens].
     */
    @Immutable
    data class LegacyColorMapEntry(
        val legacyTokenName: String,
        val legacyColor: Color,
        val targetTokenName: String,
        val targetColor: Color,
        val semanticRole: SemanticRole,
        val notes: String,
    )

    /**
     * Exhaustive mapping of all 56 legacy `Color.kt` tokens to the brand-compliant palette
     * (cyan, green, red, neutrals; zero navy in UI, zero amber).
     */
    val legacyColorMapping: List<LegacyColorMapEntry> = listOf(
        // Surfaces
        LegacyColorMapEntry("AuBackground", AuBackground, "Colors.Background", Colors.Background, SemanticRole.NEUTRAL, "Pure white app canvas"),
        LegacyColorMapEntry("AuSurface", AuSurface, "Colors.Surface", Colors.Surface, SemanticRole.NEUTRAL, "Remove blue tint (#F8FBFF -> #FFFFFF)"),
        LegacyColorMapEntry("AuSurfaceHover", AuSurfaceHover, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "Replace blue hover tint with neutral SurfaceSubtle"),
        LegacyColorMapEntry("AuHover", AuHover, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "Replace blue hover tint with neutral SurfaceSubtle"),
        LegacyColorMapEntry("LightBackground", LightBackground, "Colors.Background", Colors.Background, SemanticRole.NEUTRAL, "Consolidate to pure white Background"),
        LegacyColorMapEntry("LightSurface", LightSurface, "Colors.Surface", Colors.Surface, SemanticRole.NEUTRAL, "Consolidate to pure white Surface"),
        LegacyColorMapEntry("LightOnBackground", LightOnBackground, "Colors.TextPrimary", Colors.TextPrimary, SemanticRole.NEUTRAL, "Consolidate to TextPrimary"),
        LegacyColorMapEntry("LightOnSurface", LightOnSurface, "Colors.TextSecondary", Colors.TextSecondary, SemanticRole.NEUTRAL, "Consolidate to TextSecondary"),

        // Borders
        LegacyColorMapEntry("AuBorder", AuBorder, "Colors.Border", Colors.Border, SemanticRole.NEUTRAL, "Replace translucent sky border with neutral hairline"),
        LegacyColorMapEntry("AuBorderHover", AuBorderHover, "Colors.BorderStrong", Colors.BorderStrong, SemanticRole.NEUTRAL, "Replace translucent sky border with neutral BorderStrong"),
        LegacyColorMapEntry("AuInputBorder", AuInputBorder, "Colors.BorderInteractive", Colors.BorderInteractive, SemanticRole.NEUTRAL, "Accessible >= 3:1 interactive outline"),

        // Text hierarchy
        LegacyColorMapEntry("AuTextPrimary", AuTextPrimary, "Colors.TextPrimary", Colors.TextPrimary, SemanticRole.NEUTRAL, "Primary near-black ink"),
        LegacyColorMapEntry("AuTextSecondary", AuTextSecondary, "Colors.TextSecondary", Colors.TextSecondary, SemanticRole.NEUTRAL, "Secondary body ink"),
        LegacyColorMapEntry("AuTextTertiary", AuTextTertiary, "Colors.TextMuted", Colors.TextMuted, SemanticRole.NEUTRAL, "Caption & inactive label ink"),

        // Brand cyan & redundant portal sky aliases
        LegacyColorMapEntry("AuAccent", AuAccent, "Colors.BrandCyan", Colors.BrandCyan, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Single primary CTA only; non-primary uses migrate to neutral"),
        LegacyColorMapEntry("AuAccentSoft", AuAccentSoft, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "No decorative cyan fills outside primary CTA"),
        LegacyColorMapEntry("AuCyan", AuCyan, "Colors.BrandCyan", Colors.BrandCyan, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Single primary CTA only"),
        LegacyColorMapEntry("AuCyanDeep", AuCyanDeep, "Colors.BrandCyanPressed", Colors.BrandCyanPressed, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Primary CTA pressed state only"),
        LegacyColorMapEntry("AuCyanSoft", AuCyanSoft, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "No decorative cyan fills outside primary CTA"),
        LegacyColorMapEntry("Primary", Primary, "Colors.BrandCyan", Colors.BrandCyan, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Single primary CTA only"),
        LegacyColorMapEntry("PrimaryDark", PrimaryDark, "Colors.BrandCyanPressed", Colors.BrandCyanPressed, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Primary CTA pressed state; migrate misapplied dark text to TextPrimary"),
        LegacyColorMapEntry("PrimaryLight", PrimaryLight, "Colors.BrandCyan", Colors.BrandCyan, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Remove decorative sky-400 glows"),
        LegacyColorMapEntry("PrimaryContainer", PrimaryContainer, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "Replace blue decorative containers with neutral SurfaceSubtle"),
        LegacyColorMapEntry("Secondary", Secondary, "Colors.BorderInteractive", Colors.BorderInteractive, SemanticRole.NEUTRAL, "Secondary actions use neutral outlined pills"),
        LegacyColorMapEntry("SecondaryDark", SecondaryDark, "Colors.TextPrimary", Colors.TextPrimary, SemanticRole.NEUTRAL, "Secondary labels use neutral dark ink"),
        LegacyColorMapEntry("SecondaryContainer", SecondaryContainer, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "Replace blue container with neutral SurfaceSubtle"),
        LegacyColorMapEntry("Tertiary", Tertiary, "Colors.TextSecondary", Colors.TextSecondary, SemanticRole.NEUTRAL, "Remove redundant role accent"),
        LegacyColorMapEntry("TertiaryContainer", TertiaryContainer, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "Replace blue container with neutral SurfaceSubtle"),
        LegacyColorMapEntry("OnPrimary", OnPrimary, "Colors.OnBrandCyan", Colors.OnBrandCyan, SemanticRole.NEUTRAL, "Electric cyan CTA uses dark ink (#050505); green/red fills use white"),
        LegacyColorMapEntry("PortalPatients", PortalPatients, "Colors.BrandCyan", Colors.BrandCyan, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Single primary CTA only; non-primary uses migrate to neutral"),
        LegacyColorMapEntry("PortalPatientsAction", PortalPatientsAction, "Colors.BrandCyan", Colors.BrandCyan, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Single primary CTA"),
        LegacyColorMapEntry("PortalPatientsSoft", PortalPatientsSoft, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "Neutral container"),
        LegacyColorMapEntry("PortalDoctors", PortalDoctors, "Colors.BrandCyan", Colors.BrandCyan, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Single primary CTA only; non-primary uses migrate to neutral"),
        LegacyColorMapEntry("PortalDoctor", PortalDoctor, "Colors.BrandCyan", Colors.BrandCyan, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Duplicate alias of PortalDoctors; primary CTA only"),
        LegacyColorMapEntry("PortalDoctorsAction", PortalDoctorsAction, "Colors.BrandCyan", Colors.BrandCyan, SemanticRole.BRAND_CYAN_PRIMARY_ONLY, "Single primary CTA"),
        LegacyColorMapEntry("PortalDoctorsSoft", PortalDoctorsSoft, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "Neutral container"),
        LegacyColorMapEntry("PortalDoctorSoft", PortalDoctorSoft, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "Duplicate alias of PortalDoctorsSoft; neutral container"),
        LegacyColorMapEntry("PortalCompanies", PortalCompanies, "Colors.TextSecondary", Colors.TextSecondary, SemanticRole.NEUTRAL, "Neutral ink"),
        LegacyColorMapEntry("PortalCompaniesSoft", PortalCompaniesSoft, "Colors.SurfaceMuted", Colors.SurfaceMuted, SemanticRole.NEUTRAL, "Neutral surface"),

        // Affirmative / Success
        LegacyColorMapEntry("PortalPharmacists", PortalPharmacists, "Colors.Success", Colors.Success, SemanticRole.SUCCESS, "Affirmative/success semantic only"),
        LegacyColorMapEntry("PortalPharmacistsAction", PortalPharmacistsAction, "Colors.Success", Colors.Success, SemanticRole.SUCCESS, "Affirmative filled CTA"),
        LegacyColorMapEntry("PortalPharmacistsSoft", PortalPharmacistsSoft, "Colors.SuccessSurface", Colors.SuccessSurface, SemanticRole.SUCCESS, "Success chip surface"),
        LegacyColorMapEntry("AuEmerald", AuEmerald, "Colors.Success", Colors.Success, SemanticRole.SUCCESS, "Consolidate emerald into Success"),
        LegacyColorMapEntry("AuSuccess", AuSuccess, "Colors.Success", Colors.Success, SemanticRole.SUCCESS, "WCAG AA filled green (5.02:1 with white)"),
        LegacyColorMapEntry("AuSuccessText", AuSuccessText, "Colors.SuccessText", Colors.SuccessText, SemanticRole.SUCCESS, "WCAG AA success ink on white & SuccessSurface"),
        LegacyColorMapEntry("SuccessContainer", SuccessContainer, "Colors.SuccessSurface", Colors.SuccessSurface, SemanticRole.SUCCESS, "Light green semantic container"),

        // Negative / Danger
        LegacyColorMapEntry("AuCrimson", AuCrimson, "Colors.Danger", Colors.Danger, SemanticRole.DANGER, "Consolidate crimson into WCAG AA Danger"),
        LegacyColorMapEntry("AuDanger", AuDanger, "Colors.Danger", Colors.Danger, SemanticRole.DANGER, "WCAG AA filled red (4.83:1 with white)"),
        LegacyColorMapEntry("AuDangerText", AuDangerText, "Colors.DangerText", Colors.DangerText, SemanticRole.DANGER, "WCAG AA error ink on white & DangerSurface"),
        LegacyColorMapEntry("ErrorContainer", ErrorContainer, "Colors.DangerSurface", Colors.DangerSurface, SemanticRole.DANGER, "Light red error container"),

        // Warning / Pending (ZERO AMBER, ZERO CYAN-AS-WARNING)
        LegacyColorMapEntry("AuWarning", AuWarning, "Colors.WarningContent", Colors.WarningContent, SemanticRole.WARNING_NEUTRAL, "No amber and no cyan for warnings: dark bold ink + warning icon"),
        LegacyColorMapEntry("WarningContainer", WarningContainer, "Colors.WarningSurface", Colors.WarningSurface, SemanticRole.WARNING_NEUTRAL, "Neutral light surface (#F8FAFC) instead of cyan/amber tint"),

        // Deprecated dark/navy UI surfaces & identity-only logo tokens
        LegacyColorMapEntry("AuNavy", AuNavy, "Colors.Background", Colors.Background, SemanticRole.NEUTRAL, "FORBIDDEN as UI screen/button background; migrate surfaces to white and dark ink to TextPrimary"),
        LegacyColorMapEntry("AuNavySurface", AuNavySurface, "Colors.SurfaceSubtle", Colors.SurfaceSubtle, SemanticRole.NEUTRAL, "FORBIDDEN as app card/sheet background; migrate to light SurfaceSubtle (or VideoOverlay.Scrim over live video only)"),
        LegacyColorMapEntry("LogoObsidianBg", LogoObsidianBg, "BrandIdentity.DeepNavy", BrandIdentity.DeepNavy, SemanticRole.BRAND_IDENTITY_ONLY, "Logo/splash identity only; remove from in-app UI cards"),
        LegacyColorMapEntry("LogoRingBorder", LogoRingBorder, "Colors.Border", Colors.Border, SemanticRole.NEUTRAL, "Neutral hairline border on white app surfaces"),
    )
}

/**
 * CompositionLocal providing [AutamedicaTokens] throughout [AutamedicaTheme].
 */
val LocalAutamedicaTokens = staticCompositionLocalOf { AutamedicaTokens }

/**
 * Convenience accessor for [AutamedicaTokens] and [AutamedicaMotion] inside Compose UI trees.
 */
object AutamedicaDesign {
    val tokens: AutamedicaTokens
        @Composable
        @ReadOnlyComposable
        get() = LocalAutamedicaTokens.current

    val motion: AutamedicaMotion
        get() = AutamedicaMotion

    val reducedMotion: Boolean
        @Composable
        @ReadOnlyComposable
        get() = LocalReducedMotion.current
}
