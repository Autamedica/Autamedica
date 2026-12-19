package com.autamedica.android.presentation.prescriptions

import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.ClinicalDocument
import com.autamedica.android.domain.model.MedicalCertificate
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.Prescription
import com.autamedica.android.domain.model.StudyType
import com.google.common.truth.Truth.assertThat
import org.junit.Test
import java.time.LocalDate

class PatientDocumentMomentPolicyTest {

    private val refDate = LocalDate.of(2026, 12, 19)

    private fun prescription(
        id: String,
        status: String = "signed",
        createdAt: String = "2026-12-10T10:00:00Z",
        prescribedDate: String? = null,
        validUntil: String? = "2027-01-10",
        duration: String = "10 días",
        signedPdfUrl: String? = "storage/prescriptions/$id.pdf",
        cuir: String? = "CUIR-$id",
        qrCodeContent: String? = null,
    ) = Prescription(
        id = id,
        status = status,
        cuir = cuir,
        signedPdfUrl = signedPdfUrl,
        qrCodeContent = qrCodeContent,
        medicationName = "Medicamento $id",
        dosage = "500 mg",
        frequency = "Cada 12 hs",
        instructions = "Tomar con agua",
        doctorName = "Dr. Ejemplo",
        doctorLicense = "MN 10001",
        createdAt = createdAt,
        countryCode = "AR",
        duration = duration,
        prescribedDate = prescribedDate,
        validUntil = validUntil,
    )

    private fun certificate(
        id: String,
        status: String = "signed",
        startDate: String = "2026-12-18",
        endDate: String? = "2026-12-22",
        createdAt: String = "2026-12-18T09:00:00Z",
        hash: String? = "a".repeat(64),
        signatureVerifiedAt: String? = "2026-12-18T09:00:00Z",
        signatureMethod: String? = "electronic_verified",
        signedPdfUrl: String? = "certificates/electronic/$id/${"a".repeat(64)}.pdf",
        source: String = "autamedica",
        providerSignatureReported: Boolean = false,
        patientDeliveryEligible: Boolean = false,
        countryCode: String = "AR",
    ) = MedicalCertificate(
        id = id,
        cuir = if (source == "memed_br") "" else "AR-CERT-$id",
        status = status,
        certificateType = CertificateType.REPOSO_LABORAL,
        daysOfRest = 3,
        startDate = startDate,
        endDate = endDate,
        doctorName = "Dra. Ejemplo",
        doctorLicense = "MN 20002",
        signedPdfUrl = signedPdfUrl,
        countryCode = countryCode,
        createdAt = createdAt,
        signatureVerifiedAt = signatureVerifiedAt,
        signatureHash = hash,
        signatureMethod = signatureMethod,
        source = source,
        providerSignatureReported = providerSignatureReported,
        patientDeliveryEligible = patientDeliveryEligible,
    )

    private fun order(
        id: String,
        status: String,
        createdAt: String,
    ) = MedicalOrder(
        id = id,
        cuir = "ORD-$id",
        status = status,
        studyType = StudyType.LABORATORY,
        practices = listOf(PracticeItem(name = "Hemograma")),
        diagnosis = "Control",
        notes = null,
        qrCodeContent = "QR-VERIFY-ORD-$id",
        signedPdfUrl = "storage/orders/ord-$id.pdf",
        doctorName = "Dr. Ejemplo",
        createdAt = createdAt,
    )

    private fun document(
        id: String,
        fileUrl: String,
        dateRecorded: String,
    ) = ClinicalDocument(
        id = id,
        title = "Estudio $id",
        type = "lab_result",
        fileUrl = fileUrl,
        fileName = "$id.pdf",
        fileSize = 1024L,
        dateRecorded = dateRecorded,
        mimeType = "application/pdf",
    )

    @Test
    fun `prescriptions sort usable before expired and cancelled with newest first`() {
        val expiredNewest = prescription(
            id = "rx-expired-new",
            createdAt = "2026-12-18T12:00:00Z",
            validUntil = "2026-12-18",
        )
        val cancelled = prescription(
            id = "rx-cancelled",
            status = "anulada",
            createdAt = "2026-12-19T08:00:00Z",
            validUntil = "2027-01-20",
        )
        val activeOlder = prescription(
            id = "rx-active-old",
            createdAt = "2026-12-10T10:00:00Z",
            validUntil = "2027-01-10",
        )
        val activeNewer = prescription(
            id = "rx-active-new",
            createdAt = "2026-12-17T10:00:00Z",
            validUntil = "2027-01-17",
        )
        val dispensed = prescription(
            id = "rx-dispensed",
            status = "dispensada",
            createdAt = "2026-12-16T10:00:00Z",
        )

        val sorted = PatientDocumentMomentPolicy.sortPrescriptions(
            listOf(expiredNewest, cancelled, activeOlder, dispensed, activeNewer),
            referenceDate = refDate,
        )

        assertThat(sorted.map { it.id }).containsExactly(
            "rx-active-new",
            "rx-active-old",
            "rx-dispensed",
            "rx-expired-new",
            "rx-cancelled",
        ).inOrder()
        assertThat(PatientDocumentMomentPolicy.countUsablePrescriptions(sorted, refDate)).isEqualTo(2)
    }

