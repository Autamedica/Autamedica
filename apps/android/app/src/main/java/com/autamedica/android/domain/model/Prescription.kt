package com.autamedica.android.domain.model

import androidx.annotation.StringRes
import java.time.LocalDate
import java.time.ZoneId

private val DAY_COUNT = Regex("""([0-9]{1,4})(?:\s*d[ií]as?)?""", RegexOption.IGNORE_CASE)

/** Clinical prescription record: status and an access URL do not prove signature or homologation. */
data class Prescription(
    val id: String,
    val status: String,
    val cuir: String?,
    val signedPdfUrl: String?,
    val qrCodeContent: String?,
    val medicationName: String,
    val dosage: String,
    val frequency: String,
    val instructions: String,
    val doctorName: String?,
    val doctorLicense: String?,
    val createdAt: String,
    val countryCode: String?,
    val duration: String = "",
    val diagnosis: String? = null,
    val notes: String? = null,
    val prescribedDate: String? = null,
    val patientName: String? = null,
    val patientDni: String? = null,
    val items: List<PrescriptionItem> = emptyList(),
    val providerId: String? = null,
    val accessCode: String? = null,
    val validUntil: String? = null,
    val vendorName: String? = null,
    val signatureMethod: String? = null,
    val farmalinkDispatchStatus: String? = null,
    val farmalinkDispatchNote: String? = null,
) {
    /**
     * Determines whether this prescription is currently active and valid.
     */
    // Treatment duration is not a legal dispensing deadline. Prefer explicit
    // provider validity and otherwise stop listing a completed course as active.
    val expiryDate: LocalDate?
        get() = validUntil?.let { runCatching { LocalDate.parse(it.take(10)) }.getOrNull() }

    val treatmentEnd: LocalDate?
        get() {
            val courses = items.map { it.duration }.ifEmpty { listOf(duration) }
            val days = courses.map { course ->
                DAY_COUNT.matchEntire(course.trim())?.groupValues?.get(1)?.toLongOrNull()
                    ?.takeIf { it > 0 } ?: return null
            }.maxOrNull() ?: return null
            return runCatching {
                LocalDate.parse((prescribedDate ?: createdAt).take(10)).plusDays(days - 1)
            }.getOrNull()
        }

    private val today: LocalDate
        get() = LocalDate.now(ZoneId.of(if (countryCode == "BR") "America/Sao_Paulo" else "America/Argentina/Buenos_Aires"))

    val displayStatus: String
        get() = when {
            isExpired -> "expired"
            isCompleted -> "completed"
            else -> status
        }

    val isActive: Boolean
        get() = !isExpired && displayStatus != "completed" && !signedPdfUrl.isNullOrBlank() && (
            status.equals("activa", ignoreCase = true) ||
            status.equals("active", ignoreCase = true) ||
            status.equals("sent", ignoreCase = true) ||
            status.equals("signed", ignoreCase = true) ||
            status.equals("firmada", ignoreCase = true) ||
            status.equals("verified_at_provider", ignoreCase = true)
        )

    /**
     * Determines whether this prescription was already dispensed by a pharmacy.
     */
    val isDispensed: Boolean
        get() = status.equals("dispensed", ignoreCase = true) ||
                status.equals("dispensada", ignoreCase = true) ||
                status.equals("dispensed_total", ignoreCase = true) ||
                status.equals("dispensed_partial", ignoreCase = true)

    /**
     * Determines whether this prescription was completed.
     */
    val isCompleted: Boolean
        get() = (!isDispensed && !isCancelled && status != "draft" && expiryDate == null &&
                treatmentEnd?.isBefore(today) == true) ||
                status.equals("completed", ignoreCase = true) ||
                status.equals("completada", ignoreCase = true)

    /**
     * Determines whether this prescription is cancelled.
     */
    val isCancelled: Boolean
        get() = status.equals("cancelled", ignoreCase = true) ||
                status.equals("cancelada", ignoreCase = true)

    /**
     * Determines whether this prescription is expired.
     */
    val isExpired: Boolean
        get() = status.equals("expired", ignoreCase = true) ||
                status.equals("vencida", ignoreCase = true) ||
                (!isCancelled && !isDispensed && expiryDate?.isBefore(today) == true)

    /**
     * Effective QR content for pharmacy scanning (falls back to verification URL if cuir is present).
     */
    val effectiveQrContent: String
        get() = if (isExpired || status.equals("draft", ignoreCase = true)) "" else (
            qrCodeContent?.takeIf { it.isNotBlank() }
                ?: cuir?.let { "https://autamedica.com/verify/$it" }
                ?: ""
        )

    /**
     * Resolved list of items, falling back to primary medication if items list is empty.
     */
    val displayItems: List<PrescriptionItem>
        get() = if (items.isNotEmpty()) items else listOf(
            PrescriptionItem(
                medicationName = medicationName,
                dosage = dosage,
                frequency = frequency,
                duration = duration,
                instructions = instructions,
            )
        )
}

