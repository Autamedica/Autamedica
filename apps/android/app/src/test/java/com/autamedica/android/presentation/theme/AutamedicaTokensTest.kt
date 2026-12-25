package com.autamedica.android.presentation.theme

import androidx.compose.ui.graphics.Color
import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

class AutamedicaTokensTest {

    @Test
    fun `app canvas and surfaces are pure white and deep navy stays isolated in BrandIdentity`() {
        assertThat(AutamedicaTokens.Colors.Background).isEqualTo(Color(0xFFFFFFFF))
        assertThat(AutamedicaTokens.Colors.Surface).isEqualTo(Color(0xFFFFFFFF))
        assertThat(AutamedicaTokens.BrandIdentity.DeepNavy).isEqualTo(Color(0xFF001B61))

        val forbiddenDarkNavy = setOf(
            AutamedicaTokens.BrandIdentity.DeepNavy,
            Color(0xFF0A0F1D),
            Color(0xFF0F172A),
            Color(0xFF1E293B),
            Color(0xFF090E1A),
            Color(0xFF09090B),
        )
        allUiPaletteColors().forEach { (name, color) ->
            assertWithMessage("$name must not use deep navy or dark slate surface")
                .that(forbiddenDarkNavy)
                .doesNotContain(color)
        }
    }

    @Test
    fun `zero amber or yellow colors exist anywhere in UI palette and warnings are strictly neutral`() {
        assertThat(AutamedicaTokens.Colors.WarningSurface).isEqualTo(AutamedicaTokens.Colors.SurfaceSubtle)
        assertThat(AutamedicaTokens.Colors.WarningBorder).isEqualTo(AutamedicaTokens.Colors.BorderStrong)
        assertThat(AutamedicaTokens.Colors.WarningContent).isEqualTo(AutamedicaTokens.Colors.TextPrimary)
        assertThat(AutamedicaTokens.Colors.WarningSecondaryText).isEqualTo(AutamedicaTokens.Colors.TextSecondary)

        allUiPaletteColors().forEach { (name, color) ->
            val (hue, sat) = rgbToHueSat(color)
            val isAmberOrYellow = sat > 0.15 && hue in 25.0..65.0
            assertWithMessage("$name must not use amber/yellow (hue=$hue, sat=$sat)")
                .that(isAmberOrYellow)
                .isFalse()
            val isCyanTealOrEmerald = sat > 0.25 && hue in 150.0..195.0
            assertWithMessage("$name must not use cyan/teal/emerald (hue=$hue, sat=$sat)")
                .that(isCyanTealOrEmerald)
                .isFalse()
        }
    }

