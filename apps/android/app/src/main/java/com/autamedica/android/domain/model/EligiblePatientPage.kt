package com.autamedica.android.domain.model

data class EligiblePatientPage(
    val patients: List<PrescriptionPatientItem>,
    val nextCursorName: String?,
    val nextCursorId: String?,
    val hasMore: Boolean,
)
