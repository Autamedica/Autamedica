package com.autamedica.android.presentation.doctors.prescriptions

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalDrugSheet
import com.autamedica.android.domain.model.ClinicalInteractionStatus
import com.autamedica.android.domain.model.ClinicalSeverity
import com.autamedica.android.domain.model.ClinicalSheetStatus
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.model.canAddClinicalMedication
import com.autamedica.android.domain.model.hasCompleteClinicalRegimenAssessment
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
fun ClinicalVademecumSection(
    state: ClinicalVademecumUiState,
    onQueryChanged: (String) -> Unit,
    onSearch: () -> Unit,
    onSelectItem: (VademecumCatalogItem) -> Unit,
    onLoadMore: () -> Unit,
    onAddSelected: (VademecumCatalogItem) -> Unit,
    modifier: Modifier = Modifier,
) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Card,
        colors = CardDefaults.cardColors(containerColor = AutamedicaTokens.Colors.Surface),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                VividFunctionIconBadge(
                    icon = Icons.Outlined.Medication,
                    containerColor = AutamedicaTokens.Colors.RxVivid,
                    size = 34.dp,
                    iconSize = 18.dp,
                    cornerRadius = AutamedicaTokens.Radius.Sm,
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.rx_vademecum_title),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = stringResource(R.string.rx_vademecum_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = state.query,
                    onValueChange = onQueryChanged,
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    label = { Text(stringResource(R.string.rx_vademecum_search_label)) },
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = AutamedicaTokens.Colors.RxVivid,
                        unfocusedBorderColor = AutamedicaTokens.Colors.BorderStrong,
                        focusedLabelColor = AutamedicaTokens.Colors.RxText,
                        unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                    ),
                )
                Button(
                    onClick = onSearch,
                    enabled = state.query.isNotBlank() && !state.isSearching,
                    contentPadding = ButtonDefaults.ContentPadding,
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.BrandCeleste,
                        contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                    ),
                ) {
                    if (state.isSearching) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            color = AutamedicaTokens.Colors.OnBrandCeleste,
                            strokeWidth = 2.dp,
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Default.Search,
                            contentDescription = stringResource(R.string.rx_vademecum_search_cd),
                        )
                    }
                }
            }

            state.searchMessage?.let { message ->
                ClinicalStatusBanner(
                    message = message,
                    severity = ClinicalSeverity.MODERATE,
                    isError = state.sheetStatus == ClinicalSheetStatus.QUERY_ERROR,
                )
            }

            state.searchResults.forEach { item ->
                OutlinedButton(
                    onClick = { onSelectItem(item) },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(
                        width = if (state.selectedItem?.medicationId == item.medicationId) {
                            AutamedicaTokens.Sizing.BorderInteractive
                        } else {
                            AutamedicaTokens.Sizing.BorderHairline
                        },
                        color = if (state.selectedItem?.medicationId == item.medicationId) {
                            AutamedicaTokens.Colors.RxVivid
                        } else {
                            AutamedicaTokens.Colors.Border
                        },
                    ),
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.Start,
                    ) {
                        Text(
                            text = item.displayName,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            fontWeight = FontWeight.SemiBold,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        val subtitle = listOfNotNull(
                            item.activeIngredients.takeIf { it.isNotEmpty() }?.joinToString(" + "),
                            item.strengthText,
                            item.dosageForm,
                        ).joinToString(" · ")
                        if (subtitle.isNotBlank()) {
                            Text(
                                text = subtitle,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                }
            }

            if (state.hasMoreResults) {
                OutlinedButton(
                    onClick = onLoadMore,
                    enabled = !state.isSearching,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(stringResource(R.string.rx_vademecum_load_more))
                }
            }

            state.selectedItem?.let { selected ->
                HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                SelectedClinicalDrug(
                    item = selected,
                    sheet = state.clinicalSheet,
                    sheetStatus = state.sheetStatus,
                    isLoadingSheet = state.isLoadingSheet,
                    evaluation = state.evaluation,
                    isEvaluating = state.isEvaluating,
                    evaluationMessage = state.evaluationMessage,
                    patientIdForEvaluation = state.patientIdForEvaluation,
                    onAdd = { onAddSelected(selected) },
                )
            }
        }
    }
}

