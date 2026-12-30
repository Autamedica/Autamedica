package com.autamedica.android.domain.model

import java.net.URI
import java.text.Normalizer

enum class DoctorSocialNetwork(val wireKey: String, val displayLabel: String) {
    FACEBOOK("facebook", "Facebook"),
    LINKEDIN("linkedin", "LinkedIn"),
    INSTAGRAM("instagram", "Instagram"),
    ;

    companion object {
        fun fromWireKey(raw: String?): DoctorSocialNetwork? =
            entries.firstOrNull { it.wireKey == raw?.trim()?.lowercase() }
    }
}

data class DoctorSocialLinks(
    val facebook: String? = null,
    val linkedin: String? = null,
    val instagram: String? = null,
) {
    operator fun get(network: DoctorSocialNetwork): String? = when (network) {
        DoctorSocialNetwork.FACEBOOK -> facebook
        DoctorSocialNetwork.LINKEDIN -> linkedin
        DoctorSocialNetwork.INSTAGRAM -> instagram
    }

    fun withNetwork(network: DoctorSocialNetwork, value: String?): DoctorSocialLinks = when (network) {
        DoctorSocialNetwork.FACEBOOK -> copy(facebook = value)
        DoctorSocialNetwork.LINKEDIN -> copy(linkedin = value)
        DoctorSocialNetwork.INSTAGRAM -> copy(instagram = value)
    }

    val configuredCount: Int
        get() = listOf(facebook, linkedin, instagram).count { !it.isNullOrBlank() }
}

enum class SocialUrlValidationErrorCode(val wireCode: String) {
    INVALID_URL_FORMAT("invalid_url_format"),
    HTTPS_REQUIRED("https_required"),
    DOMAIN_MISMATCH("domain_mismatch"),
    INVALID_PROFILE_PATH("invalid_profile_path"),
    URL_TOO_LONG("url_too_long"),
    ;

    companion object {
        fun fromWireCode(raw: String?): SocialUrlValidationErrorCode? =
            entries.firstOrNull { it.wireCode == raw?.trim()?.lowercase() }
    }
}

sealed interface SocialUrlValidationResult {
    data class Valid(val url: String?) : SocialUrlValidationResult
    data class Invalid(
        val network: DoctorSocialNetwork,
        val code: SocialUrlValidationErrorCode,
    ) : SocialUrlValidationResult
}

sealed interface SocialLinksValidationResult {
    data class Valid(val links: DoctorSocialLinks) : SocialLinksValidationResult
    data class Invalid(
        val errors: Map<DoctorSocialNetwork, SocialUrlValidationErrorCode>,
    ) : SocialLinksValidationResult
}

/**
 * Pure Kotlin parity port of `apps/web/src/lib/doctors/public-social-links.ts`.
 * Validates and normalizes Facebook, LinkedIn, and Instagram profile URLs fail-closed.
 */
object DoctorSocialLinksPolicy {
    const val MAX_SOCIAL_URL_LENGTH = 240

    private val SCHEME_REGEX = Regex("^([a-zA-Z][a-zA-Z0-9+.-]*):")
    private val EXPLICIT_HTTPS_REGEX = Regex("^https://", RegexOption.IGNORE_CASE)
    private val BARE_HOST_REGEX = Regex("^[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}(?:/.*)?$")
    private val LINKEDIN_PATH_REGEX = Regex(
        "^/in/([A-Za-z0-9](?:[A-Za-z0-9._%-]{0,98}[A-Za-z0-9])?)/?$",
        RegexOption.IGNORE_CASE,
    )
    private val FACEBOOK_PAGE_PATH_REGEX = Regex("^/p/([A-Za-z0-9][A-Za-z0-9._-]{1,120})/?$")
    private val FACEBOOK_USER_PATH_REGEX = Regex("^/([A-Za-z0-9](?:[A-Za-z0-9._-]{1,98}[A-Za-z0-9])?)/?$")
    private val FACEBOOK_PROFILE_ID_REGEX = Regex("^\\d{5,30}$")
    private val INSTAGRAM_HANDLE_REGEX = Regex("^/([A-Za-z0-9](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9])?)/?$")

