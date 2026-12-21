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
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Close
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.presentation.health.healthText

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
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.AutoAwesome,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                    tint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = reservePillLabel,
                    fontSize = 13.sp,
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
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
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
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.MonetizationOn,
                            contentDescription = null,
                            modifier = Modifier.size(13.dp),
                            tint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                        )
                        Spacer(modifier = Modifier.width(5.dp))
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
                        imageVector = Icons.Default.Close,
                        contentDescription = closeBannerDesc,
                        tint = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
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
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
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
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = benefitBalanceCredits.toString(),
                            fontSize = 36.sp,
                            fontWeight = FontWeight.Light,
                            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.TextPrimary,
                        )
                        Text(
                            text = healthText(es = "AUTA Créditos", pt = "Créditos AUTA"),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText,
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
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
                    .padding(top = 4.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = stringResource(R.string.health_reserve_cuidado_plan),
                        fontSize = 15.sp,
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
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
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
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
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
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 12.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.AutoAwesome,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = healthText(es = "Activar Plan Cuidado", pt = "Ativar Plano Cuidado"),
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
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
                            horizontal = 14.dp,
                            vertical = 12.dp,
                        ),
                    ) {
                        Text(
                            text = stringResource(R.string.health_reserve_view_details),
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp,
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowForward,
                            contentDescription = null,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                }
            }

            // Sub-information Tiles
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = Color(0x0DFFFFFF),
                    border = BorderStroke(1.dp, Color(0x14FFFFFF)),
                    modifier = Modifier.weight(1f),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.MedicalServices,
                                contentDescription = null,
                                tint = Color(0xFF38BDF8),
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = stringResource(R.string.health_reserve_catalog_title),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                            )
                        }
                        Text(
                            text = healthText(
                                es = "Especialistas y farmacia.",
                                pt = "Especialistas e farmácia.",
                            ),
                            fontSize = 10.sp,
                            color = Color(0xFF94A3B8),
                            lineHeight = 14.sp,
                        )
                    }
                }

                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = Color(0x0DFFFFFF),
                    border = BorderStroke(1.dp, Color(0x14FFFFFF)),
                    modifier = Modifier.weight(1f),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Description,
                                contentDescription = null,
                                tint = Color(0xFF38BDF8),
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = stringResource(R.string.health_reserve_history_title),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                            )
                        }
                        Text(
                            text = healthText(
                                es = "Historial de créditos.",
                                pt = "Histórico de créditos.",
                            ),
                            fontSize = 10.sp,
                            color = Color(0xFF94A3B8),
                            lineHeight = 14.sp,
                        )
                    }
                }
            }
        }
    }
}
