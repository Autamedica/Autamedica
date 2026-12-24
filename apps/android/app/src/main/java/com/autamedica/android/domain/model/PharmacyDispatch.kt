package com.autamedica.android.domain.model

import kotlin.math.ceil

/** Assumed average duration used by both SQL RPC and client formula fallback.
 * Matches `avgConsultMinutes = 8` in pharmacy-on-demand.service.ts. */
const val DEFAULT_DISPATCH_AVG_CONSULT_MINUTES = 8
const val FREE_DOCTOR_ESTIMATE_MINUTES = 2
const val MATCHED_CONNECT_MINUTES = 1

data class QueueWaitEstimate(
    val minutes: Int,
    val basis: String,
)

/**
 * Deterministic queue wait estimate aligned with
 * `public.get_my_pharmacy_dispatch_queue_status(uuid)`.
 *
 * - Distinguishes `freeDoctorsCount` (present and unoccupied) from
 *   `presentDoctorsCount` (all approved on-duty doctors with live dispatch presence).
 * - When zero doctors currently hold live presence, estimates using 1 virtual
 *   slot (`queuePosition * avgConsultMinutes`) and flags `no_present_doctors_baseline`.
 */
fun estimateQueueWaitMinutes(
    status: String,
    queuePosition: Int,
    presentDoctorsCount: Int,
    freeDoctorsCount: Int,
    avgConsultMinutes: Int = DEFAULT_DISPATCH_AVG_CONSULT_MINUTES,
): QueueWaitEstimate {
    val safeAvg = avgConsultMinutes.coerceAtLeast(1)
    val safePresent = presentDoctorsCount.coerceAtLeast(0)
    val safeFree = freeDoctorsCount.coerceAtLeast(0).coerceAtMost(safePresent)
    return when (status) {
        "matched" -> QueueWaitEstimate(
            minutes = MATCHED_CONNECT_MINUTES,
            basis = "matched_connecting",
        )
        "searching", "pending_payment" -> {
            when {
                queuePosition <= 0 -> QueueWaitEstimate(minutes = 0, basis = "not_waiting")
                safeFree > 0 && queuePosition <= safeFree -> QueueWaitEstimate(
                    minutes = FREE_DOCTOR_ESTIMATE_MINUTES,
                    basis = "free_doctor_available",
                )
                safePresent > 0 -> {
                    val aheadNeedingSlot = (queuePosition - safeFree).coerceAtLeast(1)
                    val wait = ceil(
                        (aheadNeedingSlot.toDouble() * safeAvg.toDouble()) / safePresent.toDouble(),
                    ).toInt().coerceAtLeast(FREE_DOCTOR_ESTIMATE_MINUTES)
                    QueueWaitEstimate(
                        minutes = wait,
                        basis = "present_doctors_formula",
                    )
                }
                else -> QueueWaitEstimate(
                    minutes = queuePosition * safeAvg,
                    basis = "no_present_doctors_baseline",
                )
            }
        }
        else -> QueueWaitEstimate(minutes = 0, basis = "not_waiting")
    }
}

data class PharmacyQueueStatus(
    val requestId: String,
    val status: String,
    val queuePosition: Int,
    val requestsAhead: Int = (queuePosition - 1).coerceAtLeast(0),
    val positionBasis: String = "searching_fifo",
    val presentDoctorsCount: Int = 0,
    val attendingDoctorsCount: Int = 0,
    val freeDoctorsCount: Int = 0,
    val assumedAvgMinutes: Int = DEFAULT_DISPATCH_AVG_CONSULT_MINUTES,
    val estimatedMinutes: Int,
    val estimateBasis: String = "present_doctors_formula",
    val computedAt: String? = null,
)

data class PharmacyDispatchRequest(
    val id: String,
    // Present only on a physician-specific offer, not in the global waiting queue.
    val offerId: String? = null,
    val offerExpiresAt: String? = null,
    val careCountry: String? = null,
    /** Server-resolved referral provenance; never a browser-claimed partner ID. */
    val referralPartnerId: String? = null,
    val currency: String? = null,
    val priceMinor: Int? = null,
    val patientDni: String,
    val patientPhone: String,
    val patientName: String? = null,
    val tierRequested: String = "general",
    val symptomSummary: String? = null,
    val status: String = "searching",
    val assignedDoctorId: String? = null,
    val cloudflareRoomId: String,
    val createdAt: String,
    val searchStartedAt: String? = null,
    val queueStatus: PharmacyQueueStatus? = null,
    val fundedByCredit: Boolean = false,
    val paymentFundingSource: String? = null,
) {
    val doctorAttendedCall: Boolean
        get() = status == "in_call"
}

data class DoctorGuardApproval(
    val approved: Boolean = false,
    val code: String = "DOCTOR_PENDING_CLINICAL_APPROVAL",
    val country: String? = null,
    val verificationStatus: String = "pending",
)

data class DoctorDutyStatus(
    val doctorId: String,
    val isOnDuty: Boolean = false,
    val activeTiers: List<String> = listOf("general"),
    val currentActiveRequestId: String? = null,
)

data class DispatchClaimResult(
    val success: Boolean,
    val code: String,
    val message: String? = null,
    val requestId: String? = null,
    val cloudflareRoomId: String? = null,
    val patientDni: String? = null,
    val patientPhone: String? = null,
    val tierRequested: String? = null,
)

fun dispatchTierLabel(tier: String): String = when (tier) {
    "cardiologia" -> "Cardiología"
    "salud_mental" -> "Salud Mental"
    "pediatria" -> "Pediatría"
    "dermatologia" -> "Dermatología"
    "traumatologia" -> "Traumatología"
    "salud_femenina" -> "Salud Femenina"
    "oftalmo_otorrino" -> "Oftalmo/Otorrino"
    "neumonologia" -> "Neumonología"
    "gastroenterologia" -> "Gastroenterología"
    "urologia" -> "Urología"
    "endocrinologia" -> "Endocrinología"
    else -> "Medicina General"
}