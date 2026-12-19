package com.autamedica.android.util

import android.content.Context
import android.content.res.Configuration
import android.view.ContextThemeWrapper
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import com.autamedica.android.domain.model.CareMarket
import java.util.Locale

object CareCountryLocale {
    fun languageTagForCountry(country: String): String = requireNotNull(CareMarket.from(country)).languageTag

    fun wrap(base: Context, country: String?, config: Configuration = base.resources.configuration): Context {
        val market = CareMarket.from(country) ?: return base
        return ContextThemeWrapper(base, 0).apply {
            applyOverrideConfiguration(Configuration(config).apply {
                setLocale(Locale.forLanguageTag(market.languageTag))
            })
        }
    }

    @Composable
    fun Provide(country: String?, content: @Composable () -> Unit) {
        val base = LocalContext.current
        val config = LocalConfiguration.current
        val localized = remember(base, country, config) { wrap(base, country, config) }
        CompositionLocalProvider(
            LocalContext provides localized,
            LocalConfiguration provides localized.resources.configuration,
            content = content,
        )
    }
}
