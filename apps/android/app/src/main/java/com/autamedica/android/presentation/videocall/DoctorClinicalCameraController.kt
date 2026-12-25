package com.autamedica.android.presentation.videocall

import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.PracticeItem
import com.autamedica.android.domain.model.StudyType

/**
 * Five clinical functions mounted on the right-side vertical camera rail (#1258).
 * Order matches Eduardo's approved 10/10/10 clinical camera model (Figma boards 05A–05F):
 * Guide, Prescription (celeste), Certificate (green), Medical Orders/Exames (violet), Ficha/SOAP (cobalt).
 */
enum class DoctorClinicalRailTool {
    GUIDE,
    PRESCRIPTION,
    CERTIFICATE,
    ORDER,
    FICHA_SOAP,
}

enum class FichaSoapSubTab {
    SUMMARY,
    EVOLUTION_SOAP,
}

data class InCallPrescriptionDraftItem(
    val medicationName: String,
    val dosage: String = "",
    val instructions: String = "",
)

data class InCallPrescriptionDraft(
    val medicationName: String = "",
    val dosage: String = "",
    val diagnosis: String = "",
    val instructions: String = "",
    val items: List<InCallPrescriptionDraftItem> = emptyList(),
    val lastIssuedRef: String? = null,
    val errorMessage: String? = null,
) {
    val hasContent: Boolean
        get() = medicationName.isNotBlank() ||
            dosage.isNotBlank() ||
            diagnosis.isNotBlank() ||
            instructions.isNotBlank() ||
            items.isNotEmpty()
}

data class InCallCertificateDraft(
    val type: CertificateType = CertificateType.REPOSO_LABORAL,
    val daysOfRest: Int = 2,
    val diagnosis: String = "",
    val hideDiagnosis: Boolean = false,
    val lastIssuedRef: String? = null,
    val errorMessage: String? = null,
) {
    val hasContent: Boolean
        get() = diagnosis.isNotBlank()
}

data class InCallOrderDraft(
    val studyType: StudyType = StudyType.LABORATORY,
    val practiceInput: String = "",
    val practices: List<PracticeItem> = emptyList(),
    val diagnosis: String = "",
    val notes: String = "",
    val lastIssuedRef: String? = null,
    val errorMessage: String? = null,
) {
    val hasContent: Boolean
        get() = practiceInput.isNotBlank() ||
            practices.isNotEmpty() ||
            diagnosis.isNotBlank() ||
            notes.isNotBlank()
}

/**
 * Single-panel-at-a-time clinical camera UI state (#1258).
 *
 * Invariants:
 * 1. At most ONE [DoctorClinicalRailTool] is open at any moment ([activeTool]).
 * 2. Switching to another tool closes the previous panel WITHOUT clearing any draft.
 * 3. Whenever an emission/clinical panel other than [DoctorClinicalRailTool.GUIDE] is open,
 *    the clinical guide collapses into a top glass pill ([isGuideCollapsedToPill] == true).
 * 4. Secondary media controls (mic, switch camera, rear torch) remain collapsed behind a single
 *    toggle ([isMediaTrayExpanded]) while red hangup is the sole foreground media action.
 */
data class DoctorClinicalCameraState(
    val activeTool: DoctorClinicalRailTool? = null,
    val fichaSubTab: FichaSoapSubTab = FichaSoapSubTab.SUMMARY,
    val isMediaTrayExpanded: Boolean = false,
    val prescriptionDraft: InCallPrescriptionDraft = InCallPrescriptionDraft(),
    val certificateDraft: InCallCertificateDraft = InCallCertificateDraft(),
    val orderDraft: InCallOrderDraft = InCallOrderDraft(),
) {
    val isAnyClinicalPanelOpen: Boolean
        get() = activeTool != null

    val isGuideCollapsedToPill: Boolean
        get() = activeTool != null && activeTool != DoctorClinicalRailTool.GUIDE

    /**
     * When a clinical panel is open over full-bleed patient video, local PiP stays hidden
     * so the patient's face and expression remain visible and unobstructed.
     */
    val shouldShowLocalSelfPreview: Boolean
        get() = activeTool == null

    fun hasUnsavedDraft(tool: DoctorClinicalRailTool): Boolean = when (tool) {
        DoctorClinicalRailTool.PRESCRIPTION -> prescriptionDraft.hasContent && prescriptionDraft.lastIssuedRef == null
        DoctorClinicalRailTool.CERTIFICATE -> certificateDraft.hasContent && certificateDraft.lastIssuedRef == null
        DoctorClinicalRailTool.ORDER -> orderDraft.hasContent && orderDraft.lastIssuedRef == null
        DoctorClinicalRailTool.GUIDE,
        DoctorClinicalRailTool.FICHA_SOAP -> false
    }
}

