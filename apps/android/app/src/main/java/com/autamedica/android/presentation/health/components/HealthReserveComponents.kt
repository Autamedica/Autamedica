package com.autamedica.android.presentation.health.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.presentation.health.BenefitCategoryItem
import com.autamedica.android.presentation.health.ReservePlan
import com.autamedica.android.presentation.health.formatLocalizedMonthlyPlanPrice
import com.autamedica.android.presentation.health.formatLocalizedReferenceAmount
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.health.isPortugueseUi
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
internal fun BenefitCategoryCard(
    category: BenefitCategoryItem,
    currentCredits: Int,
    hasEnoughCredits: Boolean,
    isBrazilMarket: Boolean,
) {
    val isPortuguese = isPortugueseUi()
    val badgeBg = when (category.categoryKey) {
        "labs" -> AutamedicaTokens.Colors.SuccessSurface
        "pharmacy" -> AutamedicaTokens.Colors.OrdersSurface
        else -> AutamedicaTokens.Colors.RxSurface
    }
    Surface(
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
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
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f),
                ) {
                    Box(
                        modifier = Modifier
                            .size(38.dp)
                            .clip(CircleShape)
                            .background(badgeBg),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = category.icon,
                            contentDescription = null,
                            tint = category.accentColor,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text(
                            text = category.title,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        Text(
                            text = "Valor particular ref.: ${
                                formatLocalizedReferenceAmount(
                                    category.referenceMarketPriceArs,
                                    isPortuguese,
                                    isBrazilMarket = isBrazilMarket,
                                )
                            }",
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                }

                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = badgeBg,
                ) {
                    Text(
                        text = "${category.creditsCost} pts",
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = category.accentColor,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }

            Text(
                text = category.description,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
                lineHeight = 17.sp,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = category.examples,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(8.dp))
                if (hasEnoughCredits) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = AutamedicaTokens.Colors.SuccessSurface,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.SuccessBorder),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.CheckCircle,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.SuccessText,
                                modifier = Modifier.size(12.dp),
                            )
                            Spacer(Modifier.width(4.dp))
                            Text(
                                text = healthText("Alcanza con tu saldo", "Disponível no seu saldo"),
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.SuccessText,
                            )
                        }
                    }
                } else {
                    val missingCredits = category.creditsCost - currentCredits
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = AutamedicaTokens.Colors.SurfaceMuted,
                    ) {
                        Text(
                            text = healthText("Faltan $missingCredits pts", "Faltam $missingCredits pts"),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun DetailedPlanCard(
    plan: ReservePlan,
    isCurrentPlan: Boolean,
    isBrazilMarket: Boolean,
    onSelect: () -> Unit,
) {
    val isPortuguese = isPortugueseUi()
    val planSurfaceTint = when (plan.tierKey) {
        "cuidado" -> AutamedicaTokens.Colors.RxSurface
        "familiar" -> AutamedicaTokens.Colors.OrdersSurface
        else -> AutamedicaTokens.Colors.SurfaceMuted
    }
    Surface(
        shape = AutamedicaTokens.Shapes.Dialog,
        color = if (isCurrentPlan) AutamedicaTokens.Colors.SurfaceSubtle else AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            width = if (isCurrentPlan) 2.dp else 1.dp,
            color = if (isCurrentPlan) plan.color else AutamedicaTokens.Colors.Border,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(CircleShape)
                        .background(planSurfaceTint),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = plan.icon,
                        contentDescription = null,
                        tint = plan.color,
                        modifier = Modifier.size(22.dp),
                    )
                }
                Spacer(Modifier.width(12.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = plan.name,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        if (plan.badgeText != null) {
                            Spacer(Modifier.width(8.dp))
                            Surface(
                                shape = AutamedicaTokens.Shapes.Pill,
                                color = planSurfaceTint,
                            ) {
                                Text(
                                    text = plan.badgeText,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = plan.color,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                )
                            }
                        }
                    }
                    Text(
                        text = formatLocalizedMonthlyPlanPrice(
                            plan = plan,
                            isPortuguese = isPortuguese,
                            isBrazilMarket = isBrazilMarket,
                        ),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (plan.priceMonthlyArs > 0) plan.color else AutamedicaTokens.Colors.TextSecondary,
                    )
                }

                if (isCurrentPlan) {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Pill,
                        color = planSurfaceTint,
                    ) {
                        Text(
                            text = healthText("Plan Activo", "Plano Ativo"),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = plan.color,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                        )
                    }
                }
            }

            Text(
                text = plan.summaryText,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
                lineHeight = 17.sp,
            )

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                plan.features.forEach { feature ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = if (feature.included) Icons.Outlined.CheckCircle else Icons.Outlined.Lock,
                            contentDescription = null,
                            tint = if (feature.included) plan.color else AutamedicaTokens.Colors.TextMuted.copy(alpha = 0.45f),
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = feature.label,
                            style = AutamedicaTokens.Typography.Caption,
                            color = if (feature.included) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.TextMuted.copy(alpha = 0.65f),
                        )
                    }
                }
            }

            if (!isCurrentPlan) {
                val (containerColor, contentColor) = if (plan.tierKey == "cuidado") {
                    AutamedicaTokens.Colors.BrandCeleste to AutamedicaTokens.Colors.OnBrandCeleste
                } else {
                    plan.color to Color.White
                }
                Button(
                    onClick = onSelect,
                    modifier = Modifier
                        .fillMaxWidth()
                        .sizeIn(minHeight = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = containerColor,
                        contentColor = contentColor,
                    ),
                ) {
                    Text(
                        text = if (plan.priceMonthlyArs > 0) {
                            if (isPortuguese) "Ativar Plano ${plan.name}" else "Activar Plan ${plan.name}"
                        } else {
                            healthText("Elegir Plan Gratuito", "Escolher Plano Gratuito")
                        },
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                    )
                    Spacer(Modifier.width(6.dp))
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.ArrowForward,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                    )
                }
            } else {
                OutlinedButton(
                    onClick = {},
                    modifier = Modifier
                        .fillMaxWidth()
                        .sizeIn(minHeight = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(1.dp, plan.color.copy(alpha = 0.4f)),
                ) {
                    Text(
                        text = healthText("Tu membresía actual", "Sua assinatura atual"),
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.sp,
                        color = plan.color,
                    )
                }
            }
        }
    }
}

@Composable
internal fun FaqAccordionItem(
    question: String,
    answer: String,
) {
    var expanded by remember { mutableStateOf(false) }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(AutamedicaTokens.Shapes.Tag)
            .clickable(
                role = Role.Button,
                onClick = { expanded = !expanded },
            )
            .padding(vertical = 6.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = question,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = if (expanded) "▲" else "▼",
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
            )
        }
        AnimatedVisibility(
            visible = expanded,
            enter = fadeIn(),
            exit = fadeOut(),
        ) {
            Text(
                text = answer,
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
                lineHeight = 17.sp,
                modifier = Modifier.padding(top = 6.dp),
            )
        }
    }
}