    private val ALLOWED_HOSTS: Map<DoctorSocialNetwork, Set<String>> = mapOf(
        DoctorSocialNetwork.FACEBOOK to setOf(
            "facebook.com",
            "www.facebook.com",
            "m.facebook.com",
            "mbasic.facebook.com",
            "web.facebook.com",
            "fb.com",
            "www.fb.com",
        ),
        DoctorSocialNetwork.LINKEDIN to setOf(
            "linkedin.com",
            "www.linkedin.com",
            "m.linkedin.com",
            "ar.linkedin.com",
            "br.linkedin.com",
            "es.linkedin.com",
            "pt.linkedin.com",
        ),
        DoctorSocialNetwork.INSTAGRAM to setOf(
            "instagram.com",
            "www.instagram.com",
            "m.instagram.com",
        ),
    )

    private val LINKEDIN_RESERVED_SLUGS = setOf(
        "me",
        "edit",
        "feed",
        "signup",
        "login",
        "signin",
        "join",
        "search",
        "notifications",
        "messaging",
        "jobs",
        "mynetwork",
    )

    private val FACEBOOK_RESERVED_SEGMENTS = setOf(
        "profile.php",
        "sharer",
        "sharer.php",
        "share",
        "share.php",
        "login",
        "login.php",
        "recover",
        "help",
        "policies",
        "privacy",
        "terms",
        "settings",
        "messages",
        "watch",
        "reel",
        "reels",
        "stories",
        "events",
        "groups",
        "marketplace",
        "gaming",
        "photo",
        "photo.php",
        "video",
        "videos",
        "posts",
        "permalink.php",
        "story.php",
        "home.php",
        "index.php",
        "dialog",
        "plugins",
        "tr",
        "l.php",
        "pages",
        "search",
        "hashtag",
        "ads",
        "business",
    )

    private val INSTAGRAM_RESERVED_HANDLES = setOf(
        "p",
        "reel",
        "reels",
        "stories",
        "explore",
        "accounts",
        "direct",
        "tv",
        "tags",
        "locations",
        "about",
        "legal",
        "developer",
        "graphql",
        "api",
        "oauth",
        "challenge",
        "session",
        "web",
        "share",
        "s",
        "nametag",
        "directory",
    )

    fun validateAndNormalizeUrl(
        network: DoctorSocialNetwork,
        rawValue: String?,
        requireExplicitHttps: Boolean = false,
    ): SocialUrlValidationResult {
        if (rawValue == null) return SocialUrlValidationResult.Valid(null)
        val trimmed = rawValue.trim()
        if (trimmed.isEmpty()) return SocialUrlValidationResult.Valid(null)
        if (trimmed.length > MAX_SOCIAL_URL_LENGTH) {
            return SocialUrlValidationResult.Invalid(network, SocialUrlValidationErrorCode.URL_TOO_LONG)
        }
        if (hasControlOrWhitespace(trimmed)) {
            return SocialUrlValidationResult.Invalid(network, SocialUrlValidationErrorCode.INVALID_URL_FORMAT)
        }

        val candidate = resolveCandidateUrl(trimmed, requireExplicitHttps)
            ?: return SocialUrlValidationResult.Invalid(
                network,
                classifySchemeError(trimmed, requireExplicitHttps),
            )

        val parsed = runCatching { URI(candidate) }.getOrNull()
            ?: return SocialUrlValidationResult.Invalid(network, SocialUrlValidationErrorCode.INVALID_URL_FORMAT)

        if (!parsed.scheme.equals("https", ignoreCase = true)) {
            return SocialUrlValidationResult.Invalid(network, SocialUrlValidationErrorCode.HTTPS_REQUIRED)
        }
        if (parsed.rawUserInfo != null || parsed.port != -1) {
            return SocialUrlValidationResult.Invalid(network, SocialUrlValidationErrorCode.INVALID_URL_FORMAT)
        }

        val host = parsed.host?.lowercase()
            ?: return SocialUrlValidationResult.Invalid(network, SocialUrlValidationErrorCode.INVALID_URL_FORMAT)
        if (host == "autamedica.com" || host.endsWith(".autamedica.com")) {
            return SocialUrlValidationResult.Invalid(network, SocialUrlValidationErrorCode.DOMAIN_MISMATCH)
        }
        if (host !in ALLOWED_HOSTS.getValue(network)) {
            return SocialUrlValidationResult.Invalid(network, SocialUrlValidationErrorCode.DOMAIN_MISMATCH)
        }

        val rawPath = parsed.rawPath.orEmpty()
        if (rawPath.contains("..") || rawPath.contains("//")) {
            return SocialUrlValidationResult.Invalid(network, SocialUrlValidationErrorCode.INVALID_PROFILE_PATH)
        }

        return when (network) {
            DoctorSocialNetwork.LINKEDIN -> validateLinkedInPath(rawPath)
            DoctorSocialNetwork.FACEBOOK -> validateFacebookPath(rawPath, parsed.rawQuery)
            DoctorSocialNetwork.INSTAGRAM -> validateInstagramPath(rawPath)
        }
    }

