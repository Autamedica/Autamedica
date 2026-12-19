package com.autamedica.android.domain.model

enum class CareMarket(val languageTag: String, val currency: String) {
    AR("es-AR", "ARS"),
    BR("pt-BR", "BRL");

    companion object {
        fun from(country: String?) = entries.firstOrNull { it.name == country }
    }
}
