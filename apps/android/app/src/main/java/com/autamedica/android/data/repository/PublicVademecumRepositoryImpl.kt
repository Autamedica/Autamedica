package com.autamedica.android.data.repository

import com.autamedica.android.BuildConfig
import com.autamedica.android.di.IoDispatcher
import com.autamedica.android.domain.model.PublicVademecum
import com.autamedica.android.domain.model.PublishedAdultDose
import com.autamedica.android.domain.model.PublishedIngredient
import com.autamedica.android.domain.model.PublishedInteraction
import com.autamedica.android.domain.model.VademecumSeverityTier
import com.autamedica.android.domain.repository.PublicVademecumRepository
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.async
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import javax.inject.Inject

private const val PUBLISHED = "approved_published"
private const val VALIDATED = "validated"
private const val MONOGRAPH = "validated_monograph"
private const val TRIGGER = "interaction_trigger"
private const val PAGE_SIZE = 500

class PublicVademecumRepositoryImpl @Inject constructor(
    private val supabase: SupabaseClient,
    private val http: OkHttpClient,
    private val json: Json,
    @IoDispatcher private val io: CoroutineDispatcher,
) : PublicVademecumRepository {
    override suspend fun load(): PublicVademecum = withContext(io) {
        val dataset = async {
            val origin = BuildConfig.WEB_API_URL.trimEnd('/')
            val request = Request.Builder().url("$origin/api/v1/vademecum/dataset?format=json").build()
            http.newCall(request).execute().use { response ->
                check(response.isSuccessful)
                json.decodeFromString<InteractionDataset>(checkNotNull(response.body).string())
            }
        }
        val rows = loadPublishedIngredients()
        dataset.await().toCatalog(rows)
    }

    // The public JSON has no dosing. Read only the published projection used by ingredient
    // hubs, including current interaction IDs so a cached dataset cannot restore a held row.
    private suspend fun loadPublishedIngredients(): List<IngredientRow> {
        val rows = mutableListOf<IngredientRow>()
        val columns = Columns.list(
            "id", "inn_es", "inn_en", "dcb_pt", "synonyms", "monograph_status",
            "publication_status", "validation_status", "guardia_adult_dosing", "dosing_source",
            "as_source:vademecum_drug_interactions!drug_a_id(id)",
        )
        while (true) {
            val cursor = rows.lastOrNull()?.id
            val page = supabase.postgrest.from("vademecum_active_ingredients")
                .select(columns) {
                    filter {
                        eq("publication_status", PUBLISHED)
                        eq("validation_status", VALIDATED)
                        isIn("monograph_status", listOf(MONOGRAPH, TRIGGER))
                        eq("as_source.publication_status", PUBLISHED)
                        eq("as_source.validation_status", VALIDATED)
                        if (cursor != null) gt("id", cursor)
                    }
                    order("id", Order.ASCENDING)
                    limit(PAGE_SIZE.toLong())
                }.decodeList<IngredientRow>()
            if (page.isEmpty()) return rows
            check(page.last().id != cursor)
            rows.addAll(page)
            if (page.size < PAGE_SIZE) return rows
        }
    }
}

@Serializable
internal data class IngredientRow(
    val id: String,
    @SerialName("inn_es") val name: String,
    @SerialName("inn_en") val innEn: String,
    @SerialName("dcb_pt") val dcbPt: String?,
    val synonyms: List<String>,
    @SerialName("monograph_status") val monograph: String,
    @SerialName("publication_status") val publication: String,
    @SerialName("validation_status") val validation: String,
    @SerialName("guardia_adult_dosing") val dosing: String?,
    @SerialName("dosing_source") val source: String?,
    @SerialName("as_source") val outgoing: List<InteractionRef>,
) {
    fun isPublished() = publication == PUBLISHED && validation == VALIDATED &&
        (monograph == MONOGRAPH || monograph == TRIGGER) && id.isNotBlank() && name.isNotBlank()

    fun adultDose(): PublishedAdultDose? {
        if (!isPublished() || monograph != MONOGRAPH || source.isNullOrBlank() || dosing.isNullOrBlank()) return null
        if (pending.containsMatchIn(dosing) || !actualAdultDose.containsMatchIn(dosing)) return null
        return PublishedAdultDose(dosing.trim(), source)
    }

    companion object {
        // ACTUAL_ADULT_DOSE_RE in data/clinical-vademecum/scripts/validate_vademecum.py.
        private val actualAdultDose = Regex(
            """\b\d+(?:[.,]\d+)?\s*(?:mcg|µg|μg|ug|mg|g|kg|ml|l|ui|iu|u|meq|mmol|mui|inhalaciones|comprimidos|gotas?|tabletas|unidades)\b""",
            RegexOption.IGNORE_CASE,
        )
        private val pending = Regex(
            """^\s*(?:pendiente|no\s+especificad[oa]|sin\s+datos|n/?a\b|ningun[oa]|não\s+especificad[oa])""",
            RegexOption.IGNORE_CASE,
        )
    }
}

@Serializable
internal data class InteractionRef(val id: String)

@Serializable
internal data class InteractionDataset(
    @SerialName("dataset_status") val status: String,
    @SerialName("total_items") val total: Int,
    val denominator: Denominator,
    val items: List<Item>,
) {
    @Serializable
    data class Denominator(@SerialName("published_interactions_live") val published: Int?)

    @Serializable
    data class Item(
        val id: String,
        @SerialName("drug_a") val drug: InteractionRef,
        val target: Target,
        @SerialName("severity_tier") val severity: String,
        @SerialName("clinical_consequence") val consequence: String,
        @SerialName("action_now") val action: String,
    )

    @Serializable
    data class Target(val type: String, val id: String?, @SerialName("name_es") val name: String?)

    fun toCatalog(rows: List<IngredientRow>): PublicVademecum {
        check(status == "approved_published_only")
        check(items.size == total && items.distinctBy { it.id }.size == total)
        check(denominator.published == null || denominator.published == total)
        val published = rows.filter { it.isPublished() }.associateBy { it.id }
        check(published.isNotEmpty())
        val byIngredient = mutableMapOf<String, MutableList<PublishedInteraction>>()
        for (item in items) {
            val drug = published[item.drug.id] ?: continue
            if (drug.outgoing.none { it.id == item.id }) continue
            val targetDrug = when (item.target.type) {
                "drug" -> published[item.target.id ?: continue] ?: continue
                "family" -> null
                else -> continue
            }
            val target = targetDrug?.name ?: item.target.name
            if (target.isNullOrBlank()) continue
            val interaction = PublishedInteraction(
                id = item.id,
                drug = drug.name,
                target = target,
                severity = VademecumSeverityTier.entries.first { it.wireValue == item.severity },
                consequence = item.consequence,
                action = item.action,
            )
            byIngredient.getOrPut(drug.id) { mutableListOf() }.add(interaction)
            if (targetDrug != null && targetDrug.id != drug.id) {
                byIngredient.getOrPut(targetDrug.id) { mutableListOf() }.add(interaction)
            }
        }
        return PublicVademecum(published.values.map { row ->
            PublishedIngredient(
                id = row.id,
                name = row.name,
                aliases = row.synonyms + listOfNotNull(row.innEn, row.dcbPt),
                isTrigger = row.monograph == TRIGGER,
                dose = row.adultDose(),
                interactions = byIngredient[row.id].orEmpty(),
            )
        })
    }
}
