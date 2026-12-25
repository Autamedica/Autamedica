package com.autamedica.android.domain.model

/**
 * Status of the doctor's second-factor passkey required by the server
 * to sign and issue medical orders.
 */
enum class IssuanceTwoFactorStatus {
    UNKNOWN,
    LOADING,
    READY,
    NOT_ENROLLED,
    REVOKED,
}

/**
 * Typed reason why the mandatory second-factor issuance gate stopped order emission.
 * Allows presentation layers to resolve localized copy in the active doctor locale
 * without leaking authenticator payloads or relying on application-context strings.
 */
enum class IssuanceTwoFactorReason {
    NOT_ENROLLED,
    REVOKED,
    VERIFICATION_CANCELLED,
    IN_PROGRESS,
}

/**
 * Expected security gate exception when a medical order cannot be issued until
 * the doctor activates or confirms their second-factor passkey.
 *
 * Extends [IllegalStateException] for compatibility with generic callers while
 * allowing the orders repository to keep expected 2FA rejections out of Sentry
 * error captures.
 */
class IssuanceTwoFactorRequiredException(
    val reason: IssuanceTwoFactorReason,
    message: String,
) : IllegalStateException(message)