@Composable
private fun SelectedClinicalDrug(
    item: VademecumCatalogItem,
    sheet: ClinicalDrugSheet?,
    sheetStatus: ClinicalSheetStatus,
    isLoadingSheet: Boolean,
    evaluation: com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse?,
    isEvaluating: Boolean,
    evaluationMessage: String?,
    patientIdForEvaluation: String?,
    onAdd: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            text = item.displayName,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = AutamedicaTokens.Colors.TextPrimary,
        )
        val subtitle = listOfNotNull(
            item.activeIngredients.takeIf { it.isNotEmpty() }?.joinToString(" + "),
            item.strengthText,
            item.dosageForm,
        ).joinToString(" · ")
        if (subtitle.isNotBlank()) {
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = AutamedicaTokens.Colors.TextSecondary)
        }

        if (isLoadingSheet) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.rx_vademecum_loading_sheet), style = MaterialTheme.typography.bodySmall)
            }
        } else if (sheetStatus != ClinicalSheetStatus.AVAILABLE || sheet == null) {
            val message = when (sheetStatus) {
                ClinicalSheetStatus.NOT_EVALUATED -> stringResource(R.string.rx_vademecum_sheet_not_evaluated)
                ClinicalSheetStatus.INSUFFICIENT_DATA -> stringResource(R.string.rx_vademecum_sheet_insufficient)
                ClinicalSheetStatus.QUERY_ERROR -> stringResource(R.string.rx_vademecum_sheet_query_error)
                ClinicalSheetStatus.NOT_FOUND -> stringResource(R.string.rx_vademecum_sheet_not_found)
                ClinicalSheetStatus.AVAILABLE -> stringResource(R.string.rx_vademecum_sheet_empty)
            }
            ClinicalStatusBanner(
                message = message,
                severity = ClinicalSeverity.MODERATE,
                isError = true,
            )
        } else {
            ClinicalSheetContent(sheet)
            SafetyAssessmentContent(
                evaluation = evaluation,
                isEvaluating = isEvaluating,
                evaluationMessage = evaluationMessage,
                patientIdForEvaluation = patientIdForEvaluation,
                candidateMedicationId = item.medicationId,
            )
            val canAddToPrescription = canAddClinicalMedication(
                sheetStatus = sheetStatus,
                clinicalSheet = sheet,
                isEvaluating = isEvaluating,
                evaluation = evaluation,
                evaluationMessage = evaluationMessage,
                expectedPatientId = patientIdForEvaluation,
                expectedMedicationId = item.medicationId,
            )
            if (sheet.evidenceTrace?.validationStatus != "APPROVED_FOR_PUBLICATION") {
                ClinicalStatusBanner(
                    message = stringResource(R.string.rx_vademecum_pending_approval),
                    severity = ClinicalSeverity.HIGH,
                    isError = true,
                )
            }
            Button(
                onClick = onAdd,
                modifier = Modifier.fillMaxWidth(),
                enabled = canAddToPrescription,
                shape = AutamedicaTokens.Shapes.Pill,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                ),
            ) {
                Text(stringResource(R.string.rx_vademecum_use_medication))
            }
        }
    }
}

@Composable
private fun ClinicalSheetContent(sheet: ClinicalDrugSheet) {
    sheet.populationNote?.takeIf { it.isNotBlank() }?.let {
        Text(it, style = MaterialTheme.typography.bodySmall, color = AutamedicaTokens.Colors.TextSecondary)
    }
    ClinicalListSection(stringResource(R.string.rx_vademecum_indications), sheet.indications)

    sheet.posology?.let { posology ->
        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
            ClinicalSectionTitle(stringResource(R.string.rx_vademecum_posology, sheet.populationScope))
            posology.startingDose?.takeIf { it.isNotBlank() }?.let {
                ClinicalLabelValue(stringResource(R.string.rx_vademecum_dose_start), it)
            }
            posology.maintenanceDose?.takeIf { it.isNotBlank() }?.let {
                ClinicalLabelValue(stringResource(R.string.rx_vademecum_dose_maintenance), it)
            }
            posology.maximumDose?.takeIf { it.isNotBlank() }?.let {
                ClinicalLabelValue(stringResource(R.string.rx_vademecum_dose_max), it)
            }
            ClinicalListSection(null, posology.adjustmentsAndNotes)
        }
    }
    ClinicalListSection(stringResource(R.string.rx_vademecum_contraindications), sheet.contraindications, AutamedicaTokens.Colors.DangerVivid)
    ClinicalListSection(stringResource(R.string.rx_vademecum_precautions), sheet.precautions)
}

