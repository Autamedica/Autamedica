package com.autamedica.android.domain.model

data class DoctorBookingInfo(
    val id: String,
    val userId: String,
    val name: String,
    val specialty: String,
    val licenseNumber: String,
    val consultationFee: Double? = null,
    val avatarUrl: String? = null,
    val subspecialty: String? = null,
    val availableSlots: List<String> = emptyList(),
    val availableDays: Set<Int> = emptySet(),
    val sssValidationStatus: String? = null,
    val careCountry: String? = null,
    // Paridad web (#1244): posición por atenciones completadas dentro del
    // país del directorio, puntaje efectivo y validador del vademécum.
    val rankPosition: Int? = null,
    val completedConsultations: Int = 0,
    val overallScore: Double = 0.0,
    val vademecumValidationsCount: Int = 0,
    val isVademecumValidator: Boolean = false,
    // Política #1429 / #1493: presencia reciente para ofrecer agenda reservable.
    val lastSeenAt: String? = null,
    val hasRecentPresence: Boolean? = null,
    val agendaPaused: Boolean = false,
) {
    val hasAvailability: Boolean get() = availableDays.isNotEmpty() || availableSlots.isNotEmpty()
}

/**
 * Mismo orden que web (doctors.adapter): disponibilidad primero, después
 * puntaje efectivo (base + boost validador), atenciones y nombre.
 */
fun sortDoctorBookingInfos(doctors: List<DoctorBookingInfo>): List<DoctorBookingInfo> =
    doctors.sortedWith(
        compareByDescending<DoctorBookingInfo> { it.hasAvailability }
            .thenByDescending { it.overallScore }
            .thenByDescending { it.completedConsultations }
            .thenBy { it.name },
    )