    fun validateLinks(
        facebook: String?,
        linkedin: String?,
        instagram: String?,
    ): SocialLinksValidationResult {
        val inputs = mapOf(
            DoctorSocialNetwork.FACEBOOK to facebook,
            DoctorSocialNetwork.LINKEDIN to linkedin,
            DoctorSocialNetwork.INSTAGRAM to instagram,
        )
        val normalized = linkedMapOf<DoctorSocialNetwork, String?>()
        val errors = linkedMapOf<DoctorSocialNetwork, SocialUrlValidationErrorCode>()
        for (network in DoctorSocialNetwork.entries) {
            when (val check = validateAndNormalizeUrl(network, inputs[network])) {
                is SocialUrlValidationResult.Valid -> normalized[network] = check.url
                is SocialUrlValidationResult.Invalid -> errors[network] = check.code
            }
        }
        return if (errors.isNotEmpty()) {
            SocialLinksValidationResult.Invalid(errors)
        } else {
            SocialLinksValidationResult.Valid(
                DoctorSocialLinks(
                    facebook = normalized[DoctorSocialNetwork.FACEBOOK],
                    linkedin = normalized[DoctorSocialNetwork.LINKEDIN],
                    instagram = normalized[DoctorSocialNetwork.INSTAGRAM],
                ),
            )
        }
    }

    private fun hasControlOrWhitespace(value: String): Boolean =
        value.any { ch -> ch.code <= 0x20 || ch.code == 0x7F }

    private fun resolveCandidateUrl(
        trimmed: String,
        requireExplicitHttps: Boolean,
    ): String? {
        val schemeMatch = SCHEME_REGEX.find(trimmed)
        if (schemeMatch != null) {
            val scheme = schemeMatch.groupValues[1].lowercase()
            if (scheme != "https" || !EXPLICIT_HTTPS_REGEX.containsMatchIn(trimmed)) return null
            return trimmed
        }
        if (requireExplicitHttps) return null
        if (!BARE_HOST_REGEX.matches(trimmed)) return null
        return "https://$trimmed"
    }

    private fun classifySchemeError(
        trimmed: String,
        requireExplicitHttps: Boolean,
    ): SocialUrlValidationErrorCode {
        val schemeMatch = SCHEME_REGEX.find(trimmed)
        if (schemeMatch != null) {
            return if (schemeMatch.groupValues[1].lowercase() == "http") {
                SocialUrlValidationErrorCode.HTTPS_REQUIRED
            } else {
                SocialUrlValidationErrorCode.INVALID_URL_FORMAT
            }
        }
        return if (requireExplicitHttps) {
            SocialUrlValidationErrorCode.HTTPS_REQUIRED
        } else {
            SocialUrlValidationErrorCode.INVALID_URL_FORMAT
        }
    }

