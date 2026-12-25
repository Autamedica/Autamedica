package com.autamedica.android.presentation.health

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DateRange
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.domain.model.AnamnesisSection
import com.autamedica.android.presentation.common.AuErrorState
import com.autamedica.android.presentation.common.AuLoadingState
import com.autamedica.android.presentation.theme.AuExpandableContent
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AnamnesisFormScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: AnamnesisFormViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(uiState.submitted) {
        if (uiState.submitted) onBack()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = healthText("Anamnesis", "Anamnese"),
                            style = AutamedicaTokens.Typography.Title,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            fontWeight = FontWeight.Bold,
                        )
                        if (uiState.sections.isNotEmpty()) {
                            Surface(
                                shape = AutamedicaTokens.Shapes.Card,
                                color = AutamedicaTokens.Colors.SkyAction,
                            ) {
                                Text(
                                    text = "${uiState.currentSectionIndex + 1}/${uiState.sections.size}",
                                    color = AutamedicaTokens.Colors.OnSkyAction,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = 2.dp),
                                )
                            }
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = healthText("Volver", "Voltar"),
                            tint = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                },
                actions = {
                    if (uiState.sections.isNotEmpty()) {
                        // Switch between Wizard (Paso a paso) and Overview (Secciones)
                        Text(
                            text = if (uiState.displayMode == AnamnesisDisplayMode.WIZARD) {
                                healthText("Ver Todo", "Ver Tudo")
                            } else {
                                healthText("Paso a Paso", "Passo a Passo")
                            },
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.SkyAction,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .clickable {
                                    val nextMode = if (uiState.displayMode == AnamnesisDisplayMode.WIZARD) {
                                        AnamnesisDisplayMode.OVERVIEW
                                    } else {
                                        AnamnesisDisplayMode.WIZARD
                                    }
                                    viewModel.switchMode(nextMode)
                                }
                                .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                                .wrapContentHeight(Alignment.CenterVertically)
                                .padding(horizontal = AutamedicaTokens.Spacing.Sm),
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = AutamedicaTokens.Colors.Background),
            )
        },
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier,
    ) { innerPadding ->
        val formStateKey = when {
            uiState.isLoading -> 0
            uiState.error != null && uiState.sections.isEmpty() -> 1
            else -> 2
        }
        AuStateTransition(
            targetState = formStateKey,
            label = "AnamnesisStateTransition",
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) { stateKey ->
            when (stateKey) {
                0 -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        AuLoadingState()
                    }
                }
                1 -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(AutamedicaTokens.Spacing.Lg),
                        contentAlignment = Alignment.Center,
                    ) {
                        AuErrorState(
                            message = uiState.error ?: healthText("Error desconocido", "Erro desconhecido"),
                            retryLabel = stringResource(com.autamedica.android.R.string.common_back),
                            onRetry = onBack,
                        )
                    }
                }
                else -> {
                    AnamnesisFormContent(
                        uiState = uiState,
                        onFieldChange = viewModel::updateField,
                        onSaveAndNext = viewModel::saveAndNext,
                        onPrevious = viewModel::goToPrevious,
                        onGoToSection = { index ->
                            viewModel.goToSection(index)
                            if (uiState.displayMode == AnamnesisDisplayMode.OVERVIEW) {
                                viewModel.switchMode(AnamnesisDisplayMode.WIZARD)
                            }
                        },
                        onSubmit = viewModel::submitAnamnesis,
                        onDismissSuccess = viewModel::dismissSaveSuccess,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }
}