/**
 * Individual medication item in a digital prescription.
 */
data class PrescriptionItem(
    val medicationName: String,
    val genericName: String = "",
    val dosage: String,
    val frequency: String,
    val duration: String,
    val instructions: String = "",
    val vademecumDrugId: String? = null,
    val quantity: Int = 1,
    val commercialName: String? = null,
    val presentation: String? = null,
    val laboratory: String? = null,
    val farmalinkCodProducto: String? = null,
    val catalogCountry: String? = null,
    val catalogItemId: String? = null,
    val catalogVersion: String? = null,
)

/**
 * Real Argentine presentation returned by `GET /api/doctors/prescriptions/ar-presentations`
 * (backed by private server-only `public.farmalink_ar_presentations`).
 *
 * `pvpReferenceArs` is populated ONLY when the endpoint explicitly exposes a positive numeric
 * reference price; Android never invents or estimates prices locally.
 */
data class ArPresentationOption(
    val codProducto: String,
    val principioActivo: String,
    val marca: String? = null,
    val presentacion: String,
    val laboratorio: String? = null,
    val catalogVersion: String,
    val pvpReferenceArs: Double? = null,
    val pvpUpdatedAt: String? = null,
) {
    val catalogItemId: String
        get() = "farmalink:$codProducto"

    /** Primary card title: commercial brand when present, otherwise active ingredient. */
    val displayTitle: String
        get() = marca?.trim()?.takeIf { it.isNotEmpty() } ?: principioActivo.trim()

    /** True when the commercial brand adds information beyond the active ingredient. */
    val hasDistinctBrand: Boolean
        get() = !marca.isNullOrBlank() &&
            !marca.trim().equals(principioActivo.trim(), ignoreCase = true)
}

/**
 * Request payload for doctors issuing a new digital prescription.
 */
data class CreatePrescriptionRequest(
    val patientId: String,
    val items: List<PrescriptionItem>,
    val diagnosis: String,
    val notes: String? = null,
    val countryCode: String = "AR",
)

/**
 * Doctor qualification and regulatory status in the licensing jurisdiction (SISA/REFEPS for AR, CFM/CRM for BR).
 */
data class DoctorEligibility(
    val isEligible: Boolean,
    val doctorLicense: String?,
    val validationStatus: String?,
    val reason: String? = null,
    val countryCode: String? = null,
    @StringRes val reasonResId: Int? = null,
    val access: DoctorAccess? = null,
)

/**
 * Selectable patient for prescription issuance.
 */
data class PrescriptionPatientItem(
    val patientId: String,
    val fullName: String,
    val dni: String? = null,
    val birthDate: String? = null,
    val avatarUrl: String? = null,
    val contact: String? = null,
    val coverageName: String? = null,
    val identityStatus: String? = null,
    val maskedAddress: String? = null,
)

/** Verified local copy of a prescription PDF downloaded through the authenticated API. */
data class DownloadedPrescriptionPdf(
    val localPath: String,
    val sha256: String,
)
