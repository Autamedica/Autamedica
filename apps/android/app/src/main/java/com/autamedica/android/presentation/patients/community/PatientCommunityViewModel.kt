package com.autamedica.android.presentation.patients.community

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.presentation.common.UiErrorMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import javax.inject.Inject

data class CommunityPost(
    val id: String,
    val title: String,
    val content: String,
    val author: String,
    val likeCount: Int,
)

data class CommunityGroup(
    val id: String,
    val name: String,
    val memberCount: Int,
)

data class PatientCommunityState(
    val posts: List<CommunityPost> = emptyList(),
    val groups: List<CommunityGroup> = emptyList(),
    val showComposer: Boolean = false,
    val selectedGroupId: String? = null,
    val composerGroupId: String? = null,
    val isLoading: Boolean = false,
    val isSubmitting: Boolean = false,
    val error: String? = null,
)

@HiltViewModel
class PatientCommunityViewModel @Inject constructor(
    private val supabase: SupabaseClient,
) : ViewModel() {

    private val _state = MutableStateFlow(PatientCommunityState())
    val state: StateFlow<PatientCommunityState> = _state.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        if (_state.value.isLoading) return
        _state.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            runCatching {
                val groups = supabase.postgrest.from("community_groups")
                    .select(Columns.list("id", "name", "member_count")) {
                        order("member_count", Order.DESCENDING)
                        limit(100)
                    }
                    .decodeList<CommunityGroupRow>()
                    .map { CommunityGroup(it.id, it.name, it.memberCount) }

                _state.update { it.copy(groups = groups) }
                loadPosts(_state.value.selectedGroupId)
            }.onFailure { error ->
                _state.update {
                    it.copy(
                        isLoading = false,
                        error = UiErrorMapper.map(error, "No se pudo cargar la comunidad"),
                    )
                }
            }
        }
    }

    private suspend fun loadPosts(groupId: String?) {
        val rows = supabase.postgrest.from("community_posts")
            .select(Columns.list(
                "id", "title", "content", "author_display_name",
                "is_anonymous", "reaction_count", "moderation_status",
            )) {
                filter {
                    eq("moderation_status", "approved")
                    if (!groupId.isNullOrBlank()) eq("group_id", groupId)
                }
                order("created_at", Order.DESCENDING)
                limit(40)
            }
            .decodeList<CommunityPostRow>()

        _state.update {
            it.copy(
                posts = rows.map { row ->
                    CommunityPost(
                        id = row.id,
                        title = row.title?.takeIf(String::isNotBlank) ?: "Publicación",
                        content = row.content,
                        author = if (row.isAnonymous) "Anónimo"
                            else row.authorDisplayName?.takeIf(String::isNotBlank) ?: "Paciente",
                        likeCount = row.reactionCount,
                    )
                },
                isLoading = false,
                error = null,
            )
        }
    }

    fun setShowComposer(show: Boolean) {
        val groupId = _state.value.selectedGroupId ?: _state.value.groups.firstOrNull()?.id
        _state.update {
            it.copy(
                showComposer = show && !groupId.isNullOrBlank(),
                composerGroupId = if (show) groupId else null,
                error = if (show && groupId.isNullOrBlank()) {
                    "No hay grupos disponibles para publicar."
                } else null,
            )
        }
    }

    fun selectGroup(groupId: String?) {
        _state.update { it.copy(selectedGroupId = groupId, isLoading = true, error = null) }
        viewModelScope.launch {
            runCatching { loadPosts(groupId) }
                .onFailure { error ->
                    _state.update {
                        it.copy(
                            isLoading = false,
                            error = UiErrorMapper.map(error, "No se pudieron cargar las publicaciones"),
                        )
                    }
                }
        }
    }

    fun addPost(title: String, content: String) {
        val state = _state.value
        val groupId = state.composerGroupId
        if (state.isSubmitting || groupId.isNullOrBlank() || content.isBlank()) return

        _state.update { it.copy(isSubmitting = true, error = null) }
        viewModelScope.launch {
            runCatching {
                val userId = supabase.auth.currentSessionOrNull()?.user?.id
                    ?: throw IllegalStateException("Iniciá sesión para publicar")
                val patientId = supabase.postgrest.from("patients")
                    .select(Columns.list("id")) {
                        filter {
                            eq("user_id", userId)
                            eq("active", true)
                        }
                        limit(1)
                    }
                    .decodeList<CommunityPatientRow>()
                    .firstOrNull()?.id
                    ?: throw IllegalStateException("No se encontró un perfil de paciente activo")

                val memberships = supabase.postgrest.from("group_memberships")
                    .select(Columns.list("id")) {
                        filter {
                            eq("group_id", groupId)
                            eq("patient_id", patientId)
                            eq("status", "active")
                        }
                        limit(1)
                    }
                    .decodeList<CommunityIdRow>()

                if (memberships.isEmpty()) {
                    supabase.postgrest.from("group_memberships").insert(
                        CommunityMembershipInsert(groupId = groupId, patientId = patientId),
                    )
                }

                val profile = supabase.postgrest.from("profiles")
                    .select(Columns.list("first_name", "last_name")) {
                        filter { eq("user_id", userId) }
                        limit(1)
                    }
                    .decodeList<CommunityProfileRow>()
                    .firstOrNull()
                val displayName = listOfNotNull(
                    profile?.firstName?.takeIf(String::isNotBlank),
                    profile?.lastName?.takeIf(String::isNotBlank),
                ).joinToString(" ").ifBlank { "Paciente" }

                supabase.postgrest.from("community_posts").insert(
                    CommunityPostInsert(
                        groupId = groupId,
                        authorId = patientId,
                        authorDisplayName = displayName,
                        title = title.trim().takeIf(String::isNotBlank),
                        content = content.trim(),
                    ),
                )
                loadPosts(_state.value.selectedGroupId)
                _state.update { it.copy(showComposer = false, composerGroupId = null) }
            }.onFailure { error ->
                _state.update {
                    it.copy(error = UiErrorMapper.map(error, "No se pudo guardar la publicación"))
                }
            }
            _state.update { it.copy(isSubmitting = false) }
        }
    }
}

@Serializable
private data class CommunityGroupRow(
    val id: String,
    val name: String,
    @SerialName("member_count") val memberCount: Int = 0,
)

@Serializable
private data class CommunityPostRow(
    val id: String,
    val title: String? = null,
    val content: String,
    @SerialName("author_display_name") val authorDisplayName: String? = null,
    @SerialName("is_anonymous") val isAnonymous: Boolean = false,
    @SerialName("reaction_count") val reactionCount: Int = 0,
    @SerialName("moderation_status") val moderationStatus: String,
)

@Serializable
private data class CommunityPatientRow(val id: String)

@Serializable
private data class CommunityIdRow(val id: String)

@Serializable
private data class CommunityProfileRow(
    @SerialName("first_name") val firstName: String? = null,
    @SerialName("last_name") val lastName: String? = null,
)

@Serializable
private data class CommunityMembershipInsert(
    @SerialName("group_id") val groupId: String,
    @SerialName("patient_id") val patientId: String,
    val status: String = "active",
    val role: String = "member",
)

@Serializable
private data class CommunityPostInsert(
    @SerialName("group_id") val groupId: String,
    @SerialName("author_id") val authorId: String,
    @SerialName("author_display_name") val authorDisplayName: String,
    val title: String?,
    val content: String,
    @SerialName("is_anonymous") val isAnonymous: Boolean = false,
    val tags: List<String> = emptyList(),
    @SerialName("moderation_status") val moderationStatus: String = "approved",
)