@Composable
private fun AnamnesisFormContent(
    uiState: AnamnesisFormUiState,
    onFieldChange: (String, String) -> Unit,
    onSaveAndNext: () -> Unit,
    onPrevious: () -> Unit,
    onGoToSection: (Int) -> Unit,
    onSubmit: () -> Unit,
    onDismissSuccess: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isPortuguese = isPortugueseUi()
    val completed = uiState.completedSectionsCount
    val total = uiState.sections.size.coerceAtLeast(1)
    val progress = (completed.toFloat() / total).coerceIn(0f, 1f)

    Column(modifier = modifier.fillMaxSize()) {
        // Clinical Progress Bar with completion percentage pill
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(AutamedicaTokens.Colors.Surface)
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (isPortuguese) {
                        "Etapa ${uiState.currentSectionIndex + 1} de $total"
                    } else {
                        "Paso ${uiState.currentSectionIndex + 1} de $total"
                    },
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
                Surface(
                    shape = AutamedicaTokens.Shapes.Pill,
                    color = if (completed == total) AutamedicaTokens.Colors.SuccessSurface else AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(1.dp, if (completed == total) AutamedicaTokens.Colors.SuccessBorder else AutamedicaTokens.Colors.Border),
                ) {
                    Text(
                        text = if (isPortuguese) {
                            "${uiState.completionPercentage}% concluído"
                        } else {
                            "${uiState.completionPercentage}% completado"
                        },
                        style = AutamedicaTokens.Typography.Caption,
                        color = if (completed == total) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.SkyAction,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 3.dp),
                    )
                }
            }
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            LinearProgressIndicator(
                progress = { progress },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp),
                color = if (completed == total) AutamedicaTokens.Colors.Success else AutamedicaTokens.Colors.SkyAction,
                trackColor = AutamedicaTokens.Colors.SurfaceMuted,
            )
        }

        // Horizontal Section Tabs
        LazyRow(
            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            itemsIndexed(uiState.sections) { index, section ->
                SectionChip(
                    label = AnamnesisSection.shortLabel(section.section, isPortuguese),
                    isSelected = index == uiState.currentSectionIndex,
                    isCompleted = section.completed,
                    onClick = { onGoToSection(index) },
                )
            }
        }

        // Success message banner (Feedback visual claro al guardar cada sección)
        AuExpandableContent(
            visible = uiState.saveSuccessMessage != null,
            label = "AnamnesisSaveSuccessBanner",
        ) {
            val message = uiState.saveSuccessMessage.orEmpty()
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xxs),
                shape = AutamedicaTokens.Shapes.Tag,
                color = AutamedicaTokens.Colors.SuccessSurface,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.SuccessBorder),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CheckCircle,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.Success,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = message,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.SuccessText,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                    IconButton(onClick = onDismissSuccess, modifier = Modifier.size(20.dp)) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = healthText("Cerrar", "Fechar"),
                            tint = AutamedicaTokens.Colors.SuccessText,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                }
            }
        }

        if (uiState.displayMode == AnamnesisDisplayMode.OVERVIEW) {
            // OVERVIEW MODE: List all 13 sections with clinical category and progress
            AnamnesisOverviewList(
                sections = uiState.sections,
                currentSectionIndex = uiState.currentSectionIndex,
                onSelectSection = onGoToSection,
                modifier = Modifier.weight(1f),
            )
        } else {
            // WIZARD MODE: Active section with rich field inputs
            val currentSection = uiState.currentSection
            if (currentSection != null) {
                val sectionFields = getSectionFieldDefinitions(currentSection.section, isPortuguese)
                val validationHint = getSectionValidationHint(currentSection.section, isPortuguese)
                val readOnlyMessage = uiState.readOnlyMessage

                LazyColumn(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                ) {
                    item {
                        Column {
                            val category = AnamnesisSection.category(currentSection.section, isPortuguese)
                            val subtitle = AnamnesisSection.subtitle(currentSection.section, isPortuguese)

                            Text(
                                text = category.uppercase(),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.SkyAction,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 1.sp,
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = AnamnesisSection.displayName(currentSection.section, isPortuguese),
                                style = AutamedicaTokens.Typography.Title,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = FontWeight.Bold,
                            )
                            if (subtitle.isNotBlank()) {
                                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                                Text(
                                    text = subtitle,
                                    style = AutamedicaTokens.Typography.Body,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                )
                            }
                            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            ) {
                                StatusChip(
                                    text = anamnesisStatusLabel(uiState.summary, isPortuguese),
                                    color = when {
                                        uiState.summary?.status.equals("approved", ignoreCase = true) -> AutamedicaTokens.Colors.SuccessText
                                        uiState.summary?.status.equals("under_review", ignoreCase = true) -> AutamedicaTokens.Colors.SkyAction
                                        uiState.summary?.locked == true -> AutamedicaTokens.Colors.DangerText
                                        else -> AutamedicaTokens.Colors.SurfaceSubtle
                                    },
                                )
                                if (currentSection.completed) {
                                    Surface(
                                        shape = AutamedicaTokens.Shapes.Pill,
                                        color = AutamedicaTokens.Colors.SuccessSurface,
                                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.SuccessBorder),
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Check,
                                                contentDescription = null,
                                                tint = AutamedicaTokens.Colors.Success,
                                                modifier = Modifier.size(12.dp),
                                            )
                                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                                            Text(
                                                text = healthText("Completada", "Concluída"),
                                                style = AutamedicaTokens.Typography.Caption,
                                                color = AutamedicaTokens.Colors.Success,
                                                fontWeight = FontWeight.Bold,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (readOnlyMessage != null) {
                        item {
                            InlineNotice(
                                text = readOnlyMessage,
                                backgroundColor = AutamedicaTokens.Colors.SurfaceSubtle,
                                contentColor = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                    }

                    if (validationHint != null && !uiState.isReadOnly) {
                        item {
                            InlineNotice(
                                text = validationHint,
                                backgroundColor = AutamedicaTokens.Colors.SurfaceSubtle,
                                contentColor = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }

                    // Render visible section fields
                    items(sectionFields.size) { index ->
                        val field = sectionFields[index]
                        val isVisible = if (field.dependsOnKey != null) {
                            uiState.fieldValues[field.dependsOnKey]?.trim() == field.dependsOnValue
                        } else {
                            true
                        }

                        if (isVisible) {
                            AnamnesisFieldRenderer(
                                field = field,
                                value = uiState.fieldValues[field.key] ?: "",
                                isError = uiState.fieldErrors.containsKey(field.key),
                                errorText = uiState.fieldErrors[field.key],
                                enabled = !uiState.isReadOnly,
                                onValueChange = { onFieldChange(field.key, it) },
                            )
                        }
                    }

                    if (uiState.error != null) {
                        item {
                            Text(
                                text = uiState.error,
                                color = AutamedicaTokens.Colors.DangerText,
                                style = AutamedicaTokens.Typography.Caption,
                            )
                        }
                    }
                }
            }
        }

        // Bottom navigation buttons
        Surface(
            color = AutamedicaTokens.Colors.Surface,
            tonalElevation = 4.dp,
            border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(AutamedicaTokens.Spacing.Md),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (!uiState.isFirstSection && uiState.displayMode == AnamnesisDisplayMode.WIZARD) {
                    OutlinedButton(
                        onClick = onPrevious,
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = AutamedicaTokens.Colors.TextSecondary),
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                    ) {
                        Text(stringResource(com.autamedica.android.R.string.common_previous))
                    }
                } else {
                    Spacer(modifier = Modifier.width(1.dp))
                }

                if (uiState.isReadOnly) {
                    Text(
                        text = healthText("Solo lectura", "Somente leitura"),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextMuted,
                        fontWeight = FontWeight.Medium,
                    )
                } else if (uiState.isLastSection && uiState.allSectionsCompleted && !uiState.hasUnsavedChanges) {
                    Button(
                        onClick = onSubmit,
                        enabled = !uiState.isSubmitting,
                        colors = ButtonDefaults.buttonColors(containerColor = AutamedicaTokens.Colors.Success),
                    ) {
                        if (uiState.isSubmitting) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                color = AutamedicaTokens.Colors.OnSuccess,
                                strokeWidth = 2.dp,
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        }
                        Text(stringResource(com.autamedica.android.R.string.health_submit_anamnesis), color = AutamedicaTokens.Colors.OnSuccess)
                    }
                } else {
                    Button(
                        onClick = onSaveAndNext,
                        enabled = !uiState.isSaving,
                        colors = ButtonDefaults.buttonColors(containerColor = AutamedicaTokens.Colors.SkyAction),
                    ) {
                        if (uiState.isSaving) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                color = AutamedicaTokens.Colors.OnSkyAction,
                                strokeWidth = 2.dp,
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        }
                        Text(
                            text = when {
                                uiState.isLastSection && uiState.hasUnsavedChanges -> stringResource(com.autamedica.android.R.string.common_save_changes)
                                uiState.isLastSection -> stringResource(com.autamedica.android.R.string.common_save)
                                else -> stringResource(com.autamedica.android.R.string.common_next)
                            },
                            color = AutamedicaTokens.Colors.OnSkyAction,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AnamnesisOverviewList(
    sections: List<AnamnesisSection>,
    currentSectionIndex: Int,
    onSelectSection: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val isPortuguese = isPortugueseUi()
    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .padding(AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        item {
            Text(
                text = healthText(
                    es = "Estructura de la Historia Clínica (13 Pasos)",
                    pt = "Estrutura do Histórico Clínico (13 Etapas)",
                ),
                style = AutamedicaTokens.Typography.BodyStrong,
                color = AutamedicaTokens.Colors.TextPrimary,
                fontWeight = FontWeight.Bold,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            Text(
                text = healthText(
                    es = "Podés completar las secciones en orden o seleccionar cualquiera para revisar su contenido.",
                    pt = "Você pode preencher as seções em ordem ou selecionar qualquer uma para revisar o conteúdo.",
                ),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
        }

        itemsIndexed(sections) { index, section ->
            val isCurrent = index == currentSectionIndex
            val isCompleted = section.completed
            val category = AnamnesisSection.category(section.section, isPortuguese)
            val displayName = AnamnesisSection.displayName(section.section, isPortuguese)
            val subtitle = AnamnesisSection.subtitle(section.section, isPortuguese)

            Surface(
                onClick = { onSelectSection(index) },
                shape = AutamedicaTokens.Shapes.Card,
                color = when {
                    isCurrent -> AutamedicaTokens.Colors.SkyAction
                    isCompleted -> AutamedicaTokens.Colors.SurfaceSubtle
                    else -> AutamedicaTokens.Colors.Surface
                },
                border = BorderStroke(
                    width = 1.dp,
                    color = when {
                        isCurrent -> AutamedicaTokens.Colors.SkyAction
                        isCompleted -> AutamedicaTokens.Colors.SuccessBorder
                        else -> AutamedicaTokens.Colors.Border
                    },
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = category.uppercase(),
                            style = AutamedicaTokens.Typography.Caption,
                            color = if (isCurrent) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.TextMuted,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.5.sp,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = "${index + 1}. $displayName",
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = if (isCurrent) AutamedicaTokens.Colors.OnSkyAction else AutamedicaTokens.Colors.TextPrimary,
                            fontWeight = FontWeight.Bold,
                        )
                        if (subtitle.isNotBlank()) {
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = subtitle,
                                style = AutamedicaTokens.Typography.Caption,
                                color = if (isCurrent) AutamedicaTokens.Colors.OnSkyAction.copy(alpha = 0.7f) else AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }
                    if (isCompleted) {
                        Surface(
                            shape = CircleShape,
                            color = AutamedicaTokens.Colors.Success,
                            modifier = Modifier.size(24.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Rounded.Check,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.OnSkyAction,
                                    modifier = Modifier.size(14.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AnamnesisFieldRenderer(
    field: AnamnesisFieldDefinition,
    value: String,
    isError: Boolean,
    errorText: String?,
    enabled: Boolean,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val isPortuguese = isPortugueseUi()
    val displayLabel = buildString {
        append(field.label)
        if (field.required) append(" *")
    }

    val speechLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spokenText = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            if (!spokenText.isNullOrBlank()) {
                val updated = if (value.isBlank()) spokenText else "$value $spokenText"
                onValueChange(updated)
            }
        }
    }

    Column(modifier = modifier.fillMaxWidth()) {
        when (field.type) {
            FieldType.BOOLEAN -> {
                Text(
                    text = displayLabel,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    val isYesSelected = value.trim() == "true"
                    val isNoSelected = value.trim() == "false"

                    Surface(
                        onClick = { if (enabled) onValueChange("true") },
                        shape = AutamedicaTokens.Shapes.Tag,
                        color = if (isYesSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(1.dp, if (isYesSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Border),
                        modifier = Modifier
                            .weight(1f)
                            .height(AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            if (isYesSelected) {
                                Icon(
                                    imageVector = Icons.Rounded.Check,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.OnSkyAction,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            }
                            Text(
                                text = healthText("Sí", "Sim"),
                                color = if (isYesSelected) AutamedicaTokens.Colors.OnSkyAction else AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = if (isYesSelected) FontWeight.Bold else FontWeight.Medium,
                            )
                        }
                    }

                    Surface(
                        onClick = { if (enabled) onValueChange("false") },
                        shape = AutamedicaTokens.Shapes.Tag,
                        color = if (isNoSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Surface,
                        border = BorderStroke(1.dp, if (isNoSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Border),
                        modifier = Modifier
                            .weight(1f)
                            .height(AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            if (isNoSelected) {
                                Icon(
                                    imageVector = Icons.Rounded.Check,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.OnSkyAction,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            }
                            Text(
                                text = healthText("No", "Não"),
                                color = if (isNoSelected) AutamedicaTokens.Colors.OnSkyAction else AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = if (isNoSelected) FontWeight.Bold else FontWeight.Medium,
                            )
                        }
                    }
                }
            }

            FieldType.SELECT -> {
                Text(
                    text = displayLabel,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    field.options.forEach { option ->
                        val isSelected = value.trim() == option.value
                        Surface(
                            onClick = { if (enabled) onValueChange(option.value) },
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = if (isSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Surface,
                            border = BorderStroke(1.dp, if (isSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Border),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = option.label,
                                    color = if (isSelected) AutamedicaTokens.Colors.OnSkyAction else AutamedicaTokens.Colors.TextPrimary,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                                    style = AutamedicaTokens.Typography.Body,
                                )
                                if (isSelected) {
                                    Icon(
                                        imageVector = Icons.Rounded.Check,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.Colors.OnSkyAction,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            FieldType.MULTISELECT -> {
                Text(
                    text = displayLabel,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                val selectedValues = parseMultiSelectValues(value)
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    field.options.forEach { option ->
                        val isSelected = selectedValues.contains(option.value)
                        Surface(
                            onClick = {
                                if (enabled) {
                                    val nextValue = toggleMultiSelectValue(value, option.value)
                                    onValueChange(nextValue)
                                }
                            },
                            shape = AutamedicaTokens.Shapes.Dialog,
                            color = if (isSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Surface,
                            border = BorderStroke(1.dp, if (isSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Border),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                if (isSelected) {
                                    Icon(
                                        imageVector = Icons.Rounded.Check,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.Colors.OnSkyAction,
                                        modifier = Modifier.size(14.dp),
                                    )
                                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                                }
                                Text(
                                    text = option.label,
                                    color = if (isSelected) AutamedicaTokens.Colors.OnSkyAction else AutamedicaTokens.Colors.TextPrimary,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                                )
                            }
                        }
                    }
                }
            }

            FieldType.SCALE -> {
                val selectedNum = value.toIntOrNull()
                Text(
                    text = displayLabel,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = field.scaleMinLabel,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                    Text(
                        text = field.scaleMaxLabel,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    items(field.scaleMax - field.scaleMin + 1) { offset ->
                        val num = field.scaleMin + offset
                        val isSelected = selectedNum == num

                        Surface(
                            onClick = { if (enabled) onValueChange(num.toString()) },
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = if (isSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Surface,
                            border = BorderStroke(1.dp, if (isSelected) AutamedicaTokens.Colors.SkyAction else AutamedicaTokens.Colors.Border),
                            modifier = Modifier.size(44.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = num.toString(),
                                    color = if (isSelected) AutamedicaTokens.Colors.OnSkyAction else AutamedicaTokens.Colors.TextPrimary,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                                    textAlign = TextAlign.Center,
                                )
                            }
                        }
                    }
                }
            }

            FieldType.DATE -> {
                OutlinedTextField(
                    value = value,
                    onValueChange = onValueChange,
                    enabled = enabled,
                    label = { Text(displayLabel) },
                    placeholder = { Text(if (field.hint.isNotBlank()) field.hint else "AAAA-MM-DD", color = AutamedicaTokens.Colors.TextMuted) },
                    trailingIcon = {
                        Icon(
                            imageVector = Icons.Rounded.DateRange,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextMuted,
                        )
                    },
                    modifier = Modifier.fillMaxWidth(),
                    isError = isError,
                    supportingText = {
                        if (errorText != null) {
                            Text(errorText, color = AutamedicaTokens.Colors.Danger)
                        }
                    },
                    colors = outlinedColors(),
                    shape = AutamedicaTokens.Shapes.Tag,
                    singleLine = true,
                )
            }

            FieldType.TEXTAREA -> {
                OutlinedTextField(
                    value = value,
                    onValueChange = onValueChange,
                    enabled = enabled,
                    label = { Text(displayLabel) },
                    placeholder = { Text(field.hint, color = AutamedicaTokens.Colors.TextMuted) },
                    trailingIcon = {
                        if (enabled) {
                            val speechPrompt = healthText(
                                es = "Dictá tus síntomas o antecedentes...",
                                pt = "Dite seus sintomas ou antecedentes...",
                            )
                            IconButton(onClick = {
                                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (isPortuguese) "pt-BR" else "es-AR")
                                    putExtra(RecognizerIntent.EXTRA_PROMPT, speechPrompt)
                                }
                                runCatching { speechLauncher.launch(intent) }
                            }) {
                                Icon(
                                    imageVector = Icons.Rounded.Mic,
                                    contentDescription = healthText("Dictar por voz", "Ditar por voz"),
                                    tint = AutamedicaTokens.Colors.SkyAction,
                                )
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    isError = isError,
                    minLines = 3,
                    maxLines = 6,
                    supportingText = {
                        if (errorText != null) {
                            Text(errorText, color = AutamedicaTokens.Colors.Danger)
                        }
                    },
                    colors = outlinedColors(),
                    shape = AutamedicaTokens.Shapes.Tag,
                )
            }

            FieldType.TEXT, FieldType.NUMBER -> {
                OutlinedTextField(
                    value = value,
                    onValueChange = onValueChange,
                    enabled = enabled,
                    label = { Text(displayLabel) },
                    placeholder = { Text(field.hint, color = AutamedicaTokens.Colors.TextMuted) },
                    modifier = Modifier.fillMaxWidth(),
                    isError = isError,
                    singleLine = field.type != FieldType.TEXTAREA,
                    supportingText = {
                        if (errorText != null) {
                            Text(errorText, color = AutamedicaTokens.Colors.Danger)
                        }
                    },
                    colors = outlinedColors(),
                    shape = AutamedicaTokens.Shapes.Tag,
                )
            }
        }

        if (errorText != null && field.type in listOf(FieldType.BOOLEAN, FieldType.SELECT, FieldType.MULTISELECT, FieldType.SCALE)) {
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
            Text(
                text = errorText,
                color = AutamedicaTokens.Colors.Danger,
                style = AutamedicaTokens.Typography.Caption,
            )
        }
    }
}

@Composable
private fun outlinedColors() = OutlinedTextFieldDefaults.colors(
    focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
    unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
    cursorColor = AutamedicaTokens.Colors.SkyAction,
    focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
    unfocusedBorderColor = AutamedicaTokens.Colors.Border,
    errorBorderColor = AutamedicaTokens.Colors.Danger,
    errorLabelColor = AutamedicaTokens.Colors.Danger,
    focusedLabelColor = AutamedicaTokens.Colors.SkyAction,
    unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
    focusedContainerColor = AutamedicaTokens.Colors.Surface,
    unfocusedContainerColor = AutamedicaTokens.Colors.Surface,
)

@Composable
private fun SectionChip(
    label: String,
    isSelected: Boolean,
    isCompleted: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        shape = AutamedicaTokens.Shapes.Dialog,
        color = when {
            isSelected -> AutamedicaTokens.Colors.SkyAction
            isCompleted -> AutamedicaTokens.Colors.SuccessSurface
            else -> AutamedicaTokens.Colors.SurfaceSubtle
        },
        border = BorderStroke(
            width = 1.dp,
            color = when {
                isSelected -> AutamedicaTokens.Colors.SkyAction
                isCompleted -> AutamedicaTokens.Colors.SuccessBorder
                else -> AutamedicaTokens.Colors.Border
            },
        ),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (isCompleted) {
                Icon(
                    imageVector = Icons.Rounded.Check,
                    contentDescription = null,
                    modifier = Modifier.size(14.dp),
                    tint = AutamedicaTokens.Colors.Success,
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
            }
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                color = when {
                    isSelected -> AutamedicaTokens.Colors.OnSkyAction
                    isCompleted -> AutamedicaTokens.Colors.Success
                    else -> AutamedicaTokens.Colors.TextSecondary
                },
                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
            )
        }
    }
}

@Composable
private fun StatusChip(
    text: String,
    color: Color,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = color.copy(alpha = 0.12f),
        border = BorderStroke(1.dp, color.copy(alpha = 0.3f)),
    ) {
        Text(
            text = text,
            style = AutamedicaTokens.Typography.Caption,
            color = color,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
        )
    }
}

@Composable
private fun InlineNotice(
    text: String,
    backgroundColor: Color,
    contentColor: Color,
) {
    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = backgroundColor,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
    ) {
        Text(
            text = text,
            style = AutamedicaTokens.Typography.Caption,
            color = contentColor,
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
        )
    }
}

private fun parseMultiSelectValues(raw: String?): Set<String> {
    if (raw.isNullOrBlank()) return emptySet()
    return raw.split(",").map { it.trim() }.filter { it.isNotEmpty() }.toSet()
}

private fun toggleMultiSelectValue(currentRaw: String?, valueToToggle: String): String {
    val current = parseMultiSelectValues(currentRaw).toMutableSet()
    if (valueToToggle == "ninguna" || valueToToggle == "ninguno") {
        return if (current.contains(valueToToggle)) "" else valueToToggle
    }
    current.remove("ninguna")
    current.remove("ninguno")
    if (current.contains(valueToToggle)) {
        current.remove(valueToToggle)
    } else {
        current.add(valueToToggle)
    }
    return current.joinToString(",")
}

