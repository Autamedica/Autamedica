package com.autamedica.android.presentation.doctors.prescriptions

import androidx.annotation.StringRes
import com.autamedica.android.R

internal enum class DoseForm(@StringRes val placeholder: Int, pattern: String) {
    TABLET(R.string.rx_dose_tablets, "comp|comps|comprimidos?|tabletas?"),
    CAPSULE(R.string.rx_dose_capsules, "cap|caps|capsulas?"),
    DROPS(R.string.rx_dose_drops, "gotas?|gtas?|gts|colirio|oft|oftalmic[ao]s?|otic[ao]s?"),
    ORAL_LIQUID(R.string.rx_dose_liquid, """jar|jarabe|xarope|(?:susp(?:ension)?|sol(?:ucion)?)\.?\s*oral"""),
    TOPICAL(R.string.rx_dose_topical, "cr|crema|creme|pomada|unguento|gel"),
    INHALER(R.string.rx_dose_inhaled, "inh|inhalador|inhalatorio|inhalacion|aerosol|inalador"),
    INJECTION(R.string.rx_dose_injected, "iny|inyectable|inyeccion|inj|injetavel"),
    UNKNOWN(R.string.doctor_create_rx_dosage_placeholder, ""),
    ;

    val marker = Regex("""\b(?:$pattern)\b""")
}

private val packSize = Regex("""\bx\s*\d+(?:[.,]\d+)?(?:\s*(?:ml|g|dosis))?$""")

// Only ignore a trailing pack size. A change in strength, route or formulation requires review.
internal fun dosePresentationKey(presentation: String?): String =
    normalizeDrugSearchText(presentation.orEmpty()).replace(packSize, "").trim().trimEnd('.')

internal fun doseForm(presentation: String?): DoseForm {
    val text = dosePresentationKey(presentation)
    return DoseForm.entries.singleOrNull { it != DoseForm.UNKNOWN && it.marker.containsMatchIn(text) }
        ?: DoseForm.UNKNOWN
}

private enum class Route(pattern: String) {
    ORAL("vo|oral|orales"),
    EYE("oft|oftalmic[ao]s?|ocular|colirio|ojos?"),
    EAR("otic[ao]s?|oidos?"),
    NASAL("nasal|intranasal"),
    SKIN("topic[ao]|cutane[ao]"),
    INHALED("inh|inhalatoria|inhalatorio|inhalacion|inalatoria"),
    IV("iv|ev|intravenosa|endovenosa"),
    IM("im|intramuscular"),
    SC("sc|subcutanea"),
    OTHER("vaginal|sublingual|sl|bucal|rectal|transdermic[ao]|intratecal"),
    ;

    val marker = Regex("""\b(?:$pattern)\b""")
}

private const val NUMBER = """\d+(?:[.,]\d+)?"""
private const val STRENGTH_UNITS = "mg|mcg|µg|ug|g|ui|meq"
private const val STRENGTH = """$NUMBER\s*(?:%|(?:$STRENGTH_UNITS)\b(?:\s*/\s*(?:$NUMBER\s*)?(?:ml|g|dosis)\b)?)"""
private val strength = Regex("""(?<![\d.,])$STRENGTH""")
private val strengthUnit = Regex(STRENGTH_UNITS)

// Accept one explicit regimen only. Never pair the dose of one route with another's schedule,
// select an endpoint of a range, or use a concentration/pack volume as the administered amount.
private val singleRegimen = Regex(
    """(($NUMBER)\s*(\p{L}+))""" +
        """(?:\s+(?:de\s+|\()($STRENGTH)\)?)?""" +
        """(?:\s+(?:v[ií]a\s+|en cada |en el )?(\p{L}+))?""" +
        """(?:\s+(?:cada|c/|a cada)\s*[1-9]\d?\s*(?:hs?|horas?))?""" +
        """(?:\s+(?:por|durante) [1-9]\d* d[ií]as?)?\.?""",
    RegexOption.IGNORE_CASE,
)

private fun String.normalizedStrength() = lowercase().replace(" ", "").replace(',', '.')

internal fun VademecumDosingPrefill.forPresentation(presentation: String?): VademecumDosingPrefill {
    val empty = VademecumDosingPrefill()
    val source = referenceText ?: return empty
    val product = dosePresentationKey(presentation)
    val form = doseForm(presentation)
    if (form == DoseForm.UNKNOWN) return empty
    val regimen = singleRegimen.matchEntire(source) ?: return empty
    val (rawDose, amount, rawUnit, concentration, via) = regimen.destructured
    val unit = normalizeDrugSearchText(rawUnit)
    val normalizedVia = normalizeDrugSearchText(via)
    val route = Route.entries.singleOrNull { it.marker.matches(normalizedVia) }
    if (via.isNotEmpty() && route == null) return empty
    val routes = Route.entries.filter { it.marker.containsMatchIn(product) }
    if (routes.size > 1 || (route != null && routes.isNotEmpty() && route !in routes)) return empty
    val effectiveRoute = route ?: routes.singleOrNull()

    // An unmatched number or separator can be a second strength or an incomplete ratio.
    val productStrength = strength.find(product)
    val remainder = productStrength?.let { product.removeRange(it.range) } ?: product
    if (remainder.any { it.isDigit() || it in "+/%" }) return empty
    val byStrength = strengthUnit.matches(unit)
    if (byStrength && concentration.isNotEmpty()) return empty
    val expected = if (byStrength) "$amount$unit" else concentration
    if (productStrength?.value.orEmpty().normalizedStrength() != expected.normalizedStrength()) return empty

    val compatible = when (form) {
        DoseForm.TABLET -> (effectiveRoute == null || effectiveRoute == Route.ORAL) &&
            (byStrength || unit in setOf("comprimido", "comprimidos", "tableta", "tabletas"))
        DoseForm.CAPSULE -> (effectiveRoute == null || effectiveRoute == Route.ORAL) &&
            (byStrength || unit in setOf("capsula", "capsulas"))
        DoseForm.DROPS -> unit in setOf("gota", "gotas") && route != null && route in routes &&
            route in setOf(Route.EYE, Route.EAR, Route.NASAL, Route.ORAL)
        DoseForm.ORAL_LIQUID -> unit == "ml" && effectiveRoute == Route.ORAL
        DoseForm.TOPICAL -> unit in setOf("aplicacion", "aplicaciones") &&
            (effectiveRoute == null || effectiveRoute == Route.SKIN)
        DoseForm.INHALER -> unit in setOf("disparo", "disparos", "inhalacion", "inhalaciones", "puff", "puffs") &&
            (effectiveRoute == null || effectiveRoute == Route.INHALED)
        DoseForm.INJECTION -> (byStrength || unit == "ml") && route != null && route in setOf(Route.IV, Route.IM, Route.SC)
        DoseForm.UNKNOWN -> false
    }
    if (!compatible) return empty
    return copy(dosage = if (byStrength || unit == "ml") dosage else rawDose)
}

internal fun PrescriptionItemFormState.withSuggestedPosology(): PrescriptionItemFormState {
    val suggestions = posologySuggestions
    return copy(
        dosage = suggestions.dosage,
        frequency = suggestions.frequency,
        duration = suggestions.duration,
    )
}
