package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class RenaperPreviewPrivacyTest {
    @Test fun onlyThreeLettersPerPartAndNeverStreetNumber() {
        val masked = RenaperPreviewPrivacy.maskAddress("Calle Ficticia 123, Rosario, Santa Fe")
        assertThat(masked).isEqualTo("Cal** ******** ***, Ros****, San** **")
        assertThat(masked).doesNotContain("123")
        assertThat(masked).doesNotContain("Ficticia")
    }

    @Test fun paidUsersAreNotExemptFromMaskedAddress() {
        val masked = RenaperPreviewPrivacy.maskAddress("123 Avenida de Prueba, Cordoba")
        assertThat(masked).isEqualTo("*** Ave**** ** ******, Cor****")
    }

    @Test fun noAddressGivesNoAccidentalFallback() {
        assertThat(RenaperPreviewPrivacy.maskAddress(null)).isEmpty()
        assertThat(RenaperPreviewPrivacy.maskAddress("")).isEmpty()
    }

    @Test fun maskCuilPreservesServerMaskAndDefensivelyMasksRawDigits() {
        assertThat(RenaperPreviewPrivacy.maskCuil("20-******-9")).isEqualTo("20-******-9")
        assertThat(RenaperPreviewPrivacy.maskCuil("20351234569")).isEqualTo("20-******-9")
        assertThat(RenaperPreviewPrivacy.maskCuil("20-35123456-9")).isEqualTo("20-******-9")
        assertThat(RenaperPreviewPrivacy.maskCuil("20-35123456-*")).doesNotContain("35123456")
        assertThat(RenaperPreviewPrivacy.maskCuil("20-12345")).isEqualTo("**-*****")
        assertThat(RenaperPreviewPrivacy.maskCuil(null)).isEmpty()
        assertThat(RenaperPreviewPrivacy.maskCuil("   ")).isEmpty()
    }

    @Test fun maskBirthDateHidesAllDigitsAndPreservesSeparators() {
        assertThat(RenaperPreviewPrivacy.maskBirthDate("1989-07-13")).isEqualTo("****-**-**")
        assertThat(RenaperPreviewPrivacy.maskBirthDate("13/07/1989")).isEqualTo("**/**/****")
        assertThat(RenaperPreviewPrivacy.maskBirthDate(null)).isEmpty()
        assertThat(RenaperPreviewPrivacy.maskBirthDate("")).isEmpty()
    }
}