object DoctorClinicalCameraReducer {

    fun selectTool(
        state: DoctorClinicalCameraState,
        tool: DoctorClinicalRailTool,
    ): DoctorClinicalCameraState {
        val nextTool = if (state.activeTool == tool) null else tool
        return state.copy(
            activeTool = nextTool,
            isMediaTrayExpanded = false,
        )
    }

    fun openTool(
        state: DoctorClinicalCameraState,
        tool: DoctorClinicalRailTool,
    ): DoctorClinicalCameraState = state.copy(
        activeTool = tool,
        isMediaTrayExpanded = false,
    )

    fun closeActiveTool(state: DoctorClinicalCameraState): DoctorClinicalCameraState =
        state.copy(activeTool = null)

    fun toggleMediaTray(state: DoctorClinicalCameraState): DoctorClinicalCameraState =
        state.copy(isMediaTrayExpanded = !state.isMediaTrayExpanded)

    fun collapseMediaTray(state: DoctorClinicalCameraState): DoctorClinicalCameraState =
        state.copy(isMediaTrayExpanded = false)

    fun selectFichaSubTab(
        state: DoctorClinicalCameraState,
        tab: FichaSoapSubTab,
    ): DoctorClinicalCameraState = state.copy(fichaSubTab = tab)

    fun addPrescriptionDraftItem(state: DoctorClinicalCameraState): DoctorClinicalCameraState {
        val draft = state.prescriptionDraft
        val med = draft.medicationName.trim()
        if (med.isEmpty()) return state
        val item = InCallPrescriptionDraftItem(
            medicationName = med,
            dosage = draft.dosage.trim(),
            instructions = draft.instructions.trim(),
        )
        return state.copy(
            prescriptionDraft = draft.copy(
                medicationName = "",
                dosage = "",
                instructions = "",
                items = draft.items + item,
                errorMessage = null,
            ),
        )
    }

    fun removePrescriptionDraftItem(
        state: DoctorClinicalCameraState,
        index: Int,
    ): DoctorClinicalCameraState {
        val draft = state.prescriptionDraft
        if (index !in draft.items.indices) return state
        return state.copy(
            prescriptionDraft = draft.copy(
                items = draft.items.filterIndexed { i, _ -> i != index },
            ),
        )
    }

    fun addOrderPractice(state: DoctorClinicalCameraState): DoctorClinicalCameraState {
        val draft = state.orderDraft
        val cleanName = draft.practiceInput.trim()
        if (cleanName.isEmpty()) return state
        val alreadyExists = draft.practices.any { it.name.equals(cleanName, ignoreCase = true) }
        if (alreadyExists) {
            return state.copy(orderDraft = draft.copy(practiceInput = ""))
        }
        return state.copy(
            orderDraft = draft.copy(
                practiceInput = "",
                practices = draft.practices + PracticeItem(name = cleanName),
                errorMessage = null,
            ),
        )
    }

    fun removeOrderPractice(
        state: DoctorClinicalCameraState,
        index: Int,
    ): DoctorClinicalCameraState {
        val draft = state.orderDraft
        if (index !in draft.practices.indices) return state
        return state.copy(
            orderDraft = draft.copy(
                practices = draft.practices.filterIndexed { i, _ -> i != index },
            ),
        )
    }
}
