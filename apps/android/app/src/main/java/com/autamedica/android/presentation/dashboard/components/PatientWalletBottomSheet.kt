package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CardGiftcard
import androidx.compose.material.icons.outlined.CreditCard
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.WalletMovement
import com.autamedica.android.domain.model.WalletTopupStatus
import com.autamedica.android.presentation.common.AuModalBottomSheet
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PatientWalletBottomSheet(
    walletBalanceCents: Long,
    walletCurrency: String? = null,
    freeConsultationsCount: Int,
    onDismiss: () -> Unit,
    onTopupClick: () -> Unit,
    onReserveClick: () -> Unit,
    modifier: Modifier = Modifier,
    lockedCreditCents: Long = 0L,
    movements: List<WalletMovement> = emptyList(),
    isRefreshingWallet: Boolean = false,
    topupStatus: WalletTopupStatus? = null,
    onRefreshWallet: () -> Unit = {},
    onDismissTopupStatus: () -> Unit = {},
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var selectedMovementForReceipt by remember { mutableStateOf<WalletMovement?>(null) }

    AuModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            // Header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(RoundedCornerShape(AutamedicaTokens.Radius.Lg))
                        .background(Color(0xFFF1F5F9)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.AccountBalanceWallet,
                        contentDescription = null,
                        tint = Color(0xFF334155),
                        modifier = Modifier.size(22.dp),
                    )
                }
                Column {
                    Text(
                        text = stringResource(R.string.wallet_heading),
                        fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                        fontWeight = FontWeight.Bold,
                        color = AuTextTertiary,
                        letterSpacing = 0.8.sp,
                    )
                    Text(
                        text = stringResource(R.string.wallet_subheading),
                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        fontWeight = FontWeight.Bold,
                        color = AuTextPrimary,
                    )
                }
            }

            // Balances Info Grid
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                // Available Balance
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                    color = Color(0xFFF8FAFC),
                    border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(AutamedicaTokens.Spacing.Md),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.CreditCard,
                                contentDescription = null,
                                tint = Color(0xFF64748B),
                                modifier = Modifier.size(20.dp),
                            )
                            Text(
                                text = stringResource(R.string.wallet_balance_label),
                                fontSize = AutamedicaTokens.Typography.Body.fontSize,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF334155),
                            )
                        }
                        val formattedBalance = formatCents(walletBalanceCents, walletCurrency)
                        Text(
                            text = formattedBalance,
                            fontSize = AutamedicaTokens.Typography.Section.fontSize,
                            fontWeight = FontWeight.Bold,
                            color = AuTextPrimary,
                        )
                    }
                }

                // Locked credit reserved for in-progress mixed payments
                WalletLockedBalanceBanner(
                    lockedCreditCents = lockedCreditCents,
                    currency = walletCurrency,
                )

                // Webhook-safe top-up status banner (never promises accreditation before webhook)
                topupStatus?.let { status ->
                    WalletTopupStatusBanner(
                        status = status,
                        onRefresh = onRefreshWallet,
                        onDismiss = onDismissTopupStatus,
                    )
                }

                // Gift Consultations
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                    color = Color(0xFFF8FAFC),
                    border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(AutamedicaTokens.Spacing.Md),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.CardGiftcard,
                                contentDescription = null,
                                tint = Color(0xFF0284C7),
                                modifier = Modifier.size(20.dp),
                            )
                            Text(
                                text = stringResource(R.string.wallet_free_consultations_label),
                                fontSize = AutamedicaTokens.Typography.Body.fontSize,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF334155),
                            )
                        }
                        Text(
                            text = if (freeConsultationsCount > 0) {
                                stringResource(R.string.wallet_free_consultations_count, freeConsultationsCount)
                            } else {
                                stringResource(R.string.wallet_no_consultations)
                            },
                            fontSize = AutamedicaTokens.Typography.Body.fontSize,
                            fontWeight = FontWeight.Bold,
                            color = if (freeConsultationsCount > 0) Color(0xFF0284C7) else AuTextTertiary,
                        )
                    }
                }
            }

            // Recent Wallet Movements & Credit Receipts
            WalletMovementsSection(
                movements = movements,
                isRefreshing = isRefreshingWallet,
                onRefresh = onRefreshWallet,
                onSelectMovement = { movement -> selectedMovementForReceipt = movement },
            )

            // Action Buttons
            Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                Button(
                    onClick = {
                        onDismiss()
                        onReserveClick()
                    },
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF0284C7),
                        contentColor = Color.White,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .sizeIn(minHeight = 48.dp),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = AutamedicaTokens.Spacing.Md),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.AutoAwesome,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.wallet_health_reserve),
                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        fontWeight = FontWeight.Bold,
                    )
                }

                Button(
                    onClick = {
                        onDismiss()
                        onTopupClick()
                    },
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Pill),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFFF1F5F9),
                        contentColor = Color(0xFF050505),
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .sizeIn(minHeight = 48.dp),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = AutamedicaTokens.Spacing.Md),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Add,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.wallet_topup),
                        fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
        }
    }

    selectedMovementForReceipt?.let { movement ->
        WalletMovementReceiptDialog(
            movement = movement,
            onDismiss = { selectedMovementForReceipt = null },
        )
    }
}