    @Test
    fun `all semantic foreground and interactive pairs satisfy WCAG 2_1 AA contrast`() {
        // Sanity check WCAG 2.1 luminance formula bounds (0.2126 + 0.7152 + 0.0722 == 1.0)
        assertThat(relativeLuminance(Color.White)).isWithin(1e-6).of(1.0)
        assertThat(relativeLuminance(Color.Black)).isWithin(1e-6).of(0.0)

        // Primary celeste CTA: >= 4.5:1 text contrast and >= 3.0:1 boundary contrast on white
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnBrandCyan, AutamedicaTokens.Colors.BrandCyan))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnBrandCeleste, AutamedicaTokens.Colors.BrandCeleste))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.BrandCyan, AutamedicaTokens.Colors.Background))
            .isAtLeast(3.0)
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnBrandCyan, AutamedicaTokens.Colors.BrandCyanPressed))
            .isAtLeast(4.5)

        // Vivid Certificate, Order & Imaging CTAs + domain badge contrast
        assertThat(contrastRatio(AutamedicaTokens.Colors.TextPrimary, AutamedicaTokens.Colors.CertificateBright))
            .isAtLeast(7.0)
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnDanger, AutamedicaTokens.Colors.OrdersVivid))
            .isAtLeast(7.0)
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnDanger, AutamedicaTokens.Colors.ImagingVivid))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnDanger, AutamedicaTokens.Colors.DangerVivid))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.CertificateText, AutamedicaTokens.Colors.CertificateTint))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.OrdersText, AutamedicaTokens.Colors.OrdersSurface))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.RxText, AutamedicaTokens.Colors.RxSurface))
            .isAtLeast(4.5)

        // Affirmative green
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnSuccess, AutamedicaTokens.Colors.Success))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.SuccessText, AutamedicaTokens.Colors.SuccessSurface))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.SuccessText, AutamedicaTokens.Colors.Background))
            .isAtLeast(4.5)

        // Negative red
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnDanger, AutamedicaTokens.Colors.Danger))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.DangerText, AutamedicaTokens.Colors.DangerSurface))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.DangerText, AutamedicaTokens.Colors.Background))
            .isAtLeast(4.5)

        // Neutral warning (icon + dark bold ink on neutral light surface)
        assertThat(contrastRatio(AutamedicaTokens.Colors.WarningContent, AutamedicaTokens.Colors.WarningSurface))
            .isAtLeast(7.0)
        assertThat(contrastRatio(AutamedicaTokens.Colors.WarningSecondaryText, AutamedicaTokens.Colors.WarningSurface))
            .isAtLeast(4.5)

        // Neutral text & interactive outline
        assertThat(contrastRatio(AutamedicaTokens.Colors.TextPrimary, AutamedicaTokens.Colors.Background))
            .isAtLeast(7.0)
        assertThat(contrastRatio(AutamedicaTokens.Colors.TextSecondary, AutamedicaTokens.Colors.Background))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.TextMuted, AutamedicaTokens.Colors.Background))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.BorderInteractive, AutamedicaTokens.Colors.Background))
            .isAtLeast(3.0)
        assertThat(contrastRatio(AutamedicaTokens.Colors.DisabledContent, AutamedicaTokens.Colors.DisabledSurface))
            .isAtLeast(4.5)

        // SkyAction & Color.kt interactive roles satisfy WCAG AA
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnSkyAction, AutamedicaTokens.Colors.SkyAction))
            .isAtLeast(4.5)
        assertThat(contrastRatio(AutamedicaTokens.Colors.OnSkyAction, AutamedicaTokens.Colors.SkyActionPressed))
            .isAtLeast(4.5)
        assertThat(contrastRatio(Color.White, PortalDoctorsAction)).isAtLeast(4.5)
        assertThat(contrastRatio(Color.White, PortalPatientsAction)).isAtLeast(4.5)
        assertThat(contrastRatio(Color.White, PortalPharmacistsAction)).isAtLeast(4.5)
        assertThat(contrastRatio(Color.White, AuSuccess)).isAtLeast(4.5)
        assertThat(contrastRatio(Color.White, AuDanger)).isAtLeast(4.5)
        assertThat(contrastRatio(AuDangerText, ErrorContainer)).isAtLeast(4.5)
        assertThat(contrastRatio(AuSuccessText, SuccessContainer)).isAtLeast(4.5)
        assertThat(contrastRatio(AuWarning, WarningContainer)).isAtLeast(7.0)
    }

    @Test
    fun `touch targets, hangup prominence, spacing grid, typography scale and button tiers match spec`() {
        // Touch target & video call invariants
        assertThat(AutamedicaTokens.Sizing.MinTouchTarget.value).isAtLeast(48f)
        assertThat(AutamedicaTokens.Sizing.ButtonHeight.value)
            .isAtLeast(AutamedicaTokens.Sizing.MinTouchTarget.value)
        assertThat(AutamedicaTokens.Sizing.CallControlSize.value)
            .isAtLeast(AutamedicaTokens.Sizing.MinTouchTarget.value)
        assertThat(AutamedicaTokens.Sizing.HangupButtonSize.value)
            .isGreaterThan(AutamedicaTokens.Sizing.CallControlSize.value)
        assertThat(AutamedicaTokens.Sizing.MaxPrimaryInfoLines).isEqualTo(2)
        assertThat(AutamedicaTokens.Sizing.CallControlsAutoHideMs).isEqualTo(3_000L)

        // Strict 4 dp spacing grid
        val spacings = listOf(
            AutamedicaTokens.Spacing.Xxs.value,
            AutamedicaTokens.Spacing.Xs.value,
            AutamedicaTokens.Spacing.Sm.value,
            AutamedicaTokens.Spacing.Md.value,
            AutamedicaTokens.Spacing.Lg.value,
            AutamedicaTokens.Spacing.Xl.value,
            AutamedicaTokens.Spacing.Xxl.value,
        )
        spacings.forEach { dpFloat ->
            assertThat(dpFloat % 4f).isEqualTo(0f)
        }
        assertThat(spacings).isInStrictOrder()

        // Strictly 3 distinct typography sizes (Title > Body == BodyStrong > Caption)
        assertThat(AutamedicaTokens.Typography.Title.fontSize.value)
            .isGreaterThan(AutamedicaTokens.Typography.Body.fontSize.value)
        assertThat(AutamedicaTokens.Typography.BodyStrong.fontSize.value)
            .isEqualTo(AutamedicaTokens.Typography.Body.fontSize.value)
        assertThat(AutamedicaTokens.Typography.Body.fontSize.value)
            .isGreaterThan(AutamedicaTokens.Typography.Caption.fontSize.value)

        // Strictly 3 button tiers
        assertThat(AutamedicaTokens.ButtonTier.entries).containsExactly(
            AutamedicaTokens.ButtonTier.PRIMARY,
            AutamedicaTokens.ButtonTier.SECONDARY,
            AutamedicaTokens.ButtonTier.TEXT,
        ).inOrder()

        // Pill radius for all buttons/chips
        assertThat(AutamedicaTokens.Radius.Pill.value).isEqualTo(999f)

        // Explicit elevation scale
        val elevations = listOf(
            AutamedicaTokens.Elevation.None.value,
            AutamedicaTokens.Elevation.Subtle.value,
            AutamedicaTokens.Elevation.Card.value,
            AutamedicaTokens.Elevation.Modal.value,
        )
        assertThat(elevations).isInStrictOrder()
    }

    @Test
    fun `legacy color mapping covers all 56 legacy tokens cleanly without amber or navy UI targets`() {
        val entries = AutamedicaTokens.legacyColorMapping
        assertThat(entries).hasSize(56)
        assertThat(entries.map { it.legacyTokenName }.distinct()).hasSize(entries.size)

        entries.forEach { entry ->
            if (entry.semanticRole != AutamedicaTokens.SemanticRole.BRAND_IDENTITY_ONLY) {
                assertThat(entry.targetColor).isNotEqualTo(AutamedicaTokens.BrandIdentity.DeepNavy)
                assertThat(entry.targetColor).isNotEqualTo(Color(0xFF0A0F1D))
                assertThat(entry.targetColor).isNotEqualTo(Color(0xFF0F172A))
            }
            val (hue, sat) = rgbToHueSat(entry.targetColor)
            assertWithMessage("Legacy token ${entry.legacyTokenName} mapped to amber/yellow")
                .that(sat > 0.15 && hue in 25.0..65.0)
                .isFalse()
        }

        // Verify key forbidden legacy tokens map to compliant targets
        val byName = entries.associateBy { it.legacyTokenName }
        assertThat(byName.getValue("AuNavy").targetColor).isEqualTo(AutamedicaTokens.Colors.Background)
        assertThat(byName.getValue("AuNavySurface").targetColor).isEqualTo(AutamedicaTokens.Colors.SurfaceSubtle)
        assertThat(byName.getValue("AuWarning").targetColor).isEqualTo(AutamedicaTokens.Colors.WarningContent)
        assertThat(byName.getValue("WarningContainer").targetColor).isEqualTo(AutamedicaTokens.Colors.WarningSurface)
        assertThat(byName.getValue("LogoObsidianBg").semanticRole)
            .isEqualTo(AutamedicaTokens.SemanticRole.BRAND_IDENTITY_ONLY)
    }

    @Test
    fun `typography tokens and material theme follow the Figma scale`() {
        val figma = listOf(
            Triple(AutamedicaTokens.Typography.Title, 22f, 28f),
            Triple(AutamedicaTokens.Typography.Section, 16f, 22f),
            Triple(AutamedicaTokens.Typography.Body, 15f, 22f),
            Triple(AutamedicaTokens.Typography.BodyStrong, 15f, 22f),
            Triple(AutamedicaTokens.Typography.LabelButton, 15f, 20f),
            Triple(AutamedicaTokens.Typography.Caption, 12f, 16f),
            Triple(AutamedicaTokens.Typography.Badge, 11f, 14f),
        )
        figma.forEach { (style, size, line) ->
            assertThat(style.fontSize.value).isEqualTo(size)
            assertThat(style.lineHeight.value).isEqualTo(line)
        }
        val allowedSizes = setOf(22f, 16f, 15f, 12f, 11f)
        val material = listOf(
            AutamedicaTypography.headlineLarge,
            AutamedicaTypography.headlineMedium,
            AutamedicaTypography.titleLarge,
            AutamedicaTypography.titleMedium,
            AutamedicaTypography.titleSmall,
            AutamedicaTypography.bodyLarge,
            AutamedicaTypography.bodyMedium,
            AutamedicaTypography.bodySmall,
            AutamedicaTypography.labelLarge,
            AutamedicaTypography.labelMedium,
            AutamedicaTypography.labelSmall,
        )
        material.forEach { assertThat(allowedSizes).contains(it.fontSize.value) }
    }

    private fun allUiPaletteColors(): List<Pair<String, Color>> = listOf(
        "BrandCyan" to AutamedicaTokens.Colors.BrandCyan,
        "BrandCyanPressed" to AutamedicaTokens.Colors.BrandCyanPressed,
        "OnBrandCyan" to AutamedicaTokens.Colors.OnBrandCyan,
        "Success" to AutamedicaTokens.Colors.Success,
        "OnSuccess" to AutamedicaTokens.Colors.OnSuccess,
        "SuccessSurface" to AutamedicaTokens.Colors.SuccessSurface,
        "SuccessBorder" to AutamedicaTokens.Colors.SuccessBorder,
        "SuccessText" to AutamedicaTokens.Colors.SuccessText,
        "Danger" to AutamedicaTokens.Colors.Danger,
        "OnDanger" to AutamedicaTokens.Colors.OnDanger,
        "DangerSurface" to AutamedicaTokens.Colors.DangerSurface,
        "DangerBorder" to AutamedicaTokens.Colors.DangerBorder,
        "DangerText" to AutamedicaTokens.Colors.DangerText,
        "Background" to AutamedicaTokens.Colors.Background,
        "Surface" to AutamedicaTokens.Colors.Surface,
        "SurfaceSubtle" to AutamedicaTokens.Colors.SurfaceSubtle,
        "SurfaceMuted" to AutamedicaTokens.Colors.SurfaceMuted,
        "Border" to AutamedicaTokens.Colors.Border,
        "BorderStrong" to AutamedicaTokens.Colors.BorderStrong,
        "BorderInteractive" to AutamedicaTokens.Colors.BorderInteractive,
        "TextPrimary" to AutamedicaTokens.Colors.TextPrimary,
        "TextSecondary" to AutamedicaTokens.Colors.TextSecondary,
        "TextMuted" to AutamedicaTokens.Colors.TextMuted,
        "DisabledSurface" to AutamedicaTokens.Colors.DisabledSurface,
        "DisabledBorder" to AutamedicaTokens.Colors.DisabledBorder,
        "DisabledContent" to AutamedicaTokens.Colors.DisabledContent,
        "WarningSurface" to AutamedicaTokens.Colors.WarningSurface,
        "WarningBorder" to AutamedicaTokens.Colors.WarningBorder,
        "WarningContent" to AutamedicaTokens.Colors.WarningContent,
        "WarningSecondaryText" to AutamedicaTokens.Colors.WarningSecondaryText,
        "BrandCeleste" to AutamedicaTokens.Colors.BrandCeleste,
        "BrandCelestePressed" to AutamedicaTokens.Colors.BrandCelestePressed,
        "OnBrandCeleste" to AutamedicaTokens.Colors.OnBrandCeleste,
        "RxVivid" to AutamedicaTokens.Colors.RxVivid,
        "RxSurface" to AutamedicaTokens.Colors.RxSurface,
        "RxBorder" to AutamedicaTokens.Colors.RxBorder,
        "RxText" to AutamedicaTokens.Colors.RxText,
        "CertificateVivid" to AutamedicaTokens.Colors.CertificateVivid,
        "CertificateBright" to AutamedicaTokens.Colors.CertificateBright,
        "CertificateTint" to AutamedicaTokens.Colors.CertificateTint,
        "CertificateText" to AutamedicaTokens.Colors.CertificateText,
        "OrdersVivid" to AutamedicaTokens.Colors.OrdersVivid,
        "OrdersSurface" to AutamedicaTokens.Colors.OrdersSurface,
        "OrdersBorder" to AutamedicaTokens.Colors.OrdersBorder,
        "OrdersText" to AutamedicaTokens.Colors.OrdersText,
        "ImagingVivid" to AutamedicaTokens.Colors.ImagingVivid,
        "CardioVivid" to AutamedicaTokens.Colors.CardioVivid,
        "OtherOrdersVivid" to AutamedicaTokens.Colors.OtherOrdersVivid,
        "DangerVivid" to AutamedicaTokens.Colors.DangerVivid,
        "DangerTint" to AutamedicaTokens.Colors.DangerTint,
    )

    private fun relativeLuminance(color: Color): Double {
        fun linearize(channel: Float): Double {
            val c = channel.toDouble()
            return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * linearize(color.red) +
            0.7152 * linearize(color.green) +
            0.0722 * linearize(color.blue)
    }

    private fun contrastRatio(foreground: Color, background: Color): Double {
        val l1 = relativeLuminance(foreground)
        val l2 = relativeLuminance(background)
        val lighter = max(l1, l2)
        val darker = min(l1, l2)
        return (lighter + 0.05) / (darker + 0.05)
    }

    private fun rgbToHueSat(color: Color): Pair<Double, Double> {
        val r = color.red.toDouble()
        val g = color.green.toDouble()
        val b = color.blue.toDouble()
        val maxChannel = max(r, max(g, b))
        val minChannel = min(r, min(g, b))
        val delta = maxChannel - minChannel
        val saturation = if (maxChannel == 0.0) 0.0 else delta / maxChannel
        val hue = when {
            delta == 0.0 -> 0.0
            maxChannel == r -> 60.0 * (((g - b) / delta) % 6.0)
            maxChannel == g -> 60.0 * (((b - r) / delta) + 2.0)
            else -> 60.0 * (((r - g) / delta) + 4.0)
        }.let { if (it < 0.0) it + 360.0 else it }
        return hue to saturation
    }
}
