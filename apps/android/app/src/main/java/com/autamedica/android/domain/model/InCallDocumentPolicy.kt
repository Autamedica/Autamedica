package com.autamedica.android.domain.model

import java.time.LocalDate

/**
 * Clinical document safeguards shared by Android video calls and repositories.
 * A country must be grounded in the doctor's actual professional license.
 * An internal reference or QR is never proof of a certified signature.
 */
object InCallDocumentPolicy {
    fun doctorCountry(
        licenseType: String?,
        careCountry: String?,
        ufBrazil: String?,
    ): String? {
        val license = when (licenseType?.trim()?.uppercase()) {
            "CRM" -> "BR"
            "MN", "MP" -> "AR"
            else -> return null
        }
        val configured = careCountry?.trim()?.uppercase()?.takeIf { it.isNotEmpty() }
        if (configured != null && configured !in setOf("AR", "BR")) return null
        if (configured != null && configured != license) return null
        if (license == "BR" && ufBrazil.isNullOrBlank()) return null
        return license
    }

    /**
     * Inclusive last day of rest persisted in `medical_certificates.end_date`.
     * Example: start 2026-12-24 + 5 days -> rests 24..28 -> end_date = 2026-12-28.
     */
    fun inclusiveEndDate(startDate: LocalDate, daysOfRest: Int): LocalDate? {
        require(daysOfRest in 0..365) { "invalid_days_of_rest" }
        return if (daysOfRest == 0) null else startDate.plusDays(daysOfRest.toLong() - 1)
    }

    /**
     * Expected return-to-work/school date ("Reintegro previsto") displayed to the doctor.
     * Always coherent with [inclusiveEndDate]: startDate + daysOfRest = inclusiveEndDate + 1 day.
     * Example: start 2026-12-24 + 5 days -> returnDate = 2026-12-29.
     */
    fun returnDate(startDate: LocalDate, daysOfRest: Int): LocalDate? {
        require(daysOfRest in 0..365) { "invalid_days_of_rest" }
        return if (daysOfRest == 0) null else startDate.plusDays(daysOfRest.toLong())
    }

    /** Country isolation is not optional when issuing a clinical document. */
    fun requireMatchingPatientCountry(patientCountry: String?, doctorCountry: String) {
        require(patientCountry == doctorCountry) {
            if (doctorCountry.equals("BR", ignoreCase = true)) {
                "O país clínico do paciente não está verificado ou não coincide com o do médico"
            } else {
                "El país clínico del paciente no está verificado o no coincide con el médico"
            }
        }
    }

    /** In-call documents require the linked patient's persisted care country to match the doctor's license. */
    fun countriesMatchForDocumentIssuance(doctorCountry: String?, patientCareCountry: String?): Boolean =
        doctorCountry in setOf("AR", "BR") && doctorCountry == patientCareCountry

    /**
     * Resolves the authoritative patient care country for an active call:
     * prefers the persisted `patients.care_country` and falls back to the
     * server-verified `pharmacy_dispatch_requests.care_country` for guest/on-demand calls.
     */
    fun resolveInCallPatientCountry(
        patientCareCountry: String?,
        dispatchCareCountry: String?,
    ): String? {
        val persistedPatientCountry = patientCareCountry?.trim()?.uppercase()?.takeIf { it in setOf("AR", "BR") }
        if (persistedPatientCountry != null) return persistedPatientCountry
        return dispatchCareCountry?.trim()?.uppercase()?.takeIf { it in setOf("AR", "BR") }
    }

    /** Recognizes Cloudflare/pharmacy dispatch room prefixes (`cf-room*`, `room_pharm_*`, `room_pharmacy*`). */
    fun isPharmacyDispatchRoom(roomId: String?): Boolean {
        val clean = roomId?.trim().orEmpty()
        return clean.startsWith("cf-room") || clean.startsWith("room_pharm")
    }

    /** A non-resolved patient or country must not silently become Argentina. */
    fun requireCountry(country: String?): String {
        require(country == "AR" || country == "BR") { "País y matrícula médica no verificados" }
        return country
    }

    /** The generic native issuer is Argentina-only; Brazilian prescriptions use the official Memed flow. */
    fun canUseNativePrescriptionIssuer(country: String): Boolean = country == "AR"
}