    private fun validateLinkedInPath(rawPath: String): SocialUrlValidationResult {
        val match = LINKEDIN_PATH_REGEX.matchEntire(rawPath)
            ?: return SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.LINKEDIN,
                SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
            )
        val slug = match.groupValues[1]
        val lowerSlug = slug.lowercase()
        if (lowerSlug in LINKEDIN_RESERVED_SLUGS ||
            lowerSlug.contains("%2f") ||
            lowerSlug.contains("%5c") ||
            lowerSlug.contains("%00") ||
            lowerSlug.contains("%2e")
        ) {
            return SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.LINKEDIN,
                SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
            )
        }
        return SocialUrlValidationResult.Valid("https://www.linkedin.com/in/$slug")
    }

    private fun validateFacebookPath(rawPath: String, rawQuery: String?): SocialUrlValidationResult {
        if (rawPath.equals("/profile.php", ignoreCase = true)) {
            val id = extractQueryParam(rawQuery, "id")?.trim().orEmpty()
            if (!FACEBOOK_PROFILE_ID_REGEX.matches(id)) {
                return SocialUrlValidationResult.Invalid(
                    DoctorSocialNetwork.FACEBOOK,
                    SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
                )
            }
            return SocialUrlValidationResult.Valid("https://www.facebook.com/profile.php?id=$id")
        }

        val pageMatch = FACEBOOK_PAGE_PATH_REGEX.matchEntire(rawPath)
        if (pageMatch != null) {
            return SocialUrlValidationResult.Valid("https://www.facebook.com/p/${pageMatch.groupValues[1]}")
        }

        val userMatch = FACEBOOK_USER_PATH_REGEX.matchEntire(rawPath)
            ?: return SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.FACEBOOK,
                SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
            )
        val handle = userMatch.groupValues[1]
        if (handle.lowercase() in FACEBOOK_RESERVED_SEGMENTS || handle.contains("..")) {
            return SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.FACEBOOK,
                SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
            )
        }
        return SocialUrlValidationResult.Valid("https://www.facebook.com/$handle")
    }

    private fun validateInstagramPath(rawPath: String): SocialUrlValidationResult {
        val match = INSTAGRAM_HANDLE_REGEX.matchEntire(rawPath)
            ?: return SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.INSTAGRAM,
                SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
            )
        val handle = match.groupValues[1]
        if (handle.lowercase() in INSTAGRAM_RESERVED_HANDLES || handle.contains("..")) {
            return SocialUrlValidationResult.Invalid(
                DoctorSocialNetwork.INSTAGRAM,
                SocialUrlValidationErrorCode.INVALID_PROFILE_PATH,
            )
        }
        return SocialUrlValidationResult.Valid("https://www.instagram.com/$handle")
    }

    private fun extractQueryParam(rawQuery: String?, name: String): String? {
        if (rawQuery.isNullOrBlank()) return null
        return rawQuery.split("&")
            .firstNotNullOfOrNull { pair ->
                val idx = pair.indexOf('=')
                if (idx <= 0) return@firstNotNullOfOrNull null
                val key = pair.substring(0, idx)
                if (key == name) pair.substring(idx + 1) else null
            }
    }
}

/**
 * Pure Kotlin parity port of clean public doctor slugs and reciprocal vademecum links
 * (`apps/web/src/lib/doctors/public-profile-view.ts` and `public._vademecum_slug`).
 */
object DoctorPublicProfileSlugPolicy {
    const val PUBLIC_SITE_ORIGIN = "https://www.autamedica.com"
    const val VALIDATIONS_SECTION_ANCHOR = "vademecum-validations-heading"

    private val CLEAN_SLUG_REGEX = Regex("^[a-z0-9]+(?:-[a-z0-9]+)*$")
    private val DOCTOR_UUID_SUFFIX_REGEX = Regex(
        "(?:^|-)([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$",
        RegexOption.IGNORE_CASE,
    )
    private val DIACRITICS_REGEX = Regex("\\p{InCombiningDiacriticalMarks}+")
    private val NON_ALNUM_REGEX = Regex("[^a-z0-9]+")
    private val RESERVED_DOCTOR_SLUGS = setOf(
        "receta-electronica",
        "prescricao-eletronica",
        "index",
        "directorio",
        "buscar",
        "nuevo",
        "editar",
    )

    fun slugifySegment(value: String): String {
        val decomposed = Normalizer.normalize(value, Normalizer.Form.NFD)
        val stripped = DIACRITICS_REGEX.replace(decomposed, "")
        return NON_ALNUM_REGEX.replace(stripped.lowercase(), "-").trim('-')
    }

