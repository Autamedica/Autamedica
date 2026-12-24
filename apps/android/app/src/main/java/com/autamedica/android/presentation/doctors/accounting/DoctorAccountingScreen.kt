package com.autamedica.android.presentation.doctors.accounting

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.common.AuStatusPill
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.text.NumberFormat
import java.util.Currency
import java.util.Locale

private fun formatMoney(cents: Long, currency: String?): String {
    if (currency.isNullOrBlank()) return "Sin liquidaciones"
    val locale = if (currency == "BRL") Locale.forLanguageTag("pt-BR") else Locale.forLanguageTag("es-AR")
    return runCatching {
        NumberFormat.getCurrencyInstance(locale).apply {
            this.currency = Currency.getInstance(currency)
        }.format(cents / 100.0)
    }.getOrDefault("Importe no disponible")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorAccountingScreen(
    onNavigateBack: () -> Unit,
    viewModel: DoctorAccountingViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    Scaffold(
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Text(
                            text = stringResource(R.string.accounting_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = onNavigateBack) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = stringResource(R.string.clinical_ops_back),
                                tint = AutamedicaTokens.Colors.TextPrimary,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                            )
                        }
                    },
                    actions = {
                        TextButton(
                            onClick = viewModel::refresh,
                            enabled = !state.isLoading,
                            colors = ButtonDefaults.textButtonColors(
                                contentColor = AutamedicaTokens.Colors.SkyAction,
                                disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                            ),
                            modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        ) {
                            Text(
                                text = "Actualizar",
                                style = AutamedicaTokens.Typography.BodyStrong,
                            )
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = AutamedicaTokens.Colors.Surface,
                    ),
                )
                HorizontalDivider(
                    thickness = AutamedicaTokens.Sizing.BorderHairline,
                    color = AutamedicaTokens.Colors.Border,
                )
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            if (state.isLoading) {
                item {
                    Box(
                        modifier = Modifier.fillMaxWidth(),
                        contentAlignment = Alignment.Center,
                    ) {
                        AuLoadingState()
                    }
                }
            } else if (state.error != null) {
                item {
                    AuErrorState(message = state.error.orEmpty())
                }
            } else {
                item {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = AutamedicaTokens.Shapes.Dialog,
                        color = AutamedicaTokens.Colors.RxSurface,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.RxBorder,
                        ),
                    ) {
                        Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
                            Text(
                                text = "Honorarios pagados registrados",
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.RxText,
                            )
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                            Text(
                                text = formatMoney(state.paidAmountCents, state.currency),
                                style = AutamedicaTokens.Typography.Title,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = "Los pagos y retiros se gestionan fuera de esta pantalla.",
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }
                }

                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        Surface(
                            modifier = Modifier.weight(1f),
                            shape = AutamedicaTokens.Shapes.Dialog,
                            color = AutamedicaTokens.Colors.Surface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.Border,
                            ),
                            shadowElevation = AutamedicaTokens.Elevation.Card,
                        ) {
                            Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
                                Text(
                                    text = stringResource(R.string.accounting_monthly_consultations_label),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextMuted,
                                )
                                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                                Text(
                                    text = state.totalConsultationsMonth.toString(),
                                    style = AutamedicaTokens.Typography.Title,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                        }
                        Surface(
                            modifier = Modifier.weight(1f),
                            shape = AutamedicaTokens.Shapes.Dialog,
                            color = AutamedicaTokens.Colors.Surface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.Border,
                            ),
                            shadowElevation = AutamedicaTokens.Elevation.Card,
                        ) {
                            Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
                                Text(
                                    text = "Honorarios pendientes registrados",
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextMuted,
                                )
                                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                                Text(
                                    text = formatMoney(state.pendingSettlementCents, state.currency),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                        }
                    }
                }

                item {
                    Text(
                        text = "Liquidaciones registradas",
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                }
                if (state.transactions.isEmpty()) {
                    item {
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = AutamedicaTokens.Shapes.Dialog,
                            color = AutamedicaTokens.Colors.SurfaceSubtle,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.Border,
                            ),
                        ) {
                            Text(
                                text = "No se registran honorarios en la cuenta del médico.",
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                            )
                        }
                    }
                } else {
                    items(state.transactions, key = { it.id }) { tx ->
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = AutamedicaTokens.Shapes.Dialog,
                            color = AutamedicaTokens.Colors.Surface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.Border,
                            ),
                            shadowElevation = AutamedicaTokens.Elevation.Card,
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(AutamedicaTokens.Spacing.Md),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                                    Text(
                                        text = "Honorarios de consulta",
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                    Text(
                                        text = tx.date,
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                    )
                                }
                                Column(
                                    horizontalAlignment = Alignment.End,
                                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                                ) {
                                    Text(
                                        text = formatMoney(tx.amountCents, tx.currency),
                                        style = AutamedicaTokens.Typography.BodyStrong,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                    AuStatusPill(
                                        label = tx.status,
                                        containerColor = AutamedicaTokens.Colors.SurfaceSubtle,
                                        borderColor = AutamedicaTokens.Colors.Border,
                                        contentColor = AutamedicaTokens.Colors.TextSecondary,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