@Composable
private fun SafetyAssessmentContent(
    evaluation: com.autamedica.android.domain.model.EvaluateClinicalCandidateResponse?,
    isEvaluating: Boolean,
    evaluationMessage: String?,
    patientIdForEvaluation: String?,
    candidateMedicationId: String,
) {
    HorizontalDivider(color = AutamedicaTokens.Colors.Border)
    ClinicalSectionTitle(stringResource(R.string.rx_vademecum_safety_title))
    if (isEvaluating) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
            Spacer(Modifier.width(8.dp))
            Text(stringResource(R.string.rx_vademecum_evaluating), style = MaterialTheme.typography.bodySmall)
        }
        return
    }

    if (evaluationMessage != null) {
        ClinicalStatusBanner(
            message = evaluationMessage,
            severity = ClinicalSeverity.MODERATE,
            isError = true,
        )
        return
    }

    if (evaluation == null) {
        ClinicalStatusBanner(
            message = stringResource(R.string.rx_vademecum_not_evaluated_null),
            severity = ClinicalSeverity.MODERATE,
            isError = true,
        )
        return
    }

    when (evaluation.evaluationStatus) {
        ClinicalInteractionStatus.INTERACTION_DETECTED -> {
            evaluation.interactions
                .filter { it.status == ClinicalInteractionStatus.INTERACTION_DETECTED }
                .forEach { interaction ->
                    val level = interaction.severity
                    val severityLabel = stringResource(clinicalSeverityLabelRes(level))
                    val riskText = interaction.clinicalRisk
                        ?.takeIf(String::isNotBlank)
                        ?.let { stringResource(R.string.rx_vademecum_risk_prefix, it) }
                    val actionText = interaction.recommendedAction
                        ?.takeIf(String::isNotBlank)
                        ?.let { stringResource(R.string.rx_vademecum_action_prefix, it) }
                    ClinicalStatusBanner(
                        message = listOfNotNull(severityLabel, riskText, actionText).joinToString("\n"),
                        severity = level,
                        isError = level == ClinicalSeverity.HIGH || level == ClinicalSeverity.CONTRAINDICATED,
                    )
                }
            ClinicalStatusBanner(
                message = stringResource(R.string.rx_vademecum_blocked_interaction),
                severity = ClinicalSeverity.HIGH,
                isError = true,
            )
        }
        ClinicalInteractionStatus.NO_KNOWN_INTERACTION_IN_SOURCE -> {
            val fullRegimenWasEvaluated = hasCompleteClinicalRegimenAssessment(
                evaluation = evaluation,
                expectedPatientId = patientIdForEvaluation,
                expectedMedicationId = candidateMedicationId,
            )
            ClinicalStatusBanner(
                message = stringResource(
                    if (fullRegimenWasEvaluated) {
                        R.string.rx_vademecum_no_known_interaction
                    } else {
                        R.string.rx_vademecum_incomplete_regimen
                    },
                ),
                severity = if (fullRegimenWasEvaluated) ClinicalSeverity.LOW else ClinicalSeverity.HIGH,
                isError = !fullRegimenWasEvaluated,
            )
        }
        ClinicalInteractionStatus.NOT_EVALUATED -> ClinicalStatusBanner(
            stringResource(R.string.rx_vademecum_not_evaluated),
            ClinicalSeverity.MODERATE,
            isError = true,
        )
        ClinicalInteractionStatus.INSUFFICIENT_PATIENT_DATA -> ClinicalStatusBanner(
            stringResource(R.string.rx_vademecum_insufficient_data),
            ClinicalSeverity.MODERATE,
            isError = true,
        )
        ClinicalInteractionStatus.QUERY_ERROR -> ClinicalStatusBanner(
            stringResource(R.string.rx_vademecum_query_error),
            ClinicalSeverity.HIGH,
            isError = true,
        )
    }
}

@Composable
private fun ClinicalListSection(
    title: String?,
    values: List<String>,
    titleColor: Color = AutamedicaTokens.Colors.TextSecondary,
) {
    if (values.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (title != null) ClinicalSectionTitle(title, titleColor)
        values.forEach { value ->
            Text(
                text = "• $value",
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
        }
    }
}

@Composable
private fun ClinicalLabelValue(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = AutamedicaTokens.Colors.TextSecondary)
        Text(
            value,
            style = MaterialTheme.typography.bodySmall,
            color = AutamedicaTokens.Colors.TextPrimary,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun ClinicalSectionTitle(
    title: String,
    color: Color = AutamedicaTokens.Colors.TextSecondary,
) {
    Text(
        text = title,
        style = MaterialTheme.typography.labelSmall,
        fontWeight = FontWeight.Bold,
        color = color,
    )
}

@Composable
private fun ClinicalStatusBanner(
    message: String,
    severity: ClinicalSeverity,
    isError: Boolean,
) {
    val tint = when {
        isError -> AutamedicaTokens.Colors.DangerVivid
        severity == ClinicalSeverity.LOW -> AutamedicaTokens.Colors.CertificateVivid
        severity == ClinicalSeverity.MODERATE -> AutamedicaTokens.Colors.RxVivid
        else -> AutamedicaTokens.Colors.DangerVivid
    }
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Tag,
        color = tint.copy(alpha = 0.08f),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, tint.copy(alpha = 0.35f)),
    ) {
        Row(
            modifier = Modifier.padding(10.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = Icons.Default.Warning,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
        }
    }
}
