package com.autamedica.android.presentation.prescriptions

import com.autamedica.android.domain.model.ClinicalDocument
import com.autamedica.android.domain.model.MedicalCertificate
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.Prescription
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset

enum class PrescriptionMomentKind(val sortRank: Int, val isUsable: Boolean) {
    ACTIVE(sortRank = 0, isUsable = true),
    PARTIAL_DISPENSED(sortRank = 1, isUsable = true),
    PENDING(sortRank = 2, isUsable = false),
    PAUSED(sortRank = 3, isUsable = false),
    DISPENSED(sortRank = 4, isUsable = false),
    COMPLETED(sortRank = 5, isUsable = false),
    EXPIRED(sortRank = 6, isUsable = false),
    CANCELLED(sortRank = 7, isUsable = false),
}

data class PrescriptionMoment(
    val kind: PrescriptionMomentKind,
    val isUsable: Boolean,
    val canPresentQr: Boolean,
    val canDownloadPdf: Boolean,
    val canCopyCode: Boolean,
    val canRequestNewConsultation: Boolean,
    val issuedDateIso: String?,
    val validityDate: LocalDate?,
    val validityIsExpiry: Boolean,
)

enum class CertificateMomentKind(val sortRank: Int, val isUsable: Boolean) {
    VALID_ACTIVE(sortRank = 0, isUsable = true),
    PROVIDER_REPORTED_ACTIVE(sortRank = 1, isUsable = true),
    PERIOD_ENDED(sortRank = 2, isUsable = false),
    UNVERIFIED(sortRank = 3, isUsable = false),
    EXPIRED(sortRank = 4, isUsable = false),
    CANCELLED(sortRank = 5, isUsable = false),
}

data class CertificateMoment(
    val kind: CertificateMomentKind,
    val isUsable: Boolean,
    val canPresentQr: Boolean,
    val canDownloadPdf: Boolean,
    val canCopyCode: Boolean,
    val canRequestNewConsultation: Boolean,
    val startDate: LocalDate?,
    val endDate: LocalDate?,
)

enum class MedicalOrderMomentKind(val sortRank: Int, val isUsable: Boolean) {
    ISSUED_ACTIVE(sortRank = 0, isUsable = true),
    PENDING(sortRank = 1, isUsable = false),
    EXPIRED(sortRank = 2, isUsable = false),
    CANCELLED(sortRank = 3, isUsable = false),
}

data class MedicalOrderMoment(
    val kind: MedicalOrderMomentKind,
    val isUsable: Boolean,
    val canPresentQr: Boolean,
    val canDownloadPdf: Boolean,
    val canCopyCode: Boolean,
    val canRequestNewConsultation: Boolean,
)

enum class ClinicalDocumentMomentKind(val sortRank: Int, val isUsable: Boolean) {
    READY(sortRank = 0, isUsable = true),
    PROCESSING(sortRank = 1, isUsable = false),
}

data class ClinicalDocumentMoment(
    val kind: ClinicalDocumentMomentKind,
    val isUsable: Boolean,
    val canOpen: Boolean,
)

/**
 * Pure presentation-layer moment and ordering policy for patient documents.
 * Uses only existing domain fields without modifying clinical/issuance logic.
 */
object PatientDocumentMomentPolicy {

    private val ACTIVE_RX_STATUSES = setOf(
        "activa",
        "active",
        "sent",
        "signed",
        "firmada",
        "verified_at_provider",
    )

    private val CANCELLED_STATUSES = setOf(
        "cancelled",
        "canceled",
        "cancelada",
        "cancelado",
        "anulada",
        "anulado",
        "revoked",
        "rejected",
        "rechazada",
        "rechazado",
    )

    private val EXPIRED_STATUSES = setOf(
        "expired",
        "vencida",
        "vencido",
    )

    private val COMPLETED_STATUSES = setOf(
        "completed",
        "completada",
        "completado",
    )

    private val PAUSED_STATUSES = setOf(
        "pausada",
        "paused",
    )

    fun toggleExpandedId(currentId: String?, tappedId: String): String? =
        if (currentId == tappedId) null else tappedId

