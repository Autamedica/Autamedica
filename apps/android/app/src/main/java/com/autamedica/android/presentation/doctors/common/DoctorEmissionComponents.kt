package com.autamedica.android.presentation.doctors.common

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CenterFocusStrong
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.MonitorHeart
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.presentation.common.AuButton
import com.autamedica.android.presentation.common.AuButtonVariant
import com.autamedica.android.presentation.common.AuTopAppBar
import com.autamedica.android.presentation.common.AuTopAppBarAction
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Document domains sharing the unified AutaMedica Médico v3 Figma kit.
 */
enum class DoctorEmissionDomain {
    PRESCRIPTION,
    CERTIFICATE,
    ORDER,
    ;

    val ctaContainerColor: Color
        get() = when (this) {
            PRESCRIPTION -> AutamedicaTokens.Colors.BrandCeleste
            CERTIFICATE -> AutamedicaTokens.Colors.CertificateBright
            ORDER -> AutamedicaTokens.Colors.OrdersVivid
        }

    val ctaContentColor: Color
        get() = when (this) {
            PRESCRIPTION -> AutamedicaTokens.Colors.OnBrandCeleste
            CERTIFICATE -> AutamedicaTokens.Colors.TextPrimary
            ORDER -> Color.White
        }

    val badgeColor: Color
        get() = when (this) {
            PRESCRIPTION -> AutamedicaTokens.Colors.RxVivid
            CERTIFICATE -> AutamedicaTokens.Colors.CertificateVivid
            ORDER -> AutamedicaTokens.Colors.OrdersVivid
        }
}

/**
 * Saturated squircle icon badge used across v3 clinical creation, cards, and document hub.
 */
@Composable
fun VividFunctionIconBadge(
    icon: ImageVector,
    containerColor: Color,
    modifier: Modifier = Modifier,
    size: Dp = 40.dp,
    iconSize: Dp = 20.dp,
    cornerRadius: Dp = AutamedicaTokens.Radius.Md,
    contentColor: Color = Color.White,
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(cornerRadius))
            .background(containerColor),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = contentColor,
            modifier = Modifier.size(iconSize),
        )
    }
}

/**
 * Minimalist v3 top app bar without legal subtitles. Delegates to canonical [AuTopAppBar].
 */
@Composable
fun DoctorEmissionTopBar(
    title: String,
    backContentDescription: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    infoContentDescription: String? = null,
    onInfoClick: (() -> Unit)? = null,
) {
    AuTopAppBar(
        title = title,
        onBack = onBack,
        backContentDescription = backContentDescription,
        action = if (onInfoClick != null && infoContentDescription != null) {
            AuTopAppBarAction.Info(
                contentDescription = infoContentDescription,
                onClick = onInfoClick,
            )
        } else {
            AuTopAppBarAction.None
        },
        modifier = modifier,
    )
}

/**
 * Single dominant primary action button colored per clinical document domain (>= 52 dp tall).
 * Delegates to canonical [AuButton].
 */
@Composable
fun DoctorEmissionPrimaryButton(
    text: String,
    domain: DoctorEmissionDomain,
    enabled: Boolean,
    isLoading: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    isBlocked: Boolean = false,
    leadingIcon: ImageVector? = null,
) {
    val variant = when (domain) {
        DoctorEmissionDomain.PRESCRIPTION -> AuButtonVariant.PRIMARY_RECEITA
        DoctorEmissionDomain.CERTIFICATE -> AuButtonVariant.PRIMARY_ATESTADO
        DoctorEmissionDomain.ORDER -> AuButtonVariant.PRIMARY_PEDIDO
    }
    AuButton(
        text = text,
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        variant = variant,
        enabled = enabled,
        isLoading = isLoading,
        isBlocked = isBlocked,
        leadingIcon = leadingIcon,
        minHeight = 52.dp,
    )
}

/**
 * Returns (icon, vividColor, softSurfaceColor) matching Figma v3 clinical order badges.
 */
fun StudyType.vividIconAndColors(): Triple<ImageVector, Color, Color> = when (this) {
    StudyType.LABORATORY -> Triple(
        Icons.Rounded.Science,
        AutamedicaTokens.Colors.OrdersVivid,
        AutamedicaTokens.Colors.OrdersSurface,
    )
    StudyType.IMAGING -> Triple(
        Icons.Rounded.CenterFocusStrong,
        AutamedicaTokens.Colors.ImagingVivid,
        AutamedicaTokens.Colors.RxSurface,
    )
    StudyType.CARDIOLOGY -> Triple(
        Icons.Rounded.MonitorHeart,
        AutamedicaTokens.Colors.CardioVivid,
        AutamedicaTokens.Colors.DangerTint,
    )
    StudyType.OTHER -> Triple(
        Icons.Rounded.Layers,
        AutamedicaTokens.Colors.OtherOrdersVivid,
        AutamedicaTokens.Colors.OrdersSurface,
    )
}
