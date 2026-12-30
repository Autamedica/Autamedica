package com.autamedica.android.domain.model

import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Authoritative ledger movement returned by `GET /api/patients/wallet`
 * (`public.patient_wallet_ledger`).
 */
data class WalletMovement(
    val id: String,
    val kind: String,
    val amountCents: Long,
    val balanceAfterCents: Long? = null,
    val currency: String,
    val appointmentId: String? = null,
    val reason: String? = null,
    val expiresAt: String? = null,
    val createdAt: String,
) {
    val category: WalletMovementCategory
        get() = WalletMovementCategory.fromKind(kind)

    /**
     * Matches web `AppointmentsPage.tsx` sign semantics plus DB ledger kinds.
     */
    val isDebit: Boolean
        get() = when {
            amountCents < 0L -> true
            category == WalletMovementCategory.PAYMENT -> true
            category == WalletMovementCategory.RESERVATION -> true
            category == WalletMovementCategory.REVERSAL -> true
            else -> false
        }

    fun formattedSignedAmount(): String {
        val absolute = ExplicitCurrency.formatMinor(kotlin.math.abs(amountCents), currency)
            ?: return "—"
        return when {
            amountCents == 0L -> absolute
            isDebit -> "− $absolute"
            else -> "+ $absolute"
        }
    }

    fun formattedResultingBalance(): String? =
        balanceAfterCents?.let { ExplicitCurrency.formatMinor(it, currency) }

    fun shortReference(): String {
        val trimmed = id.trim()
        return if (trimmed.length <= 12) {
            trimmed.uppercase(Locale.ROOT)
        } else {
            trimmed.take(8).uppercase(Locale.ROOT)
        }
    }

    fun formatReceiptDate(
        locale: Locale = Locale("es", "AR"),
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): String = formatWalletIsoTimestamp(createdAt, locale, zoneId, includeTime = true)

    fun formatShortDate(
        locale: Locale = Locale("es", "AR"),
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): String = formatWalletIsoTimestamp(createdAt, locale, zoneId, includeTime = false)

    fun formatExpiryDate(
        locale: Locale = Locale("es", "AR"),
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): String? = expiresAt
        ?.takeIf { it.isNotBlank() }
        ?.let { formatWalletIsoTimestamp(it, locale, zoneId, includeTime = false) }
}

enum class WalletMovementCategory {
    CREDIT,
    REFUND,
    PAYMENT,
    RESERVATION,
    REVERSAL,
    ADJUSTMENT,
    OTHER,
    ;

    companion object {
        fun fromKind(rawKind: String): WalletMovementCategory =
            when (rawKind.trim().lowercase(Locale.ROOT)) {
                "credit_grant", "topup", "credit" -> CREDIT
                "refund_credit", "refund", "release" -> REFUND
                "appointment_payment", "dispatch_payment", "debit" -> PAYMENT
                "lock" -> RESERVATION
                "credit_reversal" -> REVERSAL
                "manual_adjustment" -> ADJUSTMENT
                else -> OTHER
            }
    }
}

/**
 * Webhook-aware top-up status shown in Android wallet surfaces.
 * Never promises accreditation before server reconciliation confirms it.
 */
enum class WalletTopupStatus {
    PENDING_WEBHOOK,
    CONFIRMED_CREDITED,
    FAILED,
}

object WalletReceiptFormatter {
    fun resolveTopupWebhookStatus(submission: BricksSubmissionResult): WalletTopupStatus {
        val normalized = submission.status.trim().lowercase(Locale.ROOT)
        return when {
            normalized == "approved" && submission.reconciled && submission.credited != false ->
                WalletTopupStatus.CONFIRMED_CREDITED
            normalized in setOf("pending", "in_process", "authorized", "approved") ->
                WalletTopupStatus.PENDING_WEBHOOK
            else -> WalletTopupStatus.FAILED
        }
    }

    /**
     * Pure administrative receipt text for native Android share (`ACTION_SEND`).
     * Contains zero clinical notes or sensitive identity documents.
     */
    fun buildShareableReceiptText(
        title: String,
        movement: WalletMovement,
        kindLabel: String,
        reasonText: String,
        dateText: String,
        resultingBalanceFallback: String,
        labels: WalletReceiptTextLabels,
        expiryText: String? = null,
    ): String = buildString {
        appendLine(title)
        appendLine("────────────────────────")
        appendLine("${labels.typeLabel}: $kindLabel")
        appendLine("${labels.amountLabel}: ${movement.formattedSignedAmount()}")
        appendLine(
            "${labels.resultingBalanceLabel}: ${movement.formattedResultingBalance() ?: resultingBalanceFallback}",
        )
        appendLine("${labels.reasonLabel}: $reasonText")
        appendLine("${labels.dateLabel}: $dateText")
        appendLine("${labels.currencyLabel}: ${movement.currency}")
        appendLine("${labels.referenceLabel}: ${movement.id}")
        if (!expiryText.isNullOrBlank()) {
            appendLine("${labels.expiryLabel}: $expiryText")
        }
        appendLine("────────────────────────")
        append(labels.footerNote)
    }
}

data class WalletReceiptTextLabels(
    val typeLabel: String,
    val amountLabel: String,
    val resultingBalanceLabel: String,
    val reasonLabel: String,
    val dateLabel: String,
    val currencyLabel: String,
    val referenceLabel: String,
    val expiryLabel: String,
    val footerNote: String,
)

internal fun formatWalletIsoTimestamp(
    rawIso: String,
    locale: Locale,
    zoneId: ZoneId = ZoneId.systemDefault(),
    includeTime: Boolean,
): String {
    val trimmed = rawIso.trim()
    if (trimmed.isEmpty()) return "—"
    val instant = runCatching { Instant.parse(trimmed) }.getOrNull()
        ?: runCatching { OffsetDateTime.parse(trimmed).toInstant() }.getOrNull()
        ?: return trimmed
    val pattern = if (includeTime) "dd/MM/yyyy HH:mm" else "dd/MM/yyyy"
    return DateTimeFormatter.ofPattern(pattern, locale)
        .withZone(zoneId)
        .format(instant)
}
