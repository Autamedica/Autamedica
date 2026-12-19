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
import com.autamedica.android.domain.model.COMMON_MEDICATIONS
import com.autamedica.android.domain.model.VademecumCatalogItem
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
}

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
    )
).distinctBy { normalizeDrugSearchText(it) }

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
        .sortedWith(compareBy<Pair<String, Int>> { it.second }.thenBy { it.first.length }.thenBy { it.first })
        .map { it.first }
        .distinct()
        .take(limit)
        .toList()
}

fun rankCatalogItemsFuzzy(
    query: String,
    items: List<VademecumCatalogItem>,
): List<VademecumCatalogItem> {
    if (query.isBlank() || items.size <= 1) return items
    return items
        .mapIndexed { idx, item ->
            val nameScore = drugFuzzyMatchScore(query, item.displayName)
            val ingScore = item.activeIngredients.minOfOrNull { drugFuzzyMatchScore(query, it) } ?: Int.MAX_VALUE
            Triple(item, minOf(nameScore, ingScore), idx)
        }
        .sortedWith(compareBy<Triple<VademecumCatalogItem, Int, Int>> { it.second }.thenBy { it.third })
        .map { it.first }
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
