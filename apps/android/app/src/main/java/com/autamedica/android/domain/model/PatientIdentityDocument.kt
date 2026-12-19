package com.autamedica.android.domain.model

/**
 * The identity document belongs to the person, never to the market where care
 * is delivered. An Argentine patient can be attended in Brazil with their DNI
 * and a Brazilian patient in Argentina with their CPF: no gate may demand the
 * document of the care country. The kind is derived from the document itself.
 */
enum class PatientDocumentKind { DNI, CPF }

data class PatientIdentityDocument(
    val kind: PatientDocumentKind,
    val digits: String,
) {
    companion object {
        private val DNI_LENGTHS = 5..10
        private const val CPF_LENGTH = 11

        fun digitsOf(raw: String?): String = raw.orEmpty().filter(Char::isDigit)

        /** Classifies a single typed/stored document. Null when it is neither a DNI nor a valid CPF. */
        fun classify(raw: String?): PatientIdentityDocument? {
            val digits = digitsOf(raw)
            return when {
                digits.length == CPF_LENGTH ->
                    if (isValidCpf(digits)) PatientIdentityDocument(PatientDocumentKind.CPF, digits) else null
                digits.length in DNI_LENGTHS -> PatientIdentityDocument(PatientDocumentKind.DNI, digits)
                else -> null
            }
        }

        /**
         * Resolves the document sent to the backend. An explicitly declared CPF must be a valid
         * CPF; otherwise the DNI field is classified by content (legacy clients sent a CPF there).
         */
        fun resolve(patientDni: String?, patientCpf: String?): PatientIdentityDocument? {
            if (digitsOf(patientCpf).isNotEmpty()) {
                return classify(patientCpf)?.takeIf { it.kind == PatientDocumentKind.CPF }
            }
            return classify(patientDni)
        }

        fun isValidCpf(raw: String?): Boolean {
            val digits = digitsOf(raw)
            if (digits.length != CPF_LENGTH || digits.all { it == digits.first() }) return false
            fun verifier(length: Int): Int {
                val sum = (0 until length).sumOf { index ->
                    digits[index].digitToInt() * (length + 1 - index)
                }
                val remainder = (sum * 10) % 11
                return if (remainder == 10) 0 else remainder
            }
            return verifier(9) == digits[9].digitToInt() && verifier(10) == digits[10].digitToInt()
        }
    }
}