    fun resolvePrescription(
        prescription: Prescription,
        referenceDate: LocalDate? = null,
    ): PrescriptionMoment {
        val today = referenceDate ?: todayForCountry(prescription.countryCode)
        val normalized = prescription.status.trim().lowercase()
        val isCancelled = prescription.isCancelled || normalized in CANCELLED_STATUSES
        val isPartialDispensed = normalized == "dispensed_partial"
        val isFullDispensed = prescription.isDispensed && !isPartialDispensed
        val isExpiredByDate = !isCancelled && !prescription.isDispensed &&
            prescription.expiryDate?.isBefore(today) == true
        val isExpired = normalized in EXPIRED_STATUSES || isExpiredByDate
        val isCompletedByDate = !prescription.isDispensed && !isCancelled &&
            normalized != "draft" && prescription.expiryDate == null &&
            prescription.treatmentEnd?.isBefore(today) == true
        val isCompleted = normalized in COMPLETED_STATUSES || isCompletedByDate
        val isPaused = normalized in PAUSED_STATUSES
        val isDraft = normalized == "draft"
        val isActiveAndSigned = !isCancelled && !isExpired && !isCompleted &&
            !isFullDispensed && !isDraft && !isPaused &&
            !prescription.signedPdfUrl.isNullOrBlank() && normalized in ACTIVE_RX_STATUSES

        val kind = when {
            isCancelled -> PrescriptionMomentKind.CANCELLED
            isExpired -> PrescriptionMomentKind.EXPIRED
            isFullDispensed -> PrescriptionMomentKind.DISPENSED
            isPartialDispensed -> PrescriptionMomentKind.PARTIAL_DISPENSED
            isCompleted -> PrescriptionMomentKind.COMPLETED
            isPaused -> PrescriptionMomentKind.PAUSED
            isActiveAndSigned -> PrescriptionMomentKind.ACTIVE
            else -> PrescriptionMomentKind.PENDING
        }

        val isUsable = kind.isUsable
        val hasQrContent = !prescription.qrCodeContent.isNullOrBlank() || !prescription.cuir.isNullOrBlank()
        return PrescriptionMoment(
            kind = kind,
            isUsable = isUsable,
            canPresentQr = isUsable && hasQrContent,
            canDownloadPdf = isUsable && (!prescription.signedPdfUrl.isNullOrBlank() || !prescription.cuir.isNullOrBlank()),
            canCopyCode = isUsable && !prescription.cuir.isNullOrBlank(),
            canRequestNewConsultation = kind in setOf(
                PrescriptionMomentKind.EXPIRED,
                PrescriptionMomentKind.CANCELLED,
                PrescriptionMomentKind.COMPLETED,
                PrescriptionMomentKind.DISPENSED,
                PrescriptionMomentKind.PAUSED,
            ),
            issuedDateIso = (prescription.prescribedDate ?: prescription.createdAt).takeIf { it.isNotBlank() },
            validityDate = prescription.expiryDate ?: prescription.treatmentEnd,
            validityIsExpiry = prescription.expiryDate != null,
        )
    }

    fun sortPrescriptions(
        prescriptions: List<Prescription>,
        referenceDate: LocalDate? = null,
    ): List<Prescription> = prescriptions.sortedWith(
        compareBy<Prescription>(
            { !resolvePrescription(it, referenceDate).isUsable },
            { resolvePrescription(it, referenceDate).kind.sortRank },
            { -parseSortEpochMillis(it.prescribedDate ?: it.createdAt) },
            { it.id },
        ),
    )

    fun countUsablePrescriptions(
        prescriptions: List<Prescription>,
        referenceDate: LocalDate? = null,
    ): Int = prescriptions.count { resolvePrescription(it, referenceDate).isUsable }

    fun resolveCertificate(
        certificate: MedicalCertificate,
        referenceDate: LocalDate? = null,
    ): CertificateMoment {
        val today = referenceDate ?: todayForCountry(certificate.countryCode)
        val normalized = certificate.status.trim().lowercase()
        val isCancelled = normalized in CANCELLED_STATUSES
        val isExplicitlyExpired = normalized in EXPIRED_STATUSES
        val startDate = parseLocalDate(certificate.startDate)
        val endDate = parseLocalDate(certificate.endDate)
        val isPeriodEnded = endDate != null && endDate.isBefore(today)

        val kind = when {
            isCancelled -> CertificateMomentKind.CANCELLED
            isExplicitlyExpired -> CertificateMomentKind.EXPIRED
            isPeriodEnded -> CertificateMomentKind.PERIOD_ENDED
            certificate.isActive -> CertificateMomentKind.VALID_ACTIVE
            certificate.source == "memed_br" && certificate.canDownloadPdf -> CertificateMomentKind.PROVIDER_REPORTED_ACTIVE
            else -> CertificateMomentKind.UNVERIFIED
        }

        val isUsable = kind.isUsable
        return CertificateMoment(
            kind = kind,
            isUsable = isUsable,
            canPresentQr = kind == CertificateMomentKind.VALID_ACTIVE && certificate.effectiveQrContent.isNotBlank(),
            canDownloadPdf = isUsable && certificate.canDownloadPdf,
            canCopyCode = kind == CertificateMomentKind.VALID_ACTIVE && certificate.cuir.isNotBlank(),
            canRequestNewConsultation = !isUsable,
            startDate = startDate,
            endDate = endDate,
        )
    }

