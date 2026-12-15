package com.autamedica.android.presentation.doctors.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CenterFocusStrong
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.MonitorHeart
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.autamedica.android.domain.model.StudyType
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
 * Minimalist v3 top app bar without legal subtitles. Optional trailing info trigger hosts regulatory notes on demand.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorEmissionTopBar(
    title: String,
    backContentDescription: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    infoContentDescription: String? = null,
    onInfoClick: (() -> Unit)? = null,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        TopAppBar(
            title = {
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            },
            navigationIcon = {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier.minimumInteractiveComponentSize(),
                ) {
                    Surface(
                        shape = CircleShape,
                        color = AutamedicaTokens.Colors.SurfaceSubtle,
                        modifier = Modifier.size(40.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = backContentDescription,
                                tint = AutamedicaTokens.Colors.TextPrimary,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                        }
                    }
                }
            },
            actions = {
                if (onInfoClick != null && infoContentDescription != null) {
                    IconButton(
                        onClick = onInfoClick,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.Border,
                            ),
                            modifier = Modifier.size(40.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Rounded.Info,
                                    contentDescription = infoContentDescription,
                                    tint = AutamedicaTokens.Colors.TextSecondary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = AutamedicaTokens.Colors.Background,
            ),
        )
        HorizontalDivider(
            thickness = AutamedicaTokens.Sizing.BorderHairline,
            color = AutamedicaTokens.Colors.Border,
        )
    }
}

/**
 * Single dominant primary action button colored per clinical document domain (>= 52 dp tall).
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
    val useDisabledAppearance = !enabled || isBlocked
    val containerColor = if (useDisabledAppearance) {
        AutamedicaTokens.Colors.DisabledSurface
    } else {
        domain.ctaContainerColor
    }
    val contentColor = if (useDisabledAppearance) {
        AutamedicaTokens.Colors.DisabledContent
    } else {
        domain.ctaContentColor
    }
    val border = if (useDisabledAppearance) {
        BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DisabledBorder)
    } else {
        null
    }

    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .heightIn(min = 52.dp),
        shape = AutamedicaTokens.Shapes.Card,
        border = border,
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = contentColor,
            disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
            disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
        ),
    ) {
        if (isLoading) {
            CircularProgressIndicator(
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                color = contentColor,
                strokeWidth = 2.dp,
            )
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
        } else if (leadingIcon != null) {
            Icon(
                imageVector = leadingIcon,
                contentDescription = null,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
            )
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
        }
        Text(
            text = text,
            style = AutamedicaTokens.Typography.BodyStrong,
            maxLines = 1,
            softWrap = false,
            overflow = TextOverflow.Ellipsis,
        )
    }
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
