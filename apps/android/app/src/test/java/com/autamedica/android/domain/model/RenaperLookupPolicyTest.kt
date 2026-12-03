package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class RenaperLookupPolicyTest {
    @Test fun onlyArgentinePatientWithRegisteredDniIsEligible() {
        val patient = PatientProfileSnapshot(careCountry = "AR", dni = "12.345.678", gender = "female")
        assertThat(RenaperLookupPolicy.registeredArgentineDni(patient)).isEqualTo("12345678")
        assertThat(RenaperLookupPolicy.canQuery(patient, RenaperSexId.FEMALE)).isTrue()
        assertThat(RenaperLookupPolicy.maskedDni(patient)).isEqualTo("***678")
    }

    @Test fun brazilAndUnknownJurisdictionCannotQuery() {
        assertThat(
            RenaperLookupPolicy.registeredArgentineDni(
                PatientProfileSnapshot(careCountry = "BR", dni = "12345678", gender = "female"),
            ),
        ).isNull()
        assertThat(
            RenaperLookupPolicy.canQuery(
                PatientProfileSnapshot(careCountry = null, dni = "12345678", gender = "female"),
                RenaperSexId.FEMALE,
            ),
        ).isFalse()
    }

    @Test fun emptyOrMalformedDniIsRejected() {
        for (dni in listOf(null, "", "123", "1234567890123", "ab123456", "12/345678")) {
            assertThat(
                RenaperLookupPolicy.canQuery(
                    PatientProfileSnapshot(careCountry = "AR", dni = dni, gender = "male"),
                    RenaperSexId.MALE,
                ),
            ).isFalse()
        }
    }

    @Test fun officialSexMustMatchRegisteredPatientSex() {
        val patient = PatientProfileSnapshot(careCountry = "AR", dni = "12345678", gender = "male")
        assertThat(RenaperLookupPolicy.canQuery(patient, RenaperSexId.MALE)).isTrue()
        assertThat(RenaperLookupPolicy.canQuery(patient, RenaperSexId.FEMALE)).isFalse()
        assertThat(RenaperLookupPolicy.canQuery(patient, RenaperSexId.OTHER)).isFalse()
    }

    @Test fun missingRegisteredSexIsRejected() {
        assertThat(
            RenaperLookupPolicy.canQuery(
                PatientProfileSnapshot(careCountry = "AR", dni = "12345678", gender = null),
                RenaperSexId.FEMALE,
            ),
        ).isFalse()
    }

    @Test fun normalizeArgentineDniInputAcceptsPunctuationAndRejectsInvalidValues() {
        assertThat(RenaperLookupPolicy.normalizeArgentineDniInput("35.123.456")).isEqualTo("35123456")
        assertThat(RenaperLookupPolicy.normalizeArgentineDniInput(" 35-123-456 ")).isEqualTo("35123456")
        assertThat(RenaperLookupPolicy.normalizeArgentineDniInput("12345")).isNull()
        assertThat(RenaperLookupPolicy.normalizeArgentineDniInput("1234567890123")).isNull()
        assertThat(RenaperLookupPolicy.normalizeArgentineDniInput("35A23456")).isNull()
    }

    @Test fun registeredSexAndDatabaseGenderMappingCoversLocalizedVariants() {
        assertThat(RenaperLookupPolicy.registeredSex(PatientProfileSnapshot(gender = "femenino")))
            .isEqualTo(RenaperSexId.FEMALE)
        assertThat(RenaperLookupPolicy.registeredSex(PatientProfileSnapshot(gender = "feminino")))
            .isEqualTo(RenaperSexId.FEMALE)
        assertThat(RenaperLookupPolicy.registeredSex(PatientProfileSnapshot(gender = "M")))
            .isEqualTo(RenaperSexId.MALE)
        assertThat(RenaperLookupPolicy.registeredSex(PatientProfileSnapshot(gender = "outro")))
            .isEqualTo(RenaperSexId.OTHER)
        assertThat(RenaperLookupPolicy.registeredSex(PatientProfileSnapshot(gender = "unknown")))
            .isNull()

        assertThat(RenaperLookupPolicy.toDatabaseGender(RenaperSexId.FEMALE)).isEqualTo("female")
        assertThat(RenaperLookupPolicy.toDatabaseGender(RenaperSexId.MALE)).isEqualTo("male")
        assertThat(RenaperLookupPolicy.toDatabaseGender(RenaperSexId.OTHER)).isEqualTo("other")
    }

    @Test fun identityLockAppliesOnlyAfterVerifiedRenaperStatus() {
        assertThat(RenaperLookupPolicy.isIdentityLocked(PatientProfileSnapshot(identityStatus = "verified_renaper")))
            .isTrue()
        assertThat(RenaperLookupPolicy.isIdentityLocked(PatientProfileSnapshot(identityStatus = "pending")))
            .isFalse()
        assertThat(RenaperLookupPolicy.isIdentityLocked(PatientProfileSnapshot(identityStatus = "mismatch")))
            .isFalse()
        assertThat(RenaperLookupPolicy.isIdentityLocked(PatientProfileSnapshot(identityStatus = null)))
            .isFalse()
    }

    @Test fun blockReasonReportsSpecificPreconditions() {
        assertThat(
            RenaperLookupPolicy.blockReason(PatientProfileSnapshot(careCountry = "BR", dni = "12345678", gender = "female"), RenaperSexId.FEMALE),
        ).isEqualTo(RenaperBlockReason.NOT_ARGENTINA)
        assertThat(
            RenaperLookupPolicy.blockReason(PatientProfileSnapshot(careCountry = "AR", dni = null, gender = "female"), RenaperSexId.FEMALE),
        ).isEqualTo(RenaperBlockReason.MISSING_DNI)
        assertThat(
            RenaperLookupPolicy.blockReason(PatientProfileSnapshot(careCountry = "AR", dni = "12345678", gender = null), RenaperSexId.FEMALE),
        ).isEqualTo(RenaperBlockReason.MISSING_REGISTERED_SEX)
        assertThat(
            RenaperLookupPolicy.blockReason(PatientProfileSnapshot(careCountry = "AR", dni = "12345678", gender = "male"), RenaperSexId.FEMALE),
        ).isEqualTo(RenaperBlockReason.SEX_MISMATCH)
        assertThat(
            RenaperLookupPolicy.blockReason(PatientProfileSnapshot(careCountry = "AR", dni = "12345678", gender = "female"), RenaperSexId.FEMALE),
        ).isNull()
    }
}
