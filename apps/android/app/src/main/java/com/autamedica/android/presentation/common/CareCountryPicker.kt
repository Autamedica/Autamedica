package com.autamedica.android.presentation.common

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import com.autamedica.android.domain.model.CareMarket
import com.autamedica.android.presentation.main.PatientSession
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AuBorder
import com.autamedica.android.presentation.theme.AuSurface
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.Primary

/**
 * Explicit clinical jurisdiction selector shared by pharmacy intake and Agenda.
 * The onClick does not infer or persist a care country from UI locale; callers
 * own that decision and validate it against their corresponding backend.
 */
@Composable
fun CareCountryPicker(
    selectedCountry: String?,
    onCountrySelected: (String) -> Unit,
    modifier: Modifier = Modifier,
    showTitle: Boolean = true,
    showMedicalRegistration: Boolean = false,
    enabled: Boolean = true,
) {
    val haptic = LocalHapticFeedback.current
    Column(modifier = modifier) {
        if (showTitle) {
            Text(
                text = stringResource(R.string.pharmacy_flow_country_title),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = AuTextPrimary,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            listOf(Triple("AR", "🇦🇷", "Argentina"), Triple("BR", "🇧🇷", "Brasil")).forEach { (country, flag, label) ->
                val selected = selectedCountry == country
                val accessibilityLabel = stringResource(R.string.pharmacy_flow_country_select, label)
                Surface(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onCountrySelected(country)
                    },
                    enabled = enabled,
                    modifier = Modifier
                        .weight(1f)
                        .height(116.dp)
                        .semantics { contentDescription = accessibilityLabel },
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                    color = if (selected) Primary.copy(alpha = 0.08f) else AuSurface,
                    border = BorderStroke(
                        if (selected) 2.dp else 1.dp,
                        if (selected) Primary else AuBorder,
                    ),
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                    ) {
                        Text(text = flag, fontSize = 32.sp) // Excepción #1255: glifo de display (avatar/emoji/contador), fuera de la escala de texto Figma
                        Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = AuTextPrimary,
                            )
                            if (selected) {
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = Primary,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                        }
                        Text(
                            text = if (showMedicalRegistration) {
                                if (country == "BR") "CRM" else "MN / MP"
                            } else {
                                if (country == "BR") "Português · BRL" else "Español · ARS"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextSecondary,
                        )
                    }
                }
            }
        }
    }
}

internal val LocalCareMarket = staticCompositionLocalOf<CareMarket?> { null }
private val LocalSelectMarket = staticCompositionLocalOf<(String) -> Unit> { {} }

@Composable
internal fun PatientMarketContent(
    session: PatientSession.Ready,
    select: (String) -> Unit,
    dismissError: () -> Unit,
    content: @Composable () -> Unit,
) {
    if (session.patient != null && session.market == null) {
        Column(Modifier.fillMaxWidth().padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = 72.dp)) {
            CareCountryPicker(null, select)
        }
    } else {
        CompositionLocalProvider(LocalCareMarket provides session.market, LocalSelectMarket provides select) {
            content()
        }
    }
    if (session.switchFailed) {
        AlertDialog(
            onDismissRequest = dismissError,
            title = { Text(stringResource(R.string.appointments_error_country_save)) },
            confirmButton = {
                TextButton(onClick = dismissError) { Text(stringResource(R.string.common_back)) }
            },
        )
    }
}

@Composable
internal fun PatientMarketSelector() {
    val market = LocalCareMarket.current ?: return
    val select = LocalSelectMarket.current
    var expanded by remember { mutableStateOf(false) }
    Surface(
        onClick = { expanded = true },
        color = Color(0xFFF0F9FF),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        modifier = Modifier.fillMaxWidth().padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = 3.dp),
    ) {
        Row(
            Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                if (market == CareMarket.BR) "🇧🇷 Brasil · Português · BRL" else "🇦🇷 Argentina · Español · ARS",
                fontSize = AutamedicaTokens.Typography.Caption.fontSize, fontWeight = FontWeight.SemiBold, color = Color(0xFF0369A1),
                modifier = Modifier.weight(1f),
            )
            Text(stringResource(R.string.patient_market_change), fontSize = AutamedicaTokens.Typography.Caption.fontSize, color = Color(0xFF0284C7))
        }
    }
    if (expanded) {
        AlertDialog(
            onDismissRequest = { expanded = false },
            containerColor = Color.White,
            text = {
                CareCountryPicker(market.name, { country ->
                    expanded = false
                    select(country)
                })
            },
            confirmButton = {
                TextButton(onClick = { expanded = false }) { Text(stringResource(R.string.common_back)) }
            },
        )
    }
}
