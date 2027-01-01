package com.autamedica.android.domain.model

/** One snapshot for the search results, the coverage counts and the reference text. */
class PublicVademecum(ingredients: List<PublishedIngredient>) {
    private val entries = ingredients.sortedBy { it.searchNames.first() }

    val totalIngredients = entries.count { !it.isTrigger }
    val withDose = entries.count { !it.isTrigger && it.dose != null }
    val withoutDose = totalIngredients - withDose
    val triggers = entries.size - totalIngredients

    fun search(query: String): List<PublishedIngredient> {
        val term = PatientSearchNormalizer.normalizeText(query)
        if (term.isEmpty()) return entries
        return entries.filter { entry -> entry.searchNames.any { term in it } }
            .sortedBy { entry ->
                when {
                    term in entry.searchNames -> 0
                    entry.searchNames.any { it.startsWith(term) } -> 1
                    else -> 2
                }
            }
    }
}

class PublishedIngredient(
    val id: String,
    val name: String,
    aliases: List<String>,
    val isTrigger: Boolean,
    val dose: PublishedAdultDose?,
    val interactions: List<PublishedInteraction>,
) {
    internal val searchNames = (listOf(name) + aliases).map(PatientSearchNormalizer::normalizeText)
}

data class PublishedAdultDose(val text: String, val source: String)

data class PublishedInteraction(
    val id: String,
    val drug: String,
    val target: String,
    val severity: VademecumSeverityTier,
    val consequence: String,
    val action: String,
)