    fun isValidCleanDoctorSlug(value: String?): Boolean {
        val trimmed = value?.trim().orEmpty()
        if (trimmed.isEmpty() || trimmed.length > 120) return false
        if (!CLEAN_SLUG_REGEX.matches(trimmed)) return false
        if (trimmed in RESERVED_DOCTOR_SLUGS) return false
        return !DOCTOR_UUID_SUFFIX_REGEX.containsMatchIn(trimmed)
    }

    fun buildCleanDoctorBaseSlug(firstName: String?, lastName: String?): String {
        val rawName = listOfNotNull(
            firstName?.trim()?.takeIf { it.isNotEmpty() },
            lastName?.trim()?.takeIf { it.isNotEmpty() },
        ).joinToString(" ")
        var slug = slugifySegment(rawName).take(108).trimEnd('-')
        if (slug.isEmpty()) slug = "medico"
        if (slug in RESERVED_DOCTOR_SLUGS) slug = "$slug-medico"
        if (DOCTOR_UUID_SUFFIX_REGEX.containsMatchIn(slug)) slug = "medico"
        return slug
    }

    fun resolveCleanSlug(
        publicProfileSlug: String?,
        firstName: String?,
        lastName: String?,
    ): String {
        val candidate = publicProfileSlug?.trim()
        return if (isValidCleanDoctorSlug(candidate)) {
            candidate!!
        } else {
            buildCleanDoctorBaseSlug(firstName, lastName)
        }
    }

    fun buildCleanDoctorProfilePath(
        careCountry: String?,
        publicProfileSlug: String?,
        firstName: String?,
        lastName: String?,
    ): String? {
        val normalizedCountry = careCountry?.trim()?.uppercase()
        if (normalizedCountry != "AR" && normalizedCountry != "BR") return null
        val slug = resolveCleanSlug(publicProfileSlug, firstName, lastName)
        return "/${normalizedCountry.lowercase()}/medicos/$slug"
    }

    fun buildCanonicalPublicProfileUrl(
        origin: String = PUBLIC_SITE_ORIGIN,
        careCountry: String?,
        publicProfileSlug: String?,
        firstName: String?,
        lastName: String?,
    ): String? {
        val path = buildCleanDoctorProfilePath(careCountry, publicProfileSlug, firstName, lastName)
            ?: return null
        val safeOrigin = normalizePublicOrigin(origin)
        return "$safeOrigin$path"
    }

    fun buildPublicValidationsAnchorUrl(profileUrl: String?): String? {
        val clean = profileUrl?.trim()?.substringBefore('#')?.takeIf { it.isNotEmpty() } ?: return null
        return "$clean#$VALIDATIONS_SECTION_ANCHOR"
    }

    fun buildInteractionPublicUrl(
        origin: String = PUBLIC_SITE_ORIGIN,
        drugANameEs: String,
        targetNameEs: String,
        slugOverride: String? = null,
    ): String? {
        val cleanSlug = slugOverride?.trim()?.takeIf { CLEAN_SLUG_REGEX.matches(it) }
            ?: run {
                val slugA = slugifySegment(drugANameEs)
                val slugB = slugifySegment(targetNameEs)
                if (slugA.isEmpty() || slugB.isEmpty()) return null
                "$slugA-y-$slugB"
            }
        val safeOrigin = normalizePublicOrigin(origin)
        return "$safeOrigin/vademecum/interacciones/$cleanSlug"
    }

    private fun normalizePublicOrigin(origin: String): String {
        val trimmed = origin.trim().trimEnd('/')
        val uri = runCatching { URI(trimmed) }.getOrNull()
        return if (uri != null && uri.scheme.equals("https", ignoreCase = true) && !uri.host.isNullOrBlank()) {
            trimmed
        } else {
            PUBLIC_SITE_ORIGIN
        }
    }
}

data class DoctorPublicLicense(
    val licenseType: String,
    val licenseNumber: String,
)

data class DoctorLinkedValidation(
    val interactionId: String,
    val drugANameEs: String,
    val targetNameEs: String,
    val verdict: VademecumVerdict,
    val severityTier: VademecumSeverityTier,
    val updatedAt: String? = null,
    val publicUrl: String,
) {
    val pairAnchorLabel: String
        get() = "${drugANameEs.trim()} + ${targetNameEs.trim()}"
}

