package com.autamedica.android.presentation.doctors.common

import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.PrescriptionItem
import com.autamedica.android.presentation.common.maskPatientDocument
import java.time.LocalDate
import java.time.format.DateTimeFormatter

private val CLINICAL_SHORT_DATE_FORMATTER: DateTimeFormatter = DateTimeFormatter.ofPattern("dd/MM/yyyy")

private val GENERIC_PATIENT_PLACEHOLDER_REGEX = Regex(
    """^paciente(?:\s+(?:asignado|atribu[ií]do|atendido|en\s+consulta))?$""",
    RegexOption.IGNORE_CASE,
)

/**
 * Formats an ISO-8601 date or timestamp (`2026-12-19` / `2026-12-19T14:00:00Z`) into a
 * concise clinical date (`19/12/2026`) for compact document cards.
 */
fun formatDocumentShortDate(rawDate: String?): String? {
    val clean = rawDate?.trim().orEmpty()
    if (clean.isEmpty()) return null
    val datePrefix = clean.take(10)
    return runCatching {
        LocalDate.parse(datePrefix, DateTimeFormatter.ISO_LOCAL_DATE)
            .format(CLINICAL_SHORT_DATE_FORMATTER)
    }.getOrElse { datePrefix }
}

/**
 * Builds the compact medication summary line for a prescription card:
 * primary medication + dosage (without duplicating dosage if already in the name)
 * plus a localized `+N medicamentos` counter when multiple items are prescribed.
 */
fun formatPrimaryMedicationSummary(
    items: List<PrescriptionItem>,
    extraOneLabel: String,
    extraManyLabel: (Int) -> String,
): String? {
    val validItems = items.filter { it.medicationName.isNotBlank() }
    val first = validItems.firstOrNull() ?: return null
    val name = first.medicationName.trim()
    val dosage = first.dosage.trim()
    val primary = if (dosage.isNotEmpty() && !name.contains(dosage, ignoreCase = true)) {
        "$name $dosage"
    } else {
        name
    }
    val extraCount = validItems.size - 1
    return when {
        extraCount <= 0 -> primary
        extraCount == 1 -> "$primary · $extraOneLabel"
        else -> "$primary · ${extraManyLabel(extraCount)}"
    }
}

/**
 * Builds the compact study/practice summary line for a medical order card:
 * primary requested practice plus `+N` counter when multiple practices exist,
 * falling back to the localized study category when the practice list is empty.
 */
fun formatPrimaryOrderPracticeSummary(
    practices: List<PracticeItem>,
    fallbackStudyLabel: String,
    extraOneLabel: String,
    extraManyLabel: (Int) -> String,
): String {
    val validPractices = practices.mapNotNull { it.name.trim().takeIf(String::isNotEmpty) }
    val first = validPractices.firstOrNull() ?: return fallbackStudyLabel
    val extraCount = validPractices.size - 1
    return when {
        extraCount <= 0 -> first
        extraCount == 1 -> "$first · $extraOneLabel"
        else -> "$first · ${extraManyLabel(extraCount)}"
    }
}

/**
 * Resolves the primary patient heading for compact doctor document cards.
 * Never lets a generic `"Paciente"` placeholder hide a masked document identifier when available.
 */
fun resolveVisiblePatientTitle(
    patientName: String?,
    patientDni: String?,
    fallbackLabel: String,
): String {
    val cleanName = patientName?.trim().orEmpty()
    if (cleanName.isNotEmpty() && !GENERIC_PATIENT_PLACEHOLDER_REGEX.matches(cleanName)) {
        return cleanName
    }
    val maskedDoc = patientDni?.trim()?.takeIf { it.isNotEmpty() }?.let(::maskPatientDocument)
    return if (!maskedDoc.isNullOrBlank()) {
        "$fallbackLabel · $maskedDoc"
    } else {
        fallbackLabel
    }
}