    fun sortCertificates(
        certificates: List<MedicalCertificate>,
        referenceDate: LocalDate? = null,
    ): List<MedicalCertificate> = certificates.sortedWith(
        compareBy<MedicalCertificate>(
            { !resolveCertificate(it, referenceDate).isUsable },
            { resolveCertificate(it, referenceDate).kind.sortRank },
            { -parseSortEpochMillis(it.createdAt.ifBlank { it.startDate }) },
            { it.id },
        ),
    )

    fun countUsableCertificates(
        certificates: List<MedicalCertificate>,
        referenceDate: LocalDate? = null,
    ): Int = certificates.count { resolveCertificate(it, referenceDate).isUsable }

    fun resolveOrder(order: MedicalOrder): MedicalOrderMoment {
        val normalized = order.status.trim().lowercase()
        val isCancelled = normalized in CANCELLED_STATUSES
        val isExpired = normalized in EXPIRED_STATUSES
        val kind = when {
            isCancelled -> MedicalOrderMomentKind.CANCELLED
            isExpired -> MedicalOrderMomentKind.EXPIRED
            order.isConfirmedOrder() -> MedicalOrderMomentKind.ISSUED_ACTIVE
            else -> MedicalOrderMomentKind.PENDING
        }

        val isUsable = kind.isUsable
        return MedicalOrderMoment(
            kind = kind,
            isUsable = isUsable,
            canPresentQr = isUsable && !order.qrCodeContent.isNullOrBlank(),
            canDownloadPdf = isUsable,
            canCopyCode = isUsable && !order.cuir.isNullOrBlank(),
            canRequestNewConsultation = kind == MedicalOrderMomentKind.CANCELLED || kind == MedicalOrderMomentKind.EXPIRED,
        )
    }

    fun sortOrders(orders: List<MedicalOrder>): List<MedicalOrder> = orders.sortedWith(
        compareBy<MedicalOrder>(
            { !resolveOrder(it).isUsable },
            { resolveOrder(it).kind.sortRank },
            { -parseSortEpochMillis(it.createdAt) },
            { it.id },
        ),
    )

    fun countUsableOrders(orders: List<MedicalOrder>): Int =
        orders.count { resolveOrder(it).isUsable }

    fun resolveDocument(document: ClinicalDocument): ClinicalDocumentMoment {
        val ready = document.fileUrl.isNotBlank()
        return ClinicalDocumentMoment(
            kind = if (ready) ClinicalDocumentMomentKind.READY else ClinicalDocumentMomentKind.PROCESSING,
            isUsable = ready,
            canOpen = ready,
        )
    }

    fun sortDocuments(documents: List<ClinicalDocument>): List<ClinicalDocument> = documents.sortedWith(
        compareBy<ClinicalDocument>(
            { !resolveDocument(it).isUsable },
            { resolveDocument(it).kind.sortRank },
            { -parseSortEpochMillis(it.dateRecorded) },
            { it.id },
        ),
    )

    internal fun todayForCountry(countryCode: String?): LocalDate {
        val zone = if (countryCode.equals("BR", ignoreCase = true)) {
            "America/Sao_Paulo"
        } else {
            "America/Argentina/Buenos_Aires"
        }
        return LocalDate.now(ZoneId.of(zone))
    }

    internal fun parseLocalDate(raw: String?): LocalDate? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.length < 10) return null
        return runCatching { LocalDate.parse(trimmed.take(10)) }.getOrNull()
    }

    internal fun parseSortEpochMillis(raw: String?): Long {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isBlank()) return Long.MIN_VALUE
        runCatching { return Instant.parse(trimmed).toEpochMilli() }
        runCatching { return OffsetDateTime.parse(trimmed).toInstant().toEpochMilli() }
        runCatching {
            return LocalDate.parse(trimmed.take(10))
                .atStartOfDay(ZoneOffset.UTC)
                .toInstant()
                .toEpochMilli()
        }
        return Long.MIN_VALUE
    }
}