data class DoctorPublicProfile(
    val doctorId: String,
    val careCountry: String? = null,
    val ufBrazil: String? = null,
    val enrollmentJurisdiction: String? = null,
    val firstName: String? = null,
    val lastName: String? = null,
    val specialty: String? = null,
    val subspecialty: String? = null,
    val licenses: List<DoctorPublicLicense> = emptyList(),
    val vademecumValidationsCount: Int = 0,
    val linkedValidations: List<DoctorLinkedValidation> = emptyList(),
    val publicProfileEnabled: Boolean = false,
    val publicProfileSlug: String? = null,
    val publicProfileOptOut: Boolean = false,
    val publicProfileOptOutAt: String? = null,
    val publicProfileAcceptsConsultations: Boolean = true,
    val publicProfilePublishedAt: String? = null,
    val publicProfileUpdatedAt: String? = null,
    val socialLinks: DoctorSocialLinks = DoctorSocialLinks(),
    val socialLinksPublicConsent: Boolean = false,
) {
    /**
     * Respects explicit opt-out invariant (`doctors_public_profile_opt_out_exclusive`):
     * a profile with explicit opt-out is never treated as publicly visible or shareable.
     */
    val isPubliclyVisible: Boolean
        get() = publicProfileEnabled && !publicProfileOptOut

    val resolvedSlug: String
        get() = DoctorPublicProfileSlugPolicy.resolveCleanSlug(publicProfileSlug, firstName, lastName)

    val profilePath: String?
        get() = DoctorPublicProfileSlugPolicy.buildCleanDoctorProfilePath(
            careCountry = careCountry,
            publicProfileSlug = publicProfileSlug,
            firstName = firstName,
            lastName = lastName,
        )

    fun canonicalUrl(origin: String = DoctorPublicProfileSlugPolicy.PUBLIC_SITE_ORIGIN): String? =
        DoctorPublicProfileSlugPolicy.buildCanonicalPublicProfileUrl(
            origin = origin,
            careCountry = careCountry,
            publicProfileSlug = publicProfileSlug,
            firstName = firstName,
            lastName = lastName,
        )

    fun validationsAnchorUrl(origin: String = DoctorPublicProfileSlugPolicy.PUBLIC_SITE_ORIGIN): String? =
        DoctorPublicProfileSlugPolicy.buildPublicValidationsAnchorUrl(canonicalUrl(origin))

    val formattedLicenses: List<String>
        get() = licenses.mapNotNull { entry ->
            val type = entry.licenseType.trim().uppercase()
            val number = entry.licenseNumber.trim()
            if (type.isEmpty() || number.isEmpty()) return@mapNotNull null
            if (careCountry.equals("BR", ignoreCase = true) && type == "CRM") {
                val uf = ufBrazil?.trim()?.uppercase().orEmpty()
                if (uf.isNotEmpty()) "CRM/$uf $number" else "CRM $number"
            } else {
                "$type $number"
            }
        }

    val jurisdictionLabel: String?
        get() = when (careCountry?.trim()?.uppercase()) {
            "BR" -> {
                val uf = ufBrazil?.trim()?.uppercase().orEmpty()
                if (uf.isNotEmpty()) "$uf, Brasil" else "Brasil"
            }
            "AR" -> {
                val jur = enrollmentJurisdiction?.trim().orEmpty()
                if (jur.isNotEmpty()) "$jur, Argentina" else "Argentina"
            }
            else -> null
        }
}

data class DoctorPublicProfileUpdate(
    val publicProfileEnabled: Boolean? = null,
    val publicProfileOptOut: Boolean? = null,
    val publicProfileAcceptsConsultations: Boolean? = null,
    val socialLinks: DoctorSocialLinks? = null,
    val socialLinksPublicConsent: Boolean? = null,
) {
    val hasChanges: Boolean
        get() = publicProfileEnabled != null ||
            publicProfileOptOut != null ||
            publicProfileAcceptsConsultations != null ||
            socialLinks != null ||
            socialLinksPublicConsent != null
}
