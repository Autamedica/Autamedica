package com.autamedica.android.data.repository

import java.io.ByteArrayOutputStream
import java.io.InputStream

internal const val MAX_DOCTOR_CREDENTIAL_BYTES = 10 * 1024 * 1024

/** Match the private evidence bucket. Never trust the picked name, size or MIME type. */
internal fun doctorCredentialMime(bytes: ByteArray): String {
    require(bytes.size in 1..MAX_DOCTOR_CREDENTIAL_BYTES)
    fun startsWith(vararg prefix: Int) =
        bytes.size >= prefix.size && prefix.indices.all { (bytes[it].toInt() and 0xff) == prefix[it] }

    return when {
        startsWith(0x25, 0x50, 0x44, 0x46, 0x2d) -> "application/pdf"
        startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) -> "image/png"
        startsWith(0xff, 0xd8, 0xff) -> "image/jpeg"
        else -> throw IllegalArgumentException("unsupported_credential_file")
    }
}

internal fun readDoctorCredential(stream: InputStream): ByteArray {
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
    while (true) {
        val count = stream.read(buffer)
        if (count == -1) break
        require(count > 0 && count <= MAX_DOCTOR_CREDENTIAL_BYTES - out.size())
        out.write(buffer, 0, count)
    }
    return out.toByteArray().also { doctorCredentialMime(it) }
}