    @Test
    fun `expired cancelled dispensed and completed prescriptions expose no usable action`() {
        val cases = listOf(
            prescription(id = "exp-status", status = "vencida", validUntil = null) to PrescriptionMomentKind.EXPIRED,
            prescription(id = "exp-date", status = "signed", validUntil = "2026-12-01") to PrescriptionMomentKind.EXPIRED,
            prescription(id = "cancel-en", status = "cancelled") to PrescriptionMomentKind.CANCELLED,
            prescription(id = "cancel-es", status = "cancelada") to PrescriptionMomentKind.CANCELLED,
            prescription(id = "cancel-anulada", status = "anulada") to PrescriptionMomentKind.CANCELLED,
            prescription(id = "cancel-revoked", status = "revoked") to PrescriptionMomentKind.CANCELLED,
            prescription(id = "dispensed", status = "dispensada") to PrescriptionMomentKind.DISPENSED,
            prescription(id = "completed-status", status = "completada", validUntil = null) to PrescriptionMomentKind.COMPLETED,
            prescription(
                id = "completed-date",
                status = "signed",
                prescribedDate = "2026-11-01",
                duration = "5 días",
                validUntil = null,
            ) to PrescriptionMomentKind.COMPLETED,
        )

        cases.forEach { (rx, expectedKind) ->
            val moment = PatientDocumentMomentPolicy.resolvePrescription(rx, referenceDate = refDate)
            assertThat(moment.kind).isEqualTo(expectedKind)
            assertThat(moment.isUsable).isFalse()
            assertThat(moment.canPresentQr).isFalse()
            assertThat(moment.canDownloadPdf).isFalse()
            assertThat(moment.canCopyCode).isFalse()
            assertThat(moment.canRequestNewConsultation).isTrue()
        }
    }

    @Test
    fun `active signed prescription exposes pharmacy QR PDF and code copy`() {
        val active = prescription(id = "rx-ok", status = "signed", validUntil = "2026-12-30")

        val moment = PatientDocumentMomentPolicy.resolvePrescription(active, referenceDate = refDate)

        assertThat(moment.kind).isEqualTo(PrescriptionMomentKind.ACTIVE)
        assertThat(moment.isUsable).isTrue()
        assertThat(moment.canPresentQr).isTrue()
        assertThat(moment.canDownloadPdf).isTrue()
        assertThat(moment.canCopyCode).isTrue()
        assertThat(moment.validityIsExpiry).isTrue()
        assertThat(moment.validityDate).isEqualTo(LocalDate.of(2026, 12, 30))
    }

    @Test
    fun `certificates sort valid before ended unverified and cancelled with newest first`() {
        val cancelled = certificate(
            id = "c-cancelled",
            status = "revoked",
            createdAt = "2026-12-19T08:00:00Z",
        )
        val ended = certificate(
            id = "c-ended",
            startDate = "2026-12-01",
            endDate = "2026-12-05",
            createdAt = "2026-12-01T08:00:00Z",
        )
        val validOlder = certificate(
            id = "c-valid-old",
            createdAt = "2026-12-17T08:00:00Z",
            endDate = "2026-12-25",
        )
        val validNewer = certificate(
            id = "c-valid-new",
            createdAt = "2026-12-18T08:00:00Z",
            endDate = "2026-12-25",
        )
        val unverified = certificate(
            id = "c-unverified",
            status = "signed",
            hash = null,
            signatureVerifiedAt = null,
            createdAt = "2026-12-19T07:00:00Z",
            endDate = "2026-12-25",
        )

        val sorted = PatientDocumentMomentPolicy.sortCertificates(
            listOf(cancelled, ended, validOlder, unverified, validNewer),
            referenceDate = refDate,
        )

        assertThat(sorted.map { it.id }).containsExactly(
            "c-valid-new",
            "c-valid-old",
            "c-ended",
            "c-unverified",
            "c-cancelled",
        ).inOrder()
        assertThat(PatientDocumentMomentPolicy.countUsableCertificates(sorted, refDate)).isEqualTo(2)
    }

    @Test
    fun `unverified certificate is not labeled expired and exposes no usable action`() {
        val unverified = certificate(
            id = "c-no-hash",
            status = "signed",
            hash = null,
            signatureVerifiedAt = null,
            endDate = "2026-12-25",
        )

        val moment = PatientDocumentMomentPolicy.resolveCertificate(unverified, referenceDate = refDate)

        assertThat(moment.kind).isEqualTo(CertificateMomentKind.UNVERIFIED)
        assertThat(moment.kind).isNotEqualTo(CertificateMomentKind.EXPIRED)
        assertThat(moment.isUsable).isFalse()
        assertThat(moment.canPresentQr).isFalse()
        assertThat(moment.canDownloadPdf).isFalse()
        assertThat(moment.canCopyCode).isFalse()
    }

