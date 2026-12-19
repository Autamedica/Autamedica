package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.After
import org.junit.Before
import org.junit.Test
import java.util.Locale

class DoctorFeeFormatterTest {

    private lateinit var originalLocale: Locale

    @Before
    fun setUp() {
        originalLocale = Locale.getDefault()
    }

    @After
    fun tearDown() {
        Locale.setDefault(originalLocale)
    }

    @Test
    fun `formats Argentine fee in ARS regardless of pt-BR device locale`() {
        Locale.setDefault(Locale("pt", "BR"))
        assertThat(DoctorFeeFormatter.format(15000.0, "AR")).isEqualTo("ARS 15.000")
    }

    @Test
    fun `formats Brazilian fee in BRL regardless of es-AR device locale`() {
        Locale.setDefault(Locale("es", "AR"))
        assertThat(DoctorFeeFormatter.format(150.0, "BR")).isEqualTo("BRL 150")
    }

    @Test
    fun `formats minor units without guessing a country from credentials`() {
        assertThat(DoctorFeeFormatter.format(79.40, "BR")).isEqualTo("BRL 79,40")
        assertThat(DoctorFeeFormatter.format(150.0, null)).isEqualTo("—")
        assertThat(DoctorFeeFormatter.format(150.0, "CRM")).isEqualTo("—")
    }
}
