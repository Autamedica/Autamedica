package com.autamedica.android.presentation.videocall.components

import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuModalBottomSheet
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.util.Locale
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

data class SoapEvolutionData(
    val subjective: String = "",
    val objective: String = "",
    val assessment: String = "",
    val plan: String = "",
    val cie10Code: String = "",
    val cie10Description: String = "",
)

data class Cie10Diagnosis(
    val code: String,
    val description: String,
)

val COMMON_CIE10_DIAGNOSES = listOf(
    Cie10Diagnosis("I10", "Hipertensión esencial"),
    Cie10Diagnosis("J00", "Rinofaringitis aguda"),
    Cie10Diagnosis("E11", "Diabetes mellitus tipo 2"),
    Cie10Diagnosis("G43", "Migraña"),
    Cie10Diagnosis("F41.1", "Trastorno de ansiedad generalizada"),
    Cie10Diagnosis("K21", "ERGE"),
    Cie10Diagnosis("J02.9", "Faringitis aguda, no especificada"),
    Cie10Diagnosis("J06.9", "Infección aguda de las vías respiratorias superiores"),
    Cie10Diagnosis("M54.5", "Lumbago no especificado"),
    Cie10Diagnosis("R51", "Cefalea"),
    Cie10Diagnosis("K29.7", "Gastritis, no especificada"),
    Cie10Diagnosis("B34.9", "Infección viral, no especificada"),
    Cie10Diagnosis("N39.0", "Infección de vías urinarias"),
    Cie10Diagnosis("E78.5", "Hiperlipidemia no especificada"),
    Cie10Diagnosis("J45", "Asma no especificada"),
    Cie10Diagnosis("R05", "Tos"),
    Cie10Diagnosis("R50.9", "Fiebre no especificada"),
    Cie10Diagnosis("A09", "Gastroenteritis y colitis infecciosa"),
    Cie10Diagnosis("L30.9", "Dermatitis no especificada"),
    Cie10Diagnosis("T78.4", "Alergia no especificada"),
)

private val COMMON_CID10_DIAGNOSES_PT = listOf(
    Cie10Diagnosis("I10", "Hipertensão essencial"),
    Cie10Diagnosis("J00", "Nasofaringite aguda"),
    Cie10Diagnosis("E11", "Diabetes mellitus tipo 2"),
    Cie10Diagnosis("G43", "Enxaqueca"),
    Cie10Diagnosis("F41.1", "Transtorno de ansiedade generalizada"),
    Cie10Diagnosis("K21", "DRGE"),
    Cie10Diagnosis("J02.9", "Faringite aguda não especificada"),
    Cie10Diagnosis("J06.9", "Infecção aguda das vias aéreas superiores"),
    Cie10Diagnosis("M54.5", "Dor lombar baixa"),
    Cie10Diagnosis("R51", "Cefaleia"),
    Cie10Diagnosis("K29.7", "Gastrite não especificada"),
    Cie10Diagnosis("B34.9", "Infecção viral não especificada"),
    Cie10Diagnosis("N39.0", "Infecção do trato urinário"),
    Cie10Diagnosis("E78.5", "Hiperlipidemia não especificada"),
    Cie10Diagnosis("J45", "Asma não especificada"),
    Cie10Diagnosis("R05", "Tosse"),
    Cie10Diagnosis("R50.9", "Febre não especificada"),
    Cie10Diagnosis("A09", "Gastroenterite e colite infecciosas"),
    Cie10Diagnosis("L30.9", "Dermatite não especificada"),
    Cie10Diagnosis("T78.4", "Alergia não especificada"),
)

