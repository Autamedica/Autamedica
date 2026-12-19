package com.autamedica.android.domain.model

object DoctorFeeFormatter {
    fun format(fee: Double, careCountry: String?): String =
        ExplicitCurrency.formatMajor(
            amount = fee,
            currencyCode = CareMarket.from(careCountry)?.currency,
            fractionDigits = if (fee % 1.0 == 0.0) 0 else 2,
        ) ?: "—"
}
