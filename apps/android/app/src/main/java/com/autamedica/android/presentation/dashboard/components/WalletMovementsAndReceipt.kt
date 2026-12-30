package com.autamedica.android.presentation.dashboard.components

import android.content.Intent
import androidx.annotation.StringRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.WalletMovement
import com.autamedica.android.domain.model.WalletMovementCategory
import com.autamedica.android.domain.model.WalletReceiptFormatter
import com.autamedica.android.domain.model.WalletReceiptTextLabels
import com.autamedica.android.domain.model.WalletTopupStatus
import com.autamedica.android.presentation.common.AuDialog
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.util.Locale

@StringRes
internal fun walletMovementKindLabelRes(category: WalletMovementCategory): Int = when (category) {
    WalletMovementCategory.CREDIT -> R.string.wallet_movement_kind_credit
    WalletMovementCategory.REFUND -> R.string.wallet_movement_kind_refund
    WalletMovementCategory.PAYMENT -> R.string.wallet_movement_kind_payment
    WalletMovementCategory.RESERVATION -> R.string.wallet_movement_kind_reservation
    WalletMovementCategory.REVERSAL -> R.string.wallet_movement_kind_reversal
    WalletMovementCategory.ADJUSTMENT -> R.string.wallet_movement_kind_adjustment
    WalletMovementCategory.OTHER -> R.string.wallet_movement_kind_other
}

@Composable
fun WalletLockedBalanceBanner(
    lockedCreditCents: Long,
    currency: String?,
    modifier: Modifier = Modifier,
) {
    if (lockedCreditCents <= 0L) return
    val formattedLocked = formatCents(lockedCreditCents, currency)

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = AutamedicaTokens.Colors.RxSurface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = Icons.Outlined.Lock,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.SkyAction,
                modifier = Modifier.size(16.dp),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.wallet_locked_balance_summary, formattedLocked),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.RxText,
                )
                Text(
                    text = stringResource(R.string.wallet_locked_balance_hint),
                    style = AutamedicaTokens.Typography.Badge,
                    fontWeight = FontWeight.Normal,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        }
    }
}

