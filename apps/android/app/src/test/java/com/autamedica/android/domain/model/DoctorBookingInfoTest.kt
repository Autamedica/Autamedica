package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class DoctorBookingInfoTest {
    private fun doctor(
        id: String,
        name: String,
        score: Double = 0.0,
        completed: Int = 0,
        available: Boolean = false,
        validator: Boolean = false,
    ) = DoctorBookingInfo(
        id = id,
        userId = "user-$id",
        name = name,
        specialty = "Clínica",
        licenseNumber = "MN 1",
        availableDays = if (available) setOf(1) else emptySet(),
        rankPosition = null,
        completedConsultations = completed,
        overallScore = score,
        vademecumValidationsCount = if (validator) 3 else 0,
        isVademecumValidator = validator,
    )

    @Test
    fun `sorts like web availability then effective score then completed`() {
        val sorted = sortDoctorBookingInfos(
            listOf(
                doctor("a", "Ana", score = 90.0, completed = 200, available = false),
                doctor("b", "Beto", score = 70.0, completed = 10, available = true),
                doctor("c", "Caro", score = 76.0, completed = 5, available = true, validator = true),
                doctor("d", "Dani", score = 76.0, completed = 50, available = true),
            ),
        )
        assertThat(sorted.map { it.id }).containsExactly("d", "c", "b", "a").inOrder()
    }
}
