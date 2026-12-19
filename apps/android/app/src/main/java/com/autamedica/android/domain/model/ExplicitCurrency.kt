package com.autamedica.android.domain.model

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale

/**
 * Prices always carry an unambiguous currency (#1117): Argentine pesos are shown as
 * "ARS 38.000" (never a bare "$", which Brazilian and Argentine users read differently)
 * and Brazilian reais as "BRL 38,00". The grouping follows the currency's own market,
 * not the device locale.
 */
object ExplicitCurrency {
    const val ARS = "ARS"
    const val BRL = "BRL"

    fun isSupported(currencyCode: String?): Boolean = currencyCode == ARS || currencyCode == BRL

    fun label(currencyCode: String?): String? = when (currencyCode) {
        ARS -> "ARS"
        BRL -> "BRL"
        else -> null
    }

    /** Formats a major-unit amount, or null when the currency is unknown (never guess one). */
    fun formatMajor(amount: Double, currencyCode: String?, fractionDigits: Int = 2): String? {
        val label = label(currencyCode) ?: return null
        val locale = if (currencyCode == BRL) Locale.forLanguageTag("pt-BR") else Locale.forLanguageTag("es-AR")
        val pattern = if (fractionDigits > 0) "#,##0." + "0".repeat(fractionDigits) else "#,##0"
        return "$label ${DecimalFormat(pattern, DecimalFormatSymbols(locale)).format(amount)}"
    }

    fun formatMinor(amountMinor: Long, currencyCode: String?, fractionDigits: Int = 2): String? =
        formatMajor(amountMinor / 100.0, currencyCode, fractionDigits)
}