internal fun localizedCommonCie10Diagnoses(
    locale: Locale = Locale.getDefault(),
): List<Cie10Diagnosis> =
    if (locale.language.equals("pt", ignoreCase = true)) {
        COMMON_CID10_DIAGNOSES_PT
    } else {
        COMMON_CIE10_DIAGNOSES
    }

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SoapEvolutionSheet(
    soapData: SoapEvolutionData,
    isSaving: Boolean,
    isSaved: Boolean,
    errorMessage: String? = null,
    onSoapDataChange: (SoapEvolutionData) -> Unit,
    onSaveAndFinish: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var cie10SearchQuery by remember { mutableStateOf("") }
    val activeLocale = LocalConfiguration.current.locales.get(0) ?: Locale.getDefault()
    val commonDiagnoses = remember(activeLocale) { localizedCommonCie10Diagnoses(activeLocale) }

    val filteredDiagnoses = remember(cie10SearchQuery, commonDiagnoses) {
        if (cie10SearchQuery.isBlank()) {
            commonDiagnoses.take(8)
        } else {
            commonDiagnoses.filter {
                it.code.contains(cie10SearchQuery, ignoreCase = true) ||
                    it.description.contains(cie10SearchQuery, ignoreCase = true)
            }
        }
    }

    AuModalBottomSheet(
        onDismissRequest = {
            if (!isSaving) onDismiss()
        },
        sheetState = sheetState,
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.92f)
                .navigationBarsPadding()
                .padding(horizontal = AutamedicaTokens.Spacing.Lg)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    Surface(
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        color = AutamedicaTokens.Colors.RxSurface,
                        modifier = Modifier.size(42.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = Icons.Outlined.Assignment,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.SkyAction,
                                modifier = Modifier.size(24.dp),
                            )
                        }
                    }
                    Column {
                        Text(
                            text = stringResource(R.string.videocall_soap_title),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        Text(
                            text = stringResource(R.string.videocall_soap_subtitle),
                            style = MaterialTheme.typography.bodySmall,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                }

                IconButton(
                    onClick = onDismiss,
                    enabled = !isSaving,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.MinTouchTarget),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Close,
                        contentDescription = stringResource(R.string.videocall_close),
                        tint = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }

            // Error banner if any
            if (!errorMessage.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = AutamedicaTokens.Colors.DangerSurface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DangerBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.ErrorOutline,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.DangerText,
                            modifier = Modifier.size(20.dp),
                        )
                        Text(
                            text = errorMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = AutamedicaTokens.Colors.DangerText,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }

            // SECTION S: Subjetivo
            SoapSectionCard(
                letter = "S",
                title = stringResource(R.string.videocall_soap_s_title),
                subtitle = stringResource(R.string.videocall_soap_s_subtitle),
                value = soapData.subjective,
                onValueChange = { onSoapDataChange(soapData.copy(subjective = it)) },
                placeholder = stringResource(R.string.videocall_soap_s_placeholder),
            )

            // SECTION O: Objetivo
            SoapSectionCard(
                letter = "O",
                title = stringResource(R.string.videocall_soap_o_title),
                subtitle = stringResource(R.string.videocall_soap_o_subtitle),
                value = soapData.objective,
                onValueChange = { onSoapDataChange(soapData.copy(objective = it)) },
                placeholder = stringResource(R.string.videocall_soap_o_placeholder),
            )

            // SECTION A: Apreciación / Diagnóstico con CIE-10
            Surface(
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                color = AutamedicaTokens.Colors.Background,
                border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = AutamedicaTokens.Colors.SkyAction,
                            modifier = Modifier.size(24.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = "A",
                                    color = AutamedicaTokens.Colors.OnSkyAction,
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                        Column {
                            Text(
                                text = stringResource(R.string.videocall_soap_a_title),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                            Text(
                                text = stringResource(R.string.videocall_soap_a_subtitle),
                                style = MaterialTheme.typography.bodySmall,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                    }

                    // Clinical Assessment Text
                    OutlinedTextField(
                        value = soapData.assessment,
                        onValueChange = { onSoapDataChange(soapData.copy(assessment = it)) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(90.dp),
                        placeholder = {
                            Text(
                                text = stringResource(R.string.videocall_soap_a_placeholder),
                                style = MaterialTheme.typography.bodySmall,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                            unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                            focusedContainerColor = AutamedicaTokens.Colors.Surface,
                            unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                            focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                            unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                        ),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    )

                    // CIE-10 Selector Section
                    Text(
                        text = stringResource(R.string.videocall_soap_cie10_label),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )

                    // Search field for CIE-10
                    OutlinedTextField(
                        value = cie10SearchQuery,
                        onValueChange = { cie10SearchQuery = it },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = {
                            Text(
                                text = stringResource(R.string.videocall_soap_cie10_search_placeholder),
                                style = MaterialTheme.typography.bodySmall,
                                color = AutamedicaTokens.Colors.TextMuted,
                            )
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Search,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextMuted,
                            )
                        },
                        trailingIcon = {
                            if (cie10SearchQuery.isNotEmpty()) {
                                IconButton(onClick = { cie10SearchQuery = "" }) {
                                    Icon(
                                        imageVector = Icons.Rounded.Close,
                                        contentDescription = stringResource(R.string.videocall_soap_clear_search),
                                        tint = AutamedicaTokens.Colors.TextMuted,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                            unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                            focusedContainerColor = AutamedicaTokens.Colors.Surface,
                            unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                            focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                            unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                        ),
                        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                        singleLine = true,
                    )

                    // Quick select common chips / suggestions
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        filteredDiagnoses.forEach { diag ->
                            val isSelected = soapData.cie10Code.equals(diag.code, ignoreCase = true)
                            Surface(
                                shape = RoundedCornerShape(AutamedicaTokens.Radius.Sm),
                                color = if (isSelected) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.Surface,
                                border = BorderStroke(
                                    AutamedicaTokens.Sizing.BorderHairline,
                                    if (isSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Border,
                                ),
                                modifier = Modifier.clickable {
                                    onSoapDataChange(
                                        soapData.copy(
                                            cie10Code = diag.code,
                                            cie10Description = diag.description,
                                        ),
                                    )
                                    cie10SearchQuery = ""
                                },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xs),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                                ) {
                                    Text(
                                        text = diag.code,
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = if (isSelected) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextPrimary,
                                    )
                                    Text(
                                        text = diag.description,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (isSelected) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.TextSecondary,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                    }

                    // Editable Fields for Custom CIE-10 Code & Description
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        OutlinedTextField(
                            value = soapData.cie10Code,
                            onValueChange = { onSoapDataChange(soapData.copy(cie10Code = it.uppercase())) },
                            modifier = Modifier.weight(0.35f),
                            label = { Text(stringResource(R.string.soap_cie10_code_label)) },
                            placeholder = { Text("I10") },
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                                unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                                focusedContainerColor = AutamedicaTokens.Colors.Surface,
                                unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                                focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                                unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                            ),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            singleLine = true,
                        )

                        OutlinedTextField(
                            value = soapData.cie10Description,
                            onValueChange = { onSoapDataChange(soapData.copy(cie10Description = it)) },
                            modifier = Modifier.weight(0.65f),
                            label = { Text(stringResource(R.string.videocall_soap_desc_label)) },
                            placeholder = { Text(stringResource(R.string.videocall_soap_desc_placeholder)) },
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                                unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                                focusedContainerColor = AutamedicaTokens.Colors.Surface,
                                unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                                focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                                unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                            ),
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            singleLine = true,
                        )
                    }
                }
            }

            // SECTION P: Plan
            SoapSectionCard(
                letter = "P",
                title = stringResource(R.string.videocall_soap_p_title),
                subtitle = stringResource(R.string.videocall_soap_p_subtitle),
                value = soapData.plan,
                onValueChange = { onSoapDataChange(soapData.copy(plan = it)) },
                placeholder = stringResource(R.string.videocall_soap_p_placeholder),
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))

            // Action Buttons
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = AutamedicaTokens.Spacing.Lg),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedButton(
                    onClick = onDismiss,
                    enabled = !isSaving,
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.BorderInteractive),
                    modifier = Modifier
                        .weight(0.35f)
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Text(
                        text = stringResource(R.string.videocall_soap_exit),
                        color = AutamedicaTokens.Colors.TextSecondary,
                        style = MaterialTheme.typography.labelMedium,
                    )
                }

                Button(
                    onClick = onSaveAndFinish,
                    enabled = !isSaving,
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.SkyAction,
                        contentColor = AutamedicaTokens.Colors.OnSkyAction,
                    ),
                    modifier = Modifier
                        .weight(0.65f)
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    if (isSaving) {
                        AuSpinner(
                            size = 18.dp,
                            color = AutamedicaTokens.Colors.OnSkyAction,
                            strokeWidth = 2.dp,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.videocall_soap_saving),
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                    } else if (isSaved) {
                        Icon(
                            imageVector = Icons.Rounded.Check,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.OnSkyAction,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.videocall_soap_saved),
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Outlined.CheckCircle,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.OnSkyAction,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.videocall_soap_save_button),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SoapSectionCard(
    letter: String,
    title: String,
    subtitle: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Background,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Surface(
                    shape = CircleShape,
                    color = AutamedicaTokens.Colors.SkyAction,
                    modifier = Modifier.size(24.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(
                            text = letter,
                            color = AutamedicaTokens.Colors.OnSkyAction,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
                Column {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
            }

            OutlinedTextField(
                value = value,
                onValueChange = onValueChange,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(90.dp),
                placeholder = {
                    Text(
                        text = placeholder,
                        style = MaterialTheme.typography.bodySmall,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                },
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                    unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                    focusedContainerColor = AutamedicaTokens.Colors.Surface,
                    unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
                    focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                    unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                ),
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
            )
        }
    }
}
