package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material.icons.outlined.MonetizationOn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
fun HealthReserveCard(
    subscriptionTier: String,
    benefitBalanceCredits: Int,
    maxCapCredits: Int,
    isVisible: Boolean,
    onToggleVisibility: (Boolean) -> Unit,
    onSubscribeClick: () -> Unit,
    onViewDetailsClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val collapsedClickLabel = healthText(
        es = "Ver planes y Reserva de Salud de AutaMedica",
        pt = "Ver planos e Reserva de Saúde da AutaMedica",
    )
    val reservePillLabel = stringResource(R.string.health_reserve_plans_pill)
    val reserveShortLabel = stringResource(R.string.health_reserve_badge)
    val closeBannerDesc = healthText(
        es = "Cerrar banner de Reserva de Salud",
        pt = "Fechar banner da Reserva de Saúde",
    )

    if (!isVisible) {
        Surface(
            shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Pill,
            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxSurface,
            border = BorderStroke(1.dp, com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxBorder),
            modifier = modifier
                .fillMaxWidth()
                .sizeIn(minHeight = 48.dp)
                .clip(com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Pill)
                .clickable(
                    onClickLabel = collapsedClickLabel,
                    onClick = { onToggleVisibility(true) },
                ),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            ) {
                Icon(
                    imageVector = Icons.Outlined.AutoAwesome,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                    tint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = reservePillLabel,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = FontWeight.Bold,
                    color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextPrimary,
                )
            }
        }
        return
    }

    // White + Sky Blue Card
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.SheetTop,
        color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxBorder),
        shadowElevation = com.autamedica.android.presentation.theme.AutamedicaTokens.Elevation.Card,
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Pill,
                    color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(1.dp, com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxBorder),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.MonetizationOn,
                            contentDescription = null,
                            modifier = Modifier.size(13.dp),
                            tint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                        Text(
                            text = reserveShortLabel,
                            style = com.autamedica.android.presentation.theme.AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                        )
                    }
                }

                IconButton(
                    onClick = { onToggleVisibility(false) },
                    modifier = Modifier.size(48.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = closeBannerDesc,
                        tint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                Text(
                    text = stringResource(R.string.health_reserve_title),
                    style = com.autamedica.android.presentation.theme.AutamedicaTokens.Typography.Title,
                    color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextPrimary,
                )
                Text(
                    text = stringResource(R.string.health_reserve_subtitle),
                    style = com.autamedica.android.presentation.theme.AutamedicaTokens.Typography.Body,
                    color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextSecondary,
                )
            }

            if (subscriptionTier != "free" && maxCapCredits > 0) Surface(
                shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Dialog,
                color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(1.dp, com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = stringResource(R.string.health_reserve_balance_available),
                            style = com.autamedica.android.presentation.theme.AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextMuted,
                            letterSpacing = 0.8.sp,
                        )
                        Icon(
                            imageVector = Icons.Outlined.AutoAwesome,
                            contentDescription = null,
                            tint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                            modifier = Modifier.size(16.dp),
                        )
                    }

                    Row(
                        verticalAlignment = Alignment.Bottom,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = benefitBalanceCredits.toString(),
                            fontSize = 36.sp, // Excepción #1255: glifo de display (avatar/emoji/contador), fuera de la escala de texto Figma
                            fontWeight = FontWeight.Light,
                            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextPrimary,
                        )
                        Text(
                            text = healthText(es = "AUTA Créditos", pt = "Créditos AUTA"),
                            fontSize = AutamedicaTokens.Typography.Body.fontSize,
                            fontWeight = FontWeight.SemiBold,
                            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = stringResource(R.string.health_reserve_capacity_accumulated),
                                style = com.autamedica.android.presentation.theme.AutamedicaTokens.Typography.Caption,
                                color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextMuted,
                            )
                            Text(
                                text = "$benefitBalanceCredits / $maxCapCredits pts",
                                style = com.autamedica.android.presentation.theme.AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.SemiBold,
                                color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextSecondary,
                            )
                        }

                        val progressFraction = (benefitBalanceCredits.toFloat() / maxCapCredits.toFloat()).coerceIn(0f, 1f)
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(8.dp)
                                .clip(com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Pill)
                                .background(com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.SurfaceMuted),
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(fraction = progressFraction.coerceAtLeast(0.04f))
                                    .height(8.dp)
                                    .clip(com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Pill)
                                    .background(com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.BrandCeleste),
                            )
                        }
                    }
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = AutamedicaTokens.Spacing.Xxs),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Text(
                        text = stringResource(R.string.health_reserve_cuidado_plan),
                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        fontWeight = FontWeight.Bold,
                        color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextPrimary,
                    )
                    Surface(
                        shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Pill,
                        color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxSurface,
                        border = BorderStroke(1.dp, com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxBorder),
                    ) {
                        Text(
                            text = healthText(es = "Pix o Tarjeta", pt = "Pix ou Cartão"),
                            style = com.autamedica.android.presentation.theme.AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    listOf(
                        stringResource(R.string.health_reserve_tag_specialists),
                        stringResource(R.string.health_reserve_tag_accrual),
                        stringResource(R.string.health_reserve_tag_no_expiration),
                    ).forEach { tag ->
                        Surface(
                            shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Pill,
                            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(1.dp, com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.Border),
                        ) {
                            Text(
                                text = tag,
                                style = com.autamedica.android.presentation.theme.AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Medium,
                                color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextSecondary,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    Button(
                        onClick = onSubscribeClick,
                        shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Pill,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.BrandCeleste,
                            contentColor = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.OnBrandCeleste,
                        ),
                        modifier = Modifier
                            .weight(1f)
                            .sizeIn(minHeight = 48.dp),
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = AutamedicaTokens.Spacing.Sm),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.AutoAwesome,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = healthText(es = "Activar Plan Cuidado", pt = "Ativar Plano Cuidado"),
                            fontWeight = FontWeight.Bold,
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        )
                    }

                    OutlinedButton(
                        onClick = onViewDetailsClick,
                        shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            com.autamedica.android.presentation.theme.AutamedicaTokens.Sizing.BorderInteractive,
                            com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextPrimary,
                        ),
                        modifier = Modifier.sizeIn(minHeight = 48.dp),
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Sm,
                        ),
                    ) {
                        Text(
                            text = stringResource(R.string.health_reserve_view_details),
                            fontWeight = FontWeight.SemiBold,
                            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                            contentDescription = null,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                }
            }

            // Sub-information Tiles
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                HealthReserveSubTile(
                    icon = Icons.Outlined.MedicalServices,
                    title = stringResource(R.string.health_reserve_catalog_title),
                    subtitle = healthText(
                        es = "Especialistas y farmacia.",
                        pt = "Especialistas e farmácia.",
                    ),
                    modifier = Modifier.weight(1f),
                )

                HealthReserveSubTile(
                    icon = Icons.Outlined.Description,
                    title = stringResource(R.string.health_reserve_history_title),
                    subtitle = healthText(
                        es = "Historial de créditos.",
                        pt = "Histórico de créditos.",
                    ),
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun HealthReserveSubTile(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Dialog,
        color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(1.dp, com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.Border),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                    modifier = Modifier.size(14.dp),
                )
                Text(
                    text = title,
                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                    fontWeight = FontWeight.SemiBold,
                    color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextPrimary,
                )
            }
            Text(
                text = subtitle,
                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextSecondary,
                lineHeight = AutamedicaTokens.Typography.Badge.lineHeight,
            )
        }
    }
}
