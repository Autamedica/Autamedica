package com.autamedica.android.presentation.doctors.prescriptions

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import com.autamedica.android.domain.model.ArPresentationOption
import com.autamedica.android.domain.model.COMMON_MEDICATIONS
import com.autamedica.android.domain.model.CURATED_DRUG_CATALOG
import com.autamedica.android.domain.model.DrugCatalogOption
import com.autamedica.android.domain.model.DrugSearchMatch
import com.autamedica.android.domain.model.DrugSearchMatchKind
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.model.VademecumGuardiaLocalizer
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.text.Collator
import java.text.Normalizer
import java.util.Locale
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Pure UI helpers for the Drug Selector & Posology Builder (Issue #1151).
 *
 * Strictly visual/orthographic helpers: never alters clinical contraindication
 * rules, fail-closed gates, or suggests alternative therapeutic drugs.
 */
object DrugSelectorPalette {
    val White: Color = Color(0xFFFFFFFF)
    val SkyBlue: Color = Color(0xFF0EA5E9)
    val SkyBlueDark: Color = Color(0xFF0284C7)
    val SkySurface: Color = Color(0xFFF0F9FF)
    val SkySurfaceActive: Color = Color(0xFFE0F2FE)
    val SkyBorder: Color = Color(0xFFBAE6FD)
    val SkyText: Color = Color(0xFF0369A1)
    val SkyAction: Color = AutamedicaTokens.Colors.SkyAction
    val OnSkyAction: Color = AutamedicaTokens.Colors.OnSkyAction
}

private const val DIRECT_MATCH_MAX_SCORE = 3
private val SPANISH_LOCALE: Locale = Locale.forLanguageTag("es")
private val DIACRITICS_REGEX = Regex("\\p{InCombiningDiacriticalMarks}+")
private val MULTI_SPACE_REGEX = Regex("\\s+")
private val INSTRUCTION_SPLIT_REGEX = Regex("\\s*[·;\\n]\\s*")

val COMMON_DRUG_STEMS: List<String> = (
    COMMON_MEDICATIONS.map { it.substringBefore(" ").trim() } + listOf(
        "Amoxicilina",
        "Ibuprofeno",
        "Paracetamol",
        "Dipirona",
        "Metamizol",
        "Enalapril",
        "Losartán",
        "Amlodipino",
        "Atenolol",
        "Bisoprolol",
        "Carvedilol",
        "Furosemida",
        "Hidroclorotiazida",
        "Espironolactona",
        "Metformina",
        "Glibenclamida",
        "Insulina",
        "Omeprazol",
        "Pantoprazol",
        "Esomeprazol",
        "Levotiroxina",
        "Atorvastatina",
        "Rosuvastatina",
        "Simvastatina",
        "Clopidogrel",
        "Aspirina",
        "Salbutamol",
        "Budesonida",
        "Loratadina",
        "Cetirizina",
        "Azitromicina",
        "Ciprofloxacino",
        "Cefalexina",
        "Claritromicina",
        "Diclofenaco",
        "Naproxeno",
        "Ketorolaco",
        "Tramadol",
        "Prednisona",
        "Dexametasona",
        "Betametasona",
        "Clonazepam",
        "Alprazolam",
        "Fluoxetina",
        "Sertralina",
        "Escitalopram",
        "Formoterol",
        "Alopurinol",
        "Digoxina",
        "Metotrexato",
        "Varfarina",
        "Warfarina",
        "Rivaroxabana",
        "Apixabana",
        "Dabigatrana",
        "Anlodipino",
        "Losartana",
        "Valsartana",
        "Sinvastatina",
        "Cetoconazol",
        "Cetorolaco",
        "Cloreto de potássio",
    )
).distinctBy { normalizeDrugSearchText(it) }

private val NORMALIZED_COMMON_DRUG_STEMS: Set<String> =
    COMMON_DRUG_STEMS.mapTo(mutableSetOf()) { normalizeDrugSearchText(it) }

fun normalizeDrugSearchText(input: String): String {
    if (input.isBlank()) return ""
    val decomposed = Normalizer.normalize(input, Normalizer.Form.NFD)
    return DIACRITICS_REGEX
        .replace(decomposed, "")
        .lowercase(Locale.ROOT)
        .replace(MULTI_SPACE_REGEX, " ")
        .trim()
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) distance handling typos:
 * missing letters, extra letters, wrong letters, and adjacent transpositions.
 */
fun damerauLevenshteinDistance(source: String, target: String, maxDistance: Int = 3): Int {
    if (source == target) return 0
    val m = source.length
    val n = target.length
    if (kotlin.math.abs(m - n) > maxDistance) return maxDistance + 1
    if (m == 0) return n
    if (n == 0) return m

    val dp = Array(m + 1) { IntArray(n + 1) }
    for (i in 0..m) dp[i][0] = i
    for (j in 0..n) dp[0][j] = j

    for (i in 1..m) {
        var rowMin = Int.MAX_VALUE
        for (j in 1..n) {
            val cost = if (source[i - 1] == target[j - 1]) 0 else 1
            var value = minOf(
                dp[i - 1][j] + 1,
                dp[i][j - 1] + 1,
                dp[i - 1][j - 1] + cost,
            )
            if (i > 1 && j > 1 && source[i - 1] == target[j - 2] && source[i - 2] == target[j - 1]) {
                value = minOf(value, dp[i - 2][j - 2] + 1)
            }
            dp[i][j] = value
            if (value < rowMin) rowMin = value
        }
        if (rowMin > maxDistance) return maxDistance + 1
    }
    return dp[m][n]
}

fun drugFuzzyMatchScore(rawQuery: String, rawCandidate: String): Int {
    val query = normalizeDrugSearchText(rawQuery)
    val candidate = normalizeDrugSearchText(rawCandidate)
    if (query.isEmpty() || candidate.isEmpty()) return Int.MAX_VALUE

    if (candidate == query) return 0
    if (candidate.startsWith(query)) return 1

    val candidateTokens = candidate.split(" ").filter { it.isNotEmpty() }
    if (candidateTokens.any { it.startsWith(query) }) return 2
    if (candidate.contains(query)) return 3

    val primaryQuery = query.substringBefore(" ")
    val maxEdits = when {
        primaryQuery.length >= 6 -> 2
        primaryQuery.length >= 3 -> 1
        else -> return Int.MAX_VALUE
    }

    var bestDistance = Int.MAX_VALUE
    for (token in candidateTokens) {
        val fullDist = damerauLevenshteinDistance(primaryQuery, token, maxEdits)
        if (fullDist <= maxEdits && fullDist < bestDistance) {
            bestDistance = fullDist
        }
        if (token.length > primaryQuery.length) {
            val prefixLen = minOf(token.length, primaryQuery.length + 1)
            val prefixDist = damerauLevenshteinDistance(primaryQuery, token.substring(0, prefixLen), maxEdits)
            if (prefixDist <= maxEdits && prefixDist < bestDistance) {
                bestDistance = prefixDist
            }
        }
    }
    if (bestDistance <= maxEdits) return 10 + bestDistance

    if (primaryQuery.length >= 4 && candidateTokens.any { isOrderedSubsequence(primaryQuery, it, maxSkips = 2) }) {
        return 20
    }
    return Int.MAX_VALUE
}

private fun isOrderedSubsequence(needle: String, haystack: String, maxSkips: Int): Boolean {
    if (needle.length > haystack.length) return false
    var i = 0
    var skips = 0
    for (ch in haystack) {
        if (i < needle.length && needle[i] == ch) {
            i++
            if (i == needle.length) return true
        } else if (i > 0) {
            skips++
            if (skips > maxSkips) return false
        }
    }
    return i == needle.length
}

fun filterDrugSuggestionsFuzzy(
    query: String,
    candidates: List<String>,
    limit: Int = 6,
): List<String> {
    if (query.isBlank()) return emptyList()
    return candidates
        .asSequence()
        .map { it to drugFuzzyMatchScore(query, it) }
        .filter { it.second < Int.MAX_VALUE }
        .sortedWith(
            compareBy<Pair<String, Int>> { it.second }
                .thenComparator { a, b -> compareDrugAlphabetical(a.first, b.first) },
        )
        .map { it.first }
        .distinct()
        .take(limit)
        .toList()
}

fun compareDrugAlphabetical(a: String, b: String): Int {
    val collator = Collator.getInstance(SPANISH_LOCALE).apply {
        strength = Collator.PRIMARY
    }
    return collator.compare(a, b)
}

private fun scoreCatalogLabel(normalizedQuery: String, rawCandidate: String): Int {
    val candidate = normalizeDrugSearchText(rawCandidate)
    if (normalizedQuery.isEmpty() || candidate.isEmpty()) return Int.MAX_VALUE

    if (candidate == normalizedQuery) return 0
    if (candidate.startsWith(normalizedQuery)) return 1

    val candidateTokens = candidate.split(" ").filter { it.isNotEmpty() }
    if (candidateTokens.any { it.startsWith(normalizedQuery) }) return 2
    if (candidate.contains(normalizedQuery)) return 3

    val primaryQuery = normalizedQuery.substringBefore(" ")
    val maxEdits = when {
        primaryQuery.length >= 6 -> 2
        primaryQuery.length >= 3 -> 1
        else -> return Int.MAX_VALUE
    }

    var bestDistance = Int.MAX_VALUE
    for (token in candidateTokens) {
        val fullDist = damerauLevenshteinDistance(primaryQuery, token, maxEdits)
        if (fullDist <= maxEdits && fullDist < bestDistance) {
            bestDistance = fullDist
        }
        if (token.length > primaryQuery.length) {
            val prefixLen = minOf(token.length, primaryQuery.length + 1)
            val prefixDist = damerauLevenshteinDistance(primaryQuery, token.substring(0, prefixLen), maxEdits)
            if (prefixDist <= maxEdits && prefixDist < bestDistance) {
                bestDistance = prefixDist
            }
        }
    }
    return if (bestDistance <= maxEdits) 10 + bestDistance else Int.MAX_VALUE
}

private data class ScoredCatalogOption(
    val option: DrugCatalogOption,
    val tier: Int,
    val score: Int,
    val matchKind: DrugSearchMatchKind,
    val matchedBrand: String? = null,
)

/**
 * Partial, accent-insensitive search across generic active ingredients and Argentine commercial brands.
 * Ranks generic matches ahead of commercial brand matches and orders ties alphabetically (Ley 25.649).
 */
fun searchDrugMatches(
    rawQuery: String,
    catalog: List<DrugCatalogOption> = CURATED_DRUG_CATALOG,
    limit: Int = 6,
): List<DrugSearchMatch> {
    val query = normalizeDrugSearchText(rawQuery)
    if (query.length < 2 || limit <= 0) return emptyList()

    val scored = mutableListOf<ScoredCatalogOption>()
    for (option in catalog) {
        val genericLabels = listOf(option.name) + option.altNames
        val genericScore = genericLabels.minOfOrNull { scoreCatalogLabel(query, it) } ?: Int.MAX_VALUE

        var bestBrandScore = Int.MAX_VALUE
        var bestBrandName: String? = null
        for (brand in option.brandNames) {
            val score = scoreCatalogLabel(query, brand)
            if (
                score < bestBrandScore ||
                (score == bestBrandScore &&
                    score < Int.MAX_VALUE &&
                    bestBrandName != null &&
                    compareDrugAlphabetical(brand, bestBrandName) < 0)
            ) {
                bestBrandScore = score
                bestBrandName = brand
            }
        }

        when {
            genericScore <= DIRECT_MATCH_MAX_SCORE -> scored.add(
                ScoredCatalogOption(
                    option = option,
                    tier = 0,
                    score = genericScore,
                    matchKind = DrugSearchMatchKind.GENERIC,
                ),
            )
            bestBrandScore <= DIRECT_MATCH_MAX_SCORE -> scored.add(
                ScoredCatalogOption(
                    option = option,
                    tier = 1,
                    score = bestBrandScore,
                    matchKind = DrugSearchMatchKind.BRAND,
                    matchedBrand = bestBrandName,
                ),
            )
            genericScore < Int.MAX_VALUE -> scored.add(
                ScoredCatalogOption(
                    option = option,
                    tier = 2,
                    score = genericScore,
                    matchKind = DrugSearchMatchKind.GENERIC,
                ),
            )
            bestBrandScore < Int.MAX_VALUE -> scored.add(
                ScoredCatalogOption(
                    option = option,
                    tier = 3,
                    score = bestBrandScore,
                    matchKind = DrugSearchMatchKind.BRAND,
                    matchedBrand = bestBrandName,
                ),
            )
        }
    }

    return scored
        .sortedWith(
            compareBy<ScoredCatalogOption> { it.tier }
                .thenBy { it.score }
                .thenComparator { a, b -> compareDrugAlphabetical(a.option.name, b.option.name) },
        )
        .take(limit)
        .map {
            DrugSearchMatch(
                option = it.option,
                matchKind = it.matchKind,
                matchedBrand = it.matchedBrand,
            )
        }
}

fun resolveBrandMatchForVademecum(
    rawQuery: String,
    catalog: List<DrugCatalogOption> = CURATED_DRUG_CATALOG,
): DrugSearchMatch? {
    val topMatch = searchDrugMatches(rawQuery, catalog, limit = 1).firstOrNull() ?: return null
    return topMatch.takeIf { it.matchKind == DrugSearchMatchKind.BRAND && !it.matchedBrand.isNullOrBlank() }
}

private data class RankedCatalogEntry(
    val item: VademecumCatalogItem,
    val tier: Int,
    val score: Int,
    val originalIndex: Int,
)

private fun isGenericCatalogListing(item: VademecumCatalogItem): Boolean {
    if (item.activeIngredients.isEmpty()) return true
    val normalizedName = normalizeDrugSearchText(item.displayName)
    return item.activeIngredients.any { ingredient ->
        val normIng = normalizeDrugSearchText(ingredient)
        normIng.isNotEmpty() && (
            normalizedName == normIng ||
                normalizedName.startsWith("$normIng ") ||
                normalizedName.startsWith("$normIng+") ||
                normalizedName.startsWith("$normIng/")
            )
    }
}

fun rankCatalogItemsFuzzy(
    query: String,
    items: List<VademecumCatalogItem>,
): List<VademecumCatalogItem> {
    val normalizedQuery = normalizeDrugSearchText(query)
    if (normalizedQuery.isEmpty() || items.size <= 1) return items
    return items
        .mapIndexed { idx, item ->
            val nameScore = scoreCatalogLabel(normalizedQuery, item.displayName)
            val ingScore = item.activeIngredients.minOfOrNull {
                scoreCatalogLabel(normalizedQuery, it)
            } ?: Int.MAX_VALUE
            val bestScore = minOf(nameScore, ingScore)
            val isGeneric = isGenericCatalogListing(item)
            val tier = when {
                bestScore <= DIRECT_MATCH_MAX_SCORE && isGeneric -> 0
                bestScore <= DIRECT_MATCH_MAX_SCORE -> 1
                bestScore < Int.MAX_VALUE && isGeneric -> 2
                bestScore < Int.MAX_VALUE -> 3
                isGeneric -> 4
                else -> 5
            }
            RankedCatalogEntry(
                item = item,
                tier = tier,
                score = bestScore,
                originalIndex = idx,
            )
        }
        .sortedWith(
            compareBy<RankedCatalogEntry> { it.tier }
                .thenBy { it.score }
                .thenComparator { a, b -> compareDrugAlphabetical(a.item.displayName, b.item.displayName) }
                .thenBy { it.originalIndex },
        )
        .map { it.item }
}

private data class RankedArPresentation(
    val option: ArPresentationOption,
    val tier: Int,
    val score: Int,
    val originalIndex: Int,
)

/**
 * Fuzzy relevance ranking for real Argentine presentations returned by
 * `GET /api/doctors/prescriptions/ar-presentations` across commercial brand, active ingredient,
 * presentation, and laboratory. Deduplicates by `codProducto`.
 */
fun rankArPresentationOptions(
    rawQuery: String,
    options: List<ArPresentationOption>,
    limit: Int = 12,
): List<ArPresentationOption> {
    if (options.isEmpty() || limit <= 0) return emptyList()
    val query = normalizeDrugSearchText(rawQuery)
    val deduplicated = options.distinctBy { it.codProducto }
    if (query.isEmpty()) return deduplicated.take(limit)

    return deduplicated
        .mapIndexed { idx, opt ->
            val brandScore = opt.marca?.let { drugFuzzyMatchScore(query, it) } ?: Int.MAX_VALUE
            val ingredientScore = drugFuzzyMatchScore(query, opt.principioActivo)
            val presentationScore = drugFuzzyMatchScore(query, opt.presentacion)
            val labScore = opt.laboratorio?.let { drugFuzzyMatchScore(query, it) } ?: Int.MAX_VALUE
            val primaryScore = minOf(brandScore, ingredientScore)
            val secondaryScore = minOf(presentationScore, labScore)
            val tier = when {
                primaryScore <= DIRECT_MATCH_MAX_SCORE -> 0
                secondaryScore <= DIRECT_MATCH_MAX_SCORE -> 1
                primaryScore < Int.MAX_VALUE -> 2
                secondaryScore < Int.MAX_VALUE -> 3
                else -> 4
            }
            RankedArPresentation(
                option = opt,
                tier = tier,
                score = minOf(primaryScore, secondaryScore),
                originalIndex = idx,
            )
        }
        .sortedWith(
            compareBy<RankedArPresentation> { it.tier }
                .thenBy { it.score }
                .thenComparator { a, b -> compareDrugAlphabetical(a.option.displayTitle, b.option.displayTitle) }
                .thenComparator { a, b -> compareDrugAlphabetical(a.option.presentacion, b.option.presentacion) }
                .thenBy { it.originalIndex },
        )
        .take(limit)
        .map { it.option }
}

private const val SYNONYM_ONLY_MATCH_SCORE = 30

private data class RankedIngredientSuggestion(
    val suggestion: VademecumIngredientSuggestion,
    val displayName: String,
    val score: Int,
    val isCommonStem: Boolean,
    val originalIndex: Int,
)

/**
 * Pure relevance ranking for vademecum active-ingredient suggestions used in clinical context
 * (concomitant medications).
 *
 * Strictly ranks direct active-ingredient matches (exact -> prefix -> token prefix -> substring ->
 * fuzzy typo) ahead of salt/synonym-only matches so short queries like `"fu"` always put
 * `Furosemida` first instead of salt synonyms such as `Formoterol` (`Fumarato de formoterol`).
 * Never alters clinical safety/contraindication rules or suggests alternative therapies.
 */
fun rankVademecumIngredientSuggestions(
    rawQuery: String,
    suggestions: List<VademecumIngredientSuggestion>,
    locale: Locale = Locale.getDefault(),
    limit: Int = 8,
): List<VademecumIngredientSuggestion> {
    val query = normalizeDrugSearchText(rawQuery)
    if (query.isEmpty() || suggestions.isEmpty() || limit <= 0) return emptyList()

    val ranked = suggestions.mapIndexed { idx, suggestion ->
        val displayName = VademecumGuardiaLocalizer.drugName(
            innEs = suggestion.innEs,
            dcbPt = suggestion.dcbPt,
            locale = locale,
        )
        val candidateNames = listOfNotNull(
            displayName,
            suggestion.innEs,
            suggestion.dcbPt,
            suggestion.innEn,
        ).map(::normalizeDrugSearchText)
            .filter { it.isNotEmpty() }
            .distinct()

        val bestScore = candidateNames
            .minOfOrNull { drugFuzzyMatchScore(query, it) }
            ?.takeIf { it < Int.MAX_VALUE }
            ?: SYNONYM_ONLY_MATCH_SCORE

        val isCommonStem = candidateNames.any { it in NORMALIZED_COMMON_DRUG_STEMS }

        RankedIngredientSuggestion(
            suggestion = suggestion,
            displayName = displayName,
            score = bestScore,
            isCommonStem = isCommonStem,
            originalIndex = idx,
        )
    }

    val hasDirectIngredientMatch = ranked.any { it.score <= DIRECT_MATCH_MAX_SCORE }
    val filtered = if (query.length < 3 && hasDirectIngredientMatch) {
        ranked.filter { it.score < SYNONYM_ONLY_MATCH_SCORE }
    } else {
        ranked
    }

    return filtered
        .sortedWith(
            compareBy<RankedIngredientSuggestion> { it.score }
                .thenByDescending { it.suggestion.isValidatedMonograph }
                .thenByDescending { it.isCommonStem }
                .thenComparator { a, b -> compareDrugAlphabetical(a.displayName, b.displayName) }
                .thenBy { it.originalIndex },
        )
        .distinctBy { it.suggestion.id }
        .take(limit)
        .map { it.suggestion }
}

/**
 * Orthographic-only correction used exclusively as a fallback query to the
 * official vademecum search when a misspelled query returns 0 items.
 */
fun suggestTypoCorrectedQuery(
    rawQuery: String,
    knownTerms: List<String> = COMMON_DRUG_STEMS,
): String? {
    val normalized = normalizeDrugSearchText(rawQuery)
    if (normalized.length < 3) return null
    val best = knownTerms
        .asSequence()
        .map { term -> term to drugFuzzyMatchScore(normalized, term) }
        .filter { it.second in 10..12 }
        .minByOrNull { it.second }
        ?.first
        ?: return null
    return best.takeIf { normalizeDrugSearchText(it) != normalized }
}

fun hasRecommendationSelected(currentInstructions: String, recommendation: String): Boolean {
    val target = normalizeDrugSearchText(recommendation)
    if (target.isEmpty() || currentInstructions.isBlank()) return false
    return currentInstructions
        .split(INSTRUCTION_SPLIT_REGEX)
        .any { normalizeDrugSearchText(it) == target }
}

fun toggleRecommendationInInstructions(currentInstructions: String, recommendation: String): String {
    val cleanRec = recommendation.trim()
    if (cleanRec.isEmpty()) return currentInstructions
    val target = normalizeDrugSearchText(cleanRec)
    val parts = currentInstructions
        .split(INSTRUCTION_SPLIT_REGEX)
        .map { it.trim() }
        .filter { it.isNotEmpty() }
        .toMutableList()

    val existingIndex = parts.indexOfFirst { normalizeDrugSearchText(it) == target }
    if (existingIndex >= 0) {
        parts.removeAt(existingIndex)
    } else {
        parts.add(cleanRec)
    }
    return parts.joinToString(" · ")
}

fun formatPosologyPreview(
    dosage: String,
    frequency: String,
    duration: String,
    instructions: String = "",
): String = listOf(dosage, frequency, duration, instructions)
    .map { it.trim() }
    .filter { it.isNotEmpty() }
    .joinToString(" · ")

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun rememberBringIntoViewOnFocusModifier(delayMs: Long = 180L): Modifier {
    val requester = remember { BringIntoViewRequester() }
    val scope = rememberCoroutineScope()
    return Modifier
        .bringIntoViewRequester(requester)
        .onFocusChanged { focusState ->
            if (focusState.isFocused) {
                scope.launch {
                    delay(delayMs)
                    requester.bringIntoView()
                }
            }
        }
}
