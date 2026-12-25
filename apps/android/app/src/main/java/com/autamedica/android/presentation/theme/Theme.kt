package com.autamedica.android.presentation.theme

import android.os.Build
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.autamedica.android.presentation.common.findHostActivity

/**
 * AutaMedica clinical theme — matching the clean web design system (globals.css / auth.css).
 *
 * Product decision: Intentionally fixed to high-contrast light clinical mode ([lightColorScheme] on
 * pure white `#FFFFFF` canvas) to maximize legibility of prescriptions, clinical values, and badges
 * in bright clinical/pharmacy environments. System notifications provide dark-mode contrast via
 * `values-night/colors.xml`, and live video overlays use neutral dark scrims ([AutamedicaTokens.VideoOverlay]).
 */
private val AutamedicaScheme = lightColorScheme(
    // Core surfaces
    background = AutamedicaTokens.Colors.Background,
    surface = AutamedicaTokens.Colors.Surface,
    surfaceVariant = AutamedicaTokens.Colors.SurfaceSubtle,
    surfaceDim = AutamedicaTokens.Colors.SurfaceMuted,

    // Text
    onBackground = AutamedicaTokens.Colors.TextPrimary,
    onSurface = AutamedicaTokens.Colors.TextPrimary,
    onSurfaceVariant = AutamedicaTokens.Colors.TextSecondary,

    // Primary (WCAG AA sky action)
    primary = AutamedicaTokens.Colors.SkyAction,
    onPrimary = AutamedicaTokens.Colors.OnSkyAction,
    primaryContainer = AutamedicaTokens.Colors.RxSurface,
    onPrimaryContainer = AutamedicaTokens.Colors.RxText,

    // Secondary (sky doctor accent, WCAG AA)
    secondary = PortalDoctorsAction,
    onSecondary = Color.White,
    secondaryContainer = AutamedicaTokens.Colors.RxSurface,
    onSecondaryContainer = AutamedicaTokens.Colors.RxText,

    // Tertiary (affirmative / pharmacy accent, WCAG AA)
    tertiary = AutamedicaTokens.Colors.Success,
    onTertiary = AutamedicaTokens.Colors.OnSuccess,
    tertiaryContainer = AutamedicaTokens.Colors.SuccessSurface,
    onTertiaryContainer = AutamedicaTokens.Colors.SuccessText,

    // Error (WCAG AA)
    error = AutamedicaTokens.Colors.Danger,
    onError = AutamedicaTokens.Colors.OnDanger,
    errorContainer = AutamedicaTokens.Colors.DangerSurface,
    onErrorContainer = AutamedicaTokens.Colors.DangerText,

    // Borders/outlines
    outline = AutamedicaTokens.Colors.Border,
    outlineVariant = AutamedicaTokens.Colors.BorderStrong,

    // Inverse
    inverseSurface = AutamedicaTokens.Colors.TextPrimary,
    inverseOnSurface = AutamedicaTokens.Colors.Background,
    inversePrimary = AutamedicaTokens.Colors.BrandCeleste,
)

@Composable
fun AutamedicaTheme(
    content: @Composable () -> Unit,
) {
    val colorScheme = AutamedicaScheme
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var reducedMotion by remember(context) {
        mutableStateOf(isSystemReducedMotionEnabled(context))
    }

    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                reducedMotion = isSystemReducedMotionEnabled(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = view.context.findHostActivity()?.window ?: return@SideEffect
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                window.isNavigationBarContrastEnforced = false
            }
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = true
                isAppearanceLightNavigationBars = true
            }
        }
    }

    CompositionLocalProvider(
        LocalAutamedicaTokens provides AutamedicaTokens,
        LocalReducedMotion provides reducedMotion,
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = AutamedicaTypography,
            content = content,
        )
    }
}