    @Test
    fun `memed provider reported certificate allows PDF download without QR`() {
        val memedCert = certificate(
            id = "memed-1234",
            status = "signed",
            endDate = null,
            hash = null,
            signatureVerifiedAt = null,
            signatureMethod = "memed_provider_reported",
            signedPdfUrl = "/api/patients/prescriptions/memed-1234/pdf",
            source = "memed_br",
            providerSignatureReported = true,
            patientDeliveryEligible = true,
            countryCode = "BR",
        )

        val moment = PatientDocumentMomentPolicy.resolveCertificate(memedCert, referenceDate = refDate)

        assertThat(moment.kind).isEqualTo(CertificateMomentKind.PROVIDER_REPORTED_ACTIVE)
        assertThat(moment.isUsable).isTrue()
        assertThat(moment.canDownloadPdf).isTrue()
        assertThat(moment.canPresentQr).isFalse()
        assertThat(moment.canCopyCode).isFalse()
    }

    @Test
    fun `ended and cancelled certificates expose no QR PDF or copy action`() {
        val ended = certificate(id = "c-end", startDate = "2026-12-01", endDate = "2026-12-10")
        val cancelled = certificate(id = "c-rev", status = "anulada", endDate = "2026-12-30")

        val endedMoment = PatientDocumentMomentPolicy.resolveCertificate(ended, referenceDate = refDate)
        assertThat(endedMoment.kind).isEqualTo(CertificateMomentKind.PERIOD_ENDED)
        assertThat(endedMoment.isUsable).isFalse()
        assertThat(endedMoment.canPresentQr).isFalse()
        assertThat(endedMoment.canDownloadPdf).isFalse()

        val cancelledMoment = PatientDocumentMomentPolicy.resolveCertificate(cancelled, referenceDate = refDate)
        assertThat(cancelledMoment.kind).isEqualTo(CertificateMomentKind.CANCELLED)
        assertThat(cancelledMoment.isUsable).isFalse()
        assertThat(cancelledMoment.canPresentQr).isFalse()
        assertThat(cancelledMoment.canDownloadPdf).isFalse()
    }

    @Test
    fun `medical orders sort issued first and block cancelled or pending actions`() {
        val cancelled = order(id = "o-cancel", status = "anulada", createdAt = "2026-12-19T10:00:00Z")
        val pending = order(id = "o-pend", status = "draft", createdAt = "2026-12-18T10:00:00Z")
        val issuedOld = order(id = "o-old", status = "issued", createdAt = "2026-12-10T10:00:00Z")
        val issuedNew = order(id = "o-new", status = "issued", createdAt = "2026-12-17T10:00:00Z")

        val sorted = PatientDocumentMomentPolicy.sortOrders(listOf(cancelled, pending, issuedOld, issuedNew))

        assertThat(sorted.map { it.id }).containsExactly("o-new", "o-old", "o-pend", "o-cancel").inOrder()

        val cancelledMoment = PatientDocumentMomentPolicy.resolveOrder(cancelled)
        assertThat(cancelledMoment.isUsable).isFalse()
        assertThat(cancelledMoment.canPresentQr).isFalse()
        assertThat(cancelledMoment.canDownloadPdf).isFalse()
        assertThat(cancelledMoment.canCopyCode).isFalse()
    }

    @Test
    fun `clinical documents sort ready before processing and block opening when url is blank`() {
        val processing = document(id = "d-proc", fileUrl = "", dateRecorded = "2026-12-19T12:00:00Z")
        val readyOld = document(id = "d-old", fileUrl = "storage/docs/old.pdf", dateRecorded = "2026-12-10T12:00:00Z")
        val readyNew = document(id = "d-new", fileUrl = "storage/docs/new.pdf", dateRecorded = "2026-12-18T12:00:00Z")

        val sorted = PatientDocumentMomentPolicy.sortDocuments(listOf(processing, readyOld, readyNew))

        assertThat(sorted.map { it.id }).containsExactly("d-new", "d-old", "d-proc").inOrder()

        val procMoment = PatientDocumentMomentPolicy.resolveDocument(processing)
        assertThat(procMoment.kind).isEqualTo(ClinicalDocumentMomentKind.PROCESSING)
        assertThat(procMoment.isUsable).isFalse()
        assertThat(procMoment.canOpen).isFalse()

        val readyMoment = PatientDocumentMomentPolicy.resolveDocument(readyNew)
        assertThat(readyMoment.kind).isEqualTo(ClinicalDocumentMomentKind.READY)
        assertThat(readyMoment.isUsable).isTrue()
        assertThat(readyMoment.canOpen).isTrue()
    }

    @Test
    fun `toggleExpandedId keeps at most one expanded card at a time`() {
        val first = PatientDocumentMomentPolicy.toggleExpandedId(null, "id-1")
        assertThat(first).isEqualTo("id-1")

        val switched = PatientDocumentMomentPolicy.toggleExpandedId(first, "id-2")
        assertThat(switched).isEqualTo("id-2")

        val collapsed = PatientDocumentMomentPolicy.toggleExpandedId(switched, "id-2")
        assertThat(collapsed).isNull()
    }
}