@Composable
fun WalletTopupStatusBanner(
    status: WalletTopupStatus,
    onRefresh: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val (icon, iconTint, containerColor, borderColor, titleRes, bodyRes) = when (status) {
        WalletTopupStatus.PENDING_WEBHOOK -> WalletStatusVisual(
            icon = Icons.Rounded.Schedule,
            iconTint = AutamedicaTokens.Colors.SkyAction,
            containerColor = AutamedicaTokens.Colors.RxSurface,
            borderColor = AutamedicaTokens.Colors.RxBorder,
            titleRes = R.string.wallet_topup_status_pending_title,
            bodyRes = R.string.wallet_topup_status_pending_body,
        )
        WalletTopupStatus.CONFIRMED_CREDITED -> WalletStatusVisual(
            icon = Icons.Rounded.CheckCircle,
            iconTint = AutamedicaTokens.Colors.SkyAction,
            containerColor = AutamedicaTokens.Colors.RxSurface,
            borderColor = AutamedicaTokens.Colors.RxBorder,
            titleRes = R.string.wallet_topup_status_confirmed_title,
            bodyRes = R.string.wallet_topup_status_confirmed_body,
        )
        WalletTopupStatus.FAILED -> WalletStatusVisual(
            icon = Icons.Rounded.ErrorOutline,
            iconTint = AutamedicaTokens.Colors.DangerText,
            containerColor = AutamedicaTokens.Colors.DangerSurface,
            borderColor = AutamedicaTokens.Colors.DangerBorder,
            titleRes = R.string.wallet_topup_status_failed_title,
            bodyRes = R.string.wallet_topup_status_failed_body,
        )
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Card,
        color = containerColor,
        border = BorderStroke(1.dp, borderColor),
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = iconTint,
                modifier = Modifier
                    .padding(top = 2.dp)
                    .size(18.dp),
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                Text(
                    text = stringResource(titleRes),
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                Text(
                    text = stringResource(bodyRes),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
                if (status == WalletTopupStatus.PENDING_WEBHOOK) {
                    TextButton(
                        onClick = onRefresh,
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.SkyAction,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                        Text(
                            text = stringResource(R.string.wallet_movements_refresh_cta),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.SkyAction,
                        )
                    }
                }
            }
            IconButton(
                onClick = onDismiss,
                modifier = Modifier.size(48.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Close,
                    contentDescription = stringResource(R.string.wallet_receipt_close),
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }
}

private data class WalletStatusVisual(
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val iconTint: Color,
    val containerColor: Color,
    val borderColor: Color,
    @StringRes val titleRes: Int,
    @StringRes val bodyRes: Int,
)

@Composable
fun WalletMovementsSection(
    movements: List<WalletMovement>,
    isRefreshing: Boolean,
    onRefresh: () -> Unit,
    onSelectMovement: (WalletMovement) -> Unit,
    modifier: Modifier = Modifier,
    maxVisibleItems: Int = 8,
) {
    val locale = LocalConfiguration.current.locales[0] ?: Locale("es", "AR")
    val visibleMovements = movements.take(maxVisibleItems)

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                modifier = Modifier.weight(1f),
            ) {
                Icon(
                    imageVector = Icons.Rounded.History,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.SkyAction,
                    modifier = Modifier.size(18.dp),
                )
                Column {
                    Text(
                        text = stringResource(R.string.wallet_movements_heading),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = stringResource(R.string.wallet_movements_subtitle),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }

            IconButton(
                onClick = onRefresh,
                enabled = !isRefreshing,
                modifier = Modifier.size(48.dp),
            ) {
                if (isRefreshing) {
                    AuSpinner(
                        size = 18.dp,
                        strokeWidth = 2.dp,
                        color = AutamedicaTokens.Colors.SkyAction,
                    )
                } else {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = stringResource(R.string.wallet_movements_refresh_cta),
                        tint = AutamedicaTokens.Colors.SkyAction,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }

        if (visibleMovements.isEmpty()) {
            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = stringResource(R.string.wallet_movements_empty),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                )
            }
        } else {
            Surface(
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    visibleMovements.forEachIndexed { index, movement ->
                        WalletMovementRow(
                            movement = movement,
                            locale = locale,
                            onClick = { onSelectMovement(movement) },
                        )
                        if (index < visibleMovements.lastIndex) {
                            HorizontalDivider(
                                thickness = AutamedicaTokens.Sizing.BorderHairline,
                                color = AutamedicaTokens.Colors.Border,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WalletMovementRow(
    movement: WalletMovement,
    locale: Locale,
    onClick: () -> Unit,
) {
    val kindLabel = stringResource(walletMovementKindLabelRes(movement.category))
    val title = movement.reason?.takeIf { it.isNotBlank() } ?: kindLabel
    val formattedDate = movement.formatShortDate(locale)
    val signedAmount = movement.formattedSignedAmount()
    val resultingBalance = movement.formattedResultingBalance()
    val isCredit = !movement.isDebit

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .sizeIn(minHeight = 64.dp)
            .clickable(
                role = Role.Button,
                onClickLabel = stringResource(R.string.wallet_receipt_open_cd),
                onClick = onClick,
            )
            .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(AutamedicaTokens.Shapes.Tag)
                .background(
                    if (isCredit) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceSubtle,
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = if (isCredit) Icons.Rounded.Add else Icons.Outlined.Description,
                contentDescription = null,
                tint = if (isCredit) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.TextMuted,
                modifier = Modifier.size(18.dp),
            )
        }

        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = title,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = AutamedicaTokens.Colors.TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = formattedDate,
                style = AutamedicaTokens.Typography.Badge,
                fontWeight = FontWeight.Normal,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (!resultingBalance.isNullOrBlank()) {
                Text(
                    text = stringResource(R.string.wallet_movement_resulting_balance_inline, resultingBalance),
                    style = AutamedicaTokens.Typography.Badge,
                    fontWeight = FontWeight.Medium,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        Column(
            horizontalAlignment = Alignment.End,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = if (isCredit) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(
                    1.dp,
                    if (isCredit) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
                ),
            ) {
                Text(
                    text = signedAmount,
                    style = AutamedicaTokens.Typography.Badge,
                    fontWeight = FontWeight.Bold,
                    color = if (isCredit) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Xs,
                        vertical = AutamedicaTokens.Spacing.Xxs,
                    ),
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = stringResource(R.string.wallet_receipt_chip_label),
                    style = AutamedicaTokens.Typography.Badge,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.SkyAction,
                    maxLines = 1,
                    softWrap = false,
                )
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.SkyAction,
                    modifier = Modifier.size(14.dp),
                )
            }
        }
    }
}

@Composable
fun WalletMovementReceiptDialog(
    movement: WalletMovement,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val locale = LocalConfiguration.current.locales[0] ?: Locale("es", "AR")
    val kindLabel = stringResource(walletMovementKindLabelRes(movement.category))
    val reasonText = movement.reason?.takeIf { it.isNotBlank() } ?: kindLabel
    val dateText = movement.formatReceiptDate(locale)
    val expiryText = movement.formatExpiryDate(locale)
    val signedAmount = movement.formattedSignedAmount()
    val resultingBalanceFallback = stringResource(R.string.wallet_receipt_not_available)
    val resultingBalance = movement.formattedResultingBalance() ?: resultingBalanceFallback

    val receiptTitle = stringResource(R.string.wallet_receipt_title)
    val labels = WalletReceiptTextLabels(
        typeLabel = stringResource(R.string.wallet_receipt_field_type),
        amountLabel = stringResource(R.string.wallet_receipt_field_amount),
        resultingBalanceLabel = stringResource(R.string.wallet_receipt_field_resulting_balance),
        reasonLabel = stringResource(R.string.wallet_receipt_field_reason),
        dateLabel = stringResource(R.string.wallet_receipt_field_date),
        currencyLabel = stringResource(R.string.wallet_receipt_field_currency),
        referenceLabel = stringResource(R.string.wallet_receipt_field_reference),
        expiryLabel = stringResource(R.string.wallet_receipt_field_expiry),
        footerNote = stringResource(R.string.wallet_receipt_footer_note),
    )

    AuDialog(
        onDismissRequest = onDismiss,
        shape = AutamedicaTokens.Shapes.Dialog,
        containerColor = AutamedicaTokens.Colors.Surface,
        modifier = modifier,
        title = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(AutamedicaTokens.Shapes.Tag)
                        .background(AutamedicaTokens.Colors.RxSurface),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Description,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.SkyAction,
                        modifier = Modifier.size(20.dp),
                    )
                }
                Column {
                    Text(
                        text = receiptTitle,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = stringResource(R.string.wallet_receipt_subtitle, movement.shortReference()),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                // Highlighted sky-blue summary banner matching web receipt PDF layout
                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Text(
                            text = kindLabel,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.RxText,
                        )
                        Text(
                            text = signedAmount,
                            style = AutamedicaTokens.Typography.Title,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        Text(
                            text = stringResource(
                                R.string.wallet_receipt_resulting_balance_banner,
                                resultingBalance,
                            ),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }

                // Structured receipt rows
                WalletReceiptRow(label = labels.typeLabel, value = kindLabel)
                WalletReceiptRow(label = labels.amountLabel, value = signedAmount)
                WalletReceiptRow(label = labels.resultingBalanceLabel, value = resultingBalance)
                WalletReceiptRow(label = labels.reasonLabel, value = reasonText)
                WalletReceiptRow(label = labels.dateLabel, value = dateText)
                WalletReceiptRow(label = labels.currencyLabel, value = movement.currency)
                WalletReceiptRow(
                    label = labels.referenceLabel,
                    value = movement.id,
                    monospace = true,
                )
                if (!expiryText.isNullOrBlank()) {
                    WalletReceiptRow(label = labels.expiryLabel, value = expiryText)
                }
                if (!movement.appointmentId.isNullOrBlank()) {
                    WalletReceiptRow(
                        label = stringResource(R.string.wallet_receipt_field_appointment),
                        value = movement.appointmentId.take(8).uppercase(Locale.ROOT),
                        monospace = true,
                    )
                }

                Text(
                    text = labels.footerNote,
                    style = AutamedicaTokens.Typography.Badge,
                    fontWeight = FontWeight.Normal,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val receiptText = WalletReceiptFormatter.buildShareableReceiptText(
                        title = receiptTitle,
                        movement = movement,
                        kindLabel = kindLabel,
                        reasonText = reasonText,
                        dateText = dateText,
                        resultingBalanceFallback = resultingBalanceFallback,
                        labels = labels,
                        expiryText = expiryText,
                    )
                    val shareIntent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, receiptTitle)
                        putExtra(Intent.EXTRA_TEXT, receiptText)
                    }
                    runCatching {
                        context.startActivity(Intent.createChooser(shareIntent, receiptTitle))
                    }
                },
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.SkyAction,
                    contentColor = AutamedicaTokens.Colors.OnSkyAction,
                ),
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Share,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                Text(
                    text = stringResource(R.string.wallet_receipt_share_cta),
                    fontWeight = FontWeight.SemiBold,
                )
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text(
                    text = stringResource(R.string.wallet_receipt_close),
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        },
    )
}

@Composable
private fun WalletReceiptRow(
    label: String,
    value: String,
    monospace: Boolean = false,
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
    ) {
        Text(
            text = label,
            style = AutamedicaTokens.Typography.Badge,
            fontWeight = FontWeight.SemiBold,
            color = AutamedicaTokens.Colors.TextMuted,
        )
        Text(
            text = value,
            style = AutamedicaTokens.Typography.Caption,
            fontFamily = if (monospace) FontFamily.Monospace else FontFamily.Default,
            fontWeight = FontWeight.Medium,
            color = AutamedicaTokens.Colors.TextPrimary,
        )
        HorizontalDivider(
            thickness = AutamedicaTokens.Sizing.BorderHairline,
            color = AutamedicaTokens.Colors.Border,
        )
    }
}
