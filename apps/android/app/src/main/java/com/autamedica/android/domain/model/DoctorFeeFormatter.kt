package com.autamedica.android.domain.model

import kotlin.math.roundToLong

object DoctorFeeFormatter {

    fun resolveCurrencyCode(licenseNumber: String?): String =
        if (!licenseNumber.isNullOrBlank() && licenseNumber.contains("CRM", ignoreCase = true)) {
            "BRL"
        } else {
            "ARS"
        }

    fun format(fee: Double, licenseNumber: String?): String {
        // Always an explicit currency: "ARS 15.000" or "R$ 150", never a bare "$".
        return ExplicitCurrency.formatMajor(
            amount = fee.roundToLong().toDouble(),
            currencyCode = resolveCurrencyCode(licenseNumber),
            fractionDigits = 0,
        ).orEmpty()
    }
}
