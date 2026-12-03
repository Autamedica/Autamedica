package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Assert.assertThrows
import org.junit.Test

class DoctorVisualIdentityTest {

    @Test
    fun `normalizeDoctorVisualAssetMime normalizes allowed image types and rejects others`() {
        assertThat(normalizeDoctorVisualAssetMime("image/png")).isEqualTo("image/png")
        assertThat(normalizeDoctorVisualAssetMime("image/jpg")).isEqualTo("image/jpeg")
        assertThat(normalizeDoctorVisualAssetMime("IMAGE/WEBP; charset=utf-8")).isEqualTo("image/webp")
        assertThat(normalizeDoctorVisualAssetMime("image/gif")).isNull()
        assertThat(normalizeDoctorVisualAssetMime("application/pdf")).isNull()
        assertThat(normalizeDoctorVisualAssetMime(null)).isNull()
    }

    @Test
    fun `encodeDoctorVisualAssetDataUrl enforces format and 500KB limit`() {
        val sample = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47)
        val encoded = encodeDoctorVisualAssetDataUrl(sample, "image/png")
        assertThat(encoded).startsWith("data:image/png;base64,")

        assertThrows(IllegalArgumentException::class.java) {
            encodeDoctorVisualAssetDataUrl(ByteArray(0), "image/png")
        }
        assertThrows(IllegalArgumentException::class.java) {
            encodeDoctorVisualAssetDataUrl(ByteArray(MAX_DOCTOR_VISUAL_ASSET_BYTES + 1), "image/png")
        }
        assertThrows(IllegalArgumentException::class.java) {
            encodeDoctorVisualAssetDataUrl(sample, "image/svg+xml")
        }
    }

    @Test
    fun `isValidBrazilianCpf validates check digits`() {
        assertThat(isValidBrazilianCpf("52998224725")).isTrue()
        assertThat(isValidBrazilianCpf("529.982.247-25")).isTrue()
        assertThat(isValidBrazilianCpf("11111111111")).isFalse()
        assertThat(isValidBrazilianCpf("52998224726")).isFalse()
        assertThat(isValidBrazilianCpf("12345")).isFalse()
    }

    @Test
    fun `validateDoctorProfessionalProfileUpdate isolates AR and BR credential fields`() {
        val br = validateDoctorProfessionalProfileUpdate(
            DoctorProfessionalProfileUpdate(
                careCountry = "br",
                licenseType = "mn",
                licenseNumber = " 123456 ",
                specialty = " Cardiologia ",
                ufBrazil = "sp",
                rqeNumber = " 98765 ",
                cpf = "529.982.247-25",
                refepsId = "SHOULD_BE_STRIPPED",
                enrollmentJurisdiction = "CABA",
            ),
        )
        assertThat(br.careCountry).isEqualTo("BR")
        assertThat(br.licenseType).isEqualTo("CRM")
        assertThat(br.ufBrazil).isEqualTo("SP")
        assertThat(br.rqeNumber).isEqualTo("98765")
        assertThat(br.cpf).isEqualTo("52998224725")
        assertThat(br.refepsId).isNull()
        assertThat(br.enrollmentJurisdiction).isNull()

        val ar = validateDoctorProfessionalProfileUpdate(
            DoctorProfessionalProfileUpdate(
                careCountry = "ar",
                licenseType = "mp",
                licenseNumber = " 55443 ",
                specialty = " Clínica Médica ",
                ufBrazil = "SP",
                rqeNumber = "SHOULD_BE_STRIPPED",
                cpf = "52998224725",
                refepsId = " REFEPS-01 ",
                enrollmentEntity = " Colegio de Médicos ",
                enrollmentJurisdiction = " Santa Fe ",
            ),
        )
        assertThat(ar.careCountry).isEqualTo("AR")
        assertThat(ar.licenseType).isEqualTo("MP")
        assertThat(ar.ufBrazil).isNull()
        assertThat(ar.rqeNumber).isNull()
        assertThat(ar.cpf).isNull()
        assertThat(ar.refepsId).isEqualTo("REFEPS-01")
        assertThat(ar.enrollmentEntity).isEqualTo("Colegio de Médicos")
        assertThat(ar.enrollmentJurisdiction).isEqualTo("Santa Fe")
    }

    @Test
    fun `validateDoctorProfessionalProfileUpdate rejects invalid licenses, missing UF, and bad CPF`() {
        assertThrows(IllegalArgumentException::class.java) {
            validateDoctorProfessionalProfileUpdate(
                DoctorProfessionalProfileUpdate(
                    careCountry = "AR",
                    licenseType = "MN",
                    licenseNumber = "PENDING-123",
                    specialty = "Pediatría",
                ),
            )
        }
        assertThrows(IllegalArgumentException::class.java) {
            validateDoctorProfessionalProfileUpdate(
                DoctorProfessionalProfileUpdate(
                    careCountry = "BR",
                    licenseType = "CRM",
                    licenseNumber = "123456",
                    specialty = "Cardiologia",
                    ufBrazil = "",
                ),
            )
        }
        assertThrows(IllegalArgumentException::class.java) {
            validateDoctorProfessionalProfileUpdate(
                DoctorProfessionalProfileUpdate(
                    careCountry = "BR",
                    licenseType = "CRM",
                    licenseNumber = "123456",
                    specialty = "Cardiologia",
                    ufBrazil = "RJ",
                    cpf = "111.111.111-11",
                ),
            )
        }
    }
}
