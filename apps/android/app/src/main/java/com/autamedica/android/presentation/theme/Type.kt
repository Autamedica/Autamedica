package com.autamedica.android.presentation.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.autamedica.android.R

val InterFont = FontFamily(
    Font(R.font.inter_regular, FontWeight.Normal),
    Font(R.font.inter_medium, FontWeight.Medium),
    Font(R.font.inter_semibold, FontWeight.SemiBold),
    Font(R.font.inter_bold, FontWeight.Bold),
)

/**
 * Figma design system type scale (file 6DprZ1ick6ODeG9iwEVFxp). Single source for both
 * [AutamedicaTokens.Typography] and the Material3 [AutamedicaTypography].
 * Declared here, after [InterFont] and without referencing [AutamedicaTokens], so the
 * class initialization order of both holders can never form a cycle.
 */
internal val FigmaHeadingPage = TextStyle(
    fontFamily = InterFont,
    fontWeight = FontWeight.Bold,
    fontSize = 22.sp,
    lineHeight = 28.sp,
    letterSpacing = (-0.25).sp,
)

internal val FigmaHeadingSection = TextStyle(
    fontFamily = InterFont,
    fontWeight = FontWeight.SemiBold,
    fontSize = 16.sp,
    lineHeight = 22.sp,
    letterSpacing = (-0.15).sp,
)

internal val FigmaBody = TextStyle(
    fontFamily = InterFont,
    fontWeight = FontWeight.Normal,
    fontSize = 15.sp,
    lineHeight = 22.sp,
    letterSpacing = 0.sp,
)

internal val FigmaBodyStrong = FigmaBody.copy(fontWeight = FontWeight.SemiBold)

internal val FigmaLabelButton = TextStyle(
    fontFamily = InterFont,
    fontWeight = FontWeight.SemiBold,
    fontSize = 15.sp,
    lineHeight = 20.sp,
    letterSpacing = 0.sp,
)

internal val FigmaCaption = TextStyle(
    fontFamily = InterFont,
    fontWeight = FontWeight.Medium,
    fontSize = 12.sp,
    lineHeight = 16.sp,
    letterSpacing = 0.2.sp,
)

internal val FigmaBadge = TextStyle(
    fontFamily = InterFont,
    fontWeight = FontWeight.Bold,
    fontSize = 11.sp,
    lineHeight = 14.sp,
    letterSpacing = 0.2.sp,
)

/** Material3 roles mapped onto the Figma scale: only Figma sizes 22/16/15/12/11 exist. */
val AutamedicaTypography = Typography(
    headlineLarge = FigmaHeadingPage,
    headlineMedium = FigmaHeadingPage,
    titleLarge = FigmaHeadingPage,
    titleMedium = FigmaHeadingSection,
    titleSmall = FigmaBodyStrong,
    bodyLarge = FigmaBody,
    bodyMedium = FigmaBody,
    bodySmall = FigmaCaption,
    labelLarge = FigmaLabelButton,
    labelMedium = FigmaCaption,
    labelSmall = FigmaBadge,
)
