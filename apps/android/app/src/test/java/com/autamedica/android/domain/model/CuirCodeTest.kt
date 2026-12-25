package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class CuirCodeTest {

    @Test
    fun parsesValid41Digit0268CanonicalCuir() {
        val cuir = "02680042020102000000000000000000000010101"

        assertThat(cuir.length).isEqualTo(CuirCode.CANONICAL_LENGTH)
        assertThat(CuirCode.isCanonical(cuir)).isTrue()
        assertThat(CuirCode.classifyForRead(cuir)).isEqualTo(CuirCode.ReadKind.CANONICAL_0268)
        assertThat(CuirCode.isReadableVerifiableArCuir(cuir)).isTrue()

        val parsed = CuirCode.parseCanonical(cuir)
        assertThat(parsed).isEqualTo(
            CuirCode.ParsedCanonicalCuir(
                raw = cuir,
                platformId = "0268",
                repositoryId = "0042",
                jurisdictionCode = "02",
                prescriptionType = "01",
                expendioType = "02",
                groupId = "0000000000000000000000101",
                itemNumber = "01",
            ),
        )
    }

    @Test
    fun rejectsNon0268PlatformAndMalformedCanonicalCuirs() {
        val non0268 = "99990042020102000000000000000000000010101"
        assertThat(CuirCode.isCanonical(non0268)).isFalse()
        assertThat(CuirCode.classifyForRead(non0268)).isEqualTo(CuirCode.ReadKind.CANONICAL_OTHER_PLATFORM)
        assertThat(CuirCode.isReadableVerifiableArCuir(non0268)).isFalse()

        val badProvince = "02680042990102000000000000000000000010101"
        val zeroItem = "02680042020102000000000000000000000010100"
        val truncated = "0268004202010200000000000000000000001010"
        val extraDigit = "026800420201020000000000000000000000101011"
        val padded = " 02680042020102000000000000000000000010101 "
        val invented = "INVENTED-CUIR-999"

        for (candidate in listOf(badProvince, zeroItem, truncated, extraDigit, padded, invented, null, "")) {
            assertThat(CuirCode.isCanonical(candidate)).isFalse()
            assertThat(CuirCode.classifyForRead(candidate)).isEqualTo(CuirCode.ReadKind.INVALID)
            assertThat(CuirCode.isReadableVerifiableArCuir(candidate)).isFalse()
        }
    }

    @Test
    fun recognizesHistoricalLegacyIdentifiersReadOnlyWithoutAcceptingCertificatesOrOrders() {
        val legacyRcta = "AR-20250408-A1B2C3D4"
        val legacyMobile = "AR-MD-1A2B-C3D4E5"
        val brCode = "BR-AUTA-EXAMPLE-00000000"

        assertThat(CuirCode.isCanonical(legacyRcta)).isFalse()
        assertThat(CuirCode.classifyForRead(legacyRcta)).isEqualTo(CuirCode.ReadKind.HISTORICAL_AR_LEGACY)
        assertThat(CuirCode.isReadableVerifiableArCuir(legacyRcta)).isTrue()

        assertThat(CuirCode.classifyForRead(legacyMobile)).isEqualTo(CuirCode.ReadKind.HISTORICAL_AR_LEGACY)
        assertThat(CuirCode.isReadableVerifiableArCuir(legacyMobile)).isTrue()

        assertThat(CuirCode.classifyForRead(brCode)).isEqualTo(CuirCode.ReadKind.HISTORICAL_BR_AUTA)
        assertThat(CuirCode.isReadableVerifiableArCuir(brCode)).isFalse()

        assertThat(CuirCode.classifyForRead("AR-CERT-19A8B2-0123456789ABCDEF")).isEqualTo(CuirCode.ReadKind.INVALID)
        assertThat(CuirCode.classifyForRead("O-VALID123")).isEqualTo(CuirCode.ReadKind.INVALID)
    }
}
