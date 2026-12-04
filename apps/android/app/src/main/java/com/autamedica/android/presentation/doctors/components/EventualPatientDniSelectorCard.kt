package com.autamedica.android.presentation.doctors.components

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.autamedica.android.R
import com.autamedica.android.domain.model.PatientSearchNormalizer
import com.autamedica.android.domain.model.PatientSelectorErrorKind
import com.autamedica.android.domain.model.PrescriptionPatientItem
import com.autamedica.android.presentation.doctors.common.PatientSelectorUiState
import com.autamedica.android.presentation.theme.AuBackground
import com.autamedica.android.presentation.theme.AuBorder
import com.autamedica.android.presentation.theme.AuDangerText
import com.autamedica.android.presentation.theme.AuInputBorder
import com.autamedica.android.presentation.theme.AuSuccessText
import com.autamedica.android.presentation.theme.AuSurface
import com.autamedica.android.presentation.theme.AuSurfaceHover
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.ErrorContainer
import com.autamedica.android.presentation.theme.PrimaryContainer
import com.autamedica.android.presentation.theme.PrimaryDark
import com.autamedica.android.presentation.theme.SuccessContainer
import kotlinx.coroutines.flow.distinctUntilChanged

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EventualPatientDniSelectorCard(
    selectedPatient: PrescriptionPatientItem?,
    selectorState: PatientSelectorUiState,
    isLoadingPatients: Boolean,
    searchQuery: String,
    onSearchQueryChange: (String) -> Unit,
    expanded: Boolean,
    onExpandedChange: (Boolean) -> Unit,
    onSelectPatient: (PrescriptionPatientItem) -> Unit,
    isRegisteringDni: Boolean,
    dniLookupError: String?,
    needsManualName: Boolean,
    onLookupByDni: (dni: String, gender: String, contact: String, manualName: String?) -> Unit,
    modifier: Modifier = Modifier,
    onLoadMore: () -> Unit = {},
    onRetrySearch: () -> Unit = {},
    isBrazil: Boolean = false,
) {
    var showDniQuickForm by remember { mutableStateOf(false) }
    var dniInput by remember { mutableStateOf("") }
    var genderInput by remember { mutableStateOf("F") }
    var contactInput by remember { mutableStateOf("") }
    var manualNameInput by remember { mutableStateOf("") }

    // Close the quick-add panel automatically when a patient gets linked/selected.
    LaunchedEffect(selectedPatient?.patientId) {
        if (selectedPatient != null) {
            showDniQuickForm = false
        }
    }

    val selectedStateText = stringResource(R.string.doctor_dni_selected_state)
    val notSelectedStateText = stringResource(R.string.doctor_dni_not_selected_state)

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = AuSurface,
        border = BorderStroke(
            width = if (selectedPatient != null) 1.5.dp else 1.dp,
            color = if (selectedPatient != null) PrimaryDark.copy(alpha = 0.45f) else AuInputBorder.copy(alpha = 0.35f),
        ),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Compact, balanced section header: never wraps into vertical columns or inflates card height
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(PrimaryContainer),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Person,
                        contentDescription = null,
                        tint = PrimaryDark,
                        modifier = Modifier.size(18.dp),
                    )
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.doctor_dni_selector_title),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.ExtraBold,
                        color = AuTextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = stringResource(
                            if (isBrazil) R.string.reg_patient_selector_subtitle_br
                            else R.string.reg_patient_selector_subtitle_ar,
                        ),
                        style = MaterialTheme.typography.labelSmall,
                        color = AuTextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                if (selectedPatient != null && !showDniQuickForm) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = SuccessContainer,
                        border = BorderStroke(1.dp, AuSuccessText.copy(alpha = 0.35f)),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Default.Check,
                                contentDescription = null,
                                tint = AuSuccessText,
                                modifier = Modifier.size(13.dp),
                            )
                            Text(
                                text = selectedStateText,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = AuSuccessText,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }
                }
            }

            if (selectedPatient != null && !showDniQuickForm) {
                // Full-card interactive Selected Patient control
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = PrimaryContainer.copy(alpha = 0.42f),
                    border = BorderStroke(1.5.dp, PrimaryDark),
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = 64.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .semantics {
                            role = Role.Button
                            stateDescription = selectedStateText
                        }
                        .clickable { onExpandedChange(true) },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(contentAlignment = Alignment.BottomEnd) {
                            PatientSmallAvatar(
                                fullName = selectedPatient.fullName,
                                avatarUrl = selectedPatient.avatarUrl,
                                size = 44.dp,
                            )
                            Box(
                                modifier = Modifier
                                    .size(18.dp)
                                    .clip(CircleShape)
                                    .background(PrimaryDark)
                                    .border(1.5.dp, AuBackground, CircleShape),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Check,
                                    contentDescription = null,
                                    tint = Color.White,
                                    modifier = Modifier.size(11.dp),
                                )
                            }
                        }

                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = selectedPatient.fullName,
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = FontWeight.ExtraBold,
                                color = AuTextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            val formattedDoc = PatientSearchNormalizer.formatCpfIfApplicable(selectedPatient.dni)
                            val coverage = selectedPatient.coverageName?.takeIf { it.isNotBlank() }
                            if (formattedDoc != null || coverage != null) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    formattedDoc?.let { doc ->
                                        Text(
                                            text = stringResource(R.string.doctor_dni_document_prefix, doc),
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.SemiBold,
                                            color = AuTextSecondary,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                    coverage?.let { cov ->
                                        Text(
                                            text = if (formattedDoc != null) "· $cov" else cov,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = PrimaryDark,
                                            fontWeight = FontWeight.Bold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                            selectedPatient.contact?.takeIf { it.isNotBlank() }?.let { contact ->
                                Spacer(modifier = Modifier.height(3.dp))
                                Surface(
                                    shape = RoundedCornerShape(6.dp),
                                    color = SuccessContainer,
                                ) {
                                    Text(
                                        text = stringResource(R.string.doctor_dni_delivery_badge, contact),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontSize = 10.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = AuSuccessText,
                                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = AuBackground,
                            border = BorderStroke(1.dp, PrimaryDark),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = stringResource(R.string.clinical_ops_change),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = PrimaryDark,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                                Icon(
                                    imageVector = Icons.Default.ArrowDropDown,
                                    contentDescription = null,
                                    tint = PrimaryDark,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }
            } else if (!showDniQuickForm) {
                // Unselected state: high-affordance primary search trigger + explicit quick-add action
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = AuBackground,
                    border = BorderStroke(1.5.dp, PrimaryDark),
                    shadowElevation = 1.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = 58.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .semantics {
                            role = Role.Button
                            stateDescription = notSelectedStateText
                        }
                        .clickable { onExpandedChange(true) },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .background(PrimaryContainer),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (isLoadingPatients) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(18.dp),
                                    color = PrimaryDark,
                                    strokeWidth = 2.dp,
                                )
                            } else {
                                Icon(
                                    imageVector = Icons.Outlined.Search,
                                    contentDescription = null,
                                    tint = PrimaryDark,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }

                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (isLoadingPatients) {
                                    stringResource(R.string.doctor_create_order_patient_loading)
                                } else {
                                    stringResource(R.string.doctor_dni_trigger_title)
                                },
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = FontWeight.Bold,
                                color = PrimaryDark,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = stringResource(
                                    if (isBrazil) R.string.reg_patient_trigger_subtitle_br
                                    else R.string.reg_patient_trigger_subtitle_ar,
                                ),
                                style = MaterialTheme.typography.labelSmall,
                                color = AuTextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }

                        Box(
                            modifier = Modifier
                                .size(32.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(PrimaryContainer),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                                contentDescription = null,
                                tint = PrimaryDark,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                }

                OutlinedButton(
                    onClick = {
                        showDniQuickForm = true
                        onExpandedChange(false)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .minimumInteractiveComponentSize()
                        .heightIn(min = 48.dp),
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.7f)),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = AuBackground,
                        contentColor = PrimaryDark,
                    ),
                ) {
                    Icon(
                        imageVector = Icons.Default.Add,
                        contentDescription = null,
                        tint = PrimaryDark,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = stringResource(R.string.doctor_dni_quick_add_btn),
                        fontWeight = FontWeight.Bold,
                        color = PrimaryDark,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            // Expandable DNI/CPF + Sex + WhatsApp/Email panel for non-registered people
            AnimatedVisibility(visible = showDniQuickForm) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = AuBackground,
                    border = BorderStroke(1.dp, PrimaryDark.copy(alpha = 0.40f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                modifier = Modifier.weight(1f),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                PatientSmallAvatar(
                                    fullName = manualNameInput.ifBlank { if (isBrazil) "CPF" else "DNI" },
                                    avatarUrl = selectedPatient
                                        ?.takeIf {
                                            PatientSearchNormalizer.normalizeDigits(it.dni) ==
                                                PatientSearchNormalizer.normalizeDigits(dniInput)
                                        }
                                        ?.avatarUrl,
                                    size = 38.dp,
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = stringResource(
                                            if (isBrazil) R.string.reg_patient_panel_title_br
                                            else R.string.reg_patient_panel_title_ar,
                                        ),
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = PrimaryDark,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = stringResource(R.string.doctor_dni_panel_subtitle),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = AuTextSecondary,
                                    )
                                }
                            }
                            IconButton(
                                onClick = { showDniQuickForm = false },
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Close,
                                    contentDescription = stringResource(R.string.doctor_dni_close_quick_add_cd),
                                    tint = AuTextSecondary,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }

                        OutlinedTextField(
                            value = dniInput,
                            onValueChange = {
                                dniInput = it.filter { ch -> ch.isDigit() || ch == '.' || ch == '-' }
                            },
                            label = { Text(stringResource(R.string.doctor_dni_field_document)) },
                            placeholder = { Text(stringResource(R.string.doctor_dni_placeholder_document)) },
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Number,
                                imeAction = ImeAction.Next,
                            ),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = PrimaryDark,
                                unfocusedBorderColor = AuInputBorder,
                                focusedLabelColor = PrimaryDark,
                                unfocusedLabelColor = AuTextSecondary,
                                unfocusedPlaceholderColor = AuTextSecondary,
                                focusedContainerColor = AuSurface,
                                unfocusedContainerColor = AuSurface,
                            ),
                        )

                        val sexOptions = if (isBrazil) {
                            listOf(
                                "F" to stringResource(R.string.doctor_dni_sex_f),
                                "M" to stringResource(R.string.doctor_dni_sex_m),
                            )
                        } else {
                            listOf(
                                "F" to stringResource(R.string.doctor_dni_sex_f),
                                "M" to stringResource(R.string.doctor_dni_sex_m),
                                "X" to stringResource(R.string.doctor_dni_sex_x),
                            )
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = stringResource(R.string.doctor_dni_field_sex),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = AuTextSecondary,
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                sexOptions.forEach { (code, label) ->
                                    val selected = genderInput == code
                                    FilterChip(
                                        selected = selected,
                                        onClick = { genderInput = code },
                                        leadingIcon = if (selected) {
                                            {
                                                Icon(
                                                    imageVector = Icons.Default.Check,
                                                    contentDescription = null,
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        } else {
                                            null
                                        },
                                        label = {
                                            Text(
                                                text = label,
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = PrimaryDark,
                                            selectedLabelColor = Color.White,
                                            selectedLeadingIconColor = Color.White,
                                            containerColor = AuSurface,
                                            labelColor = AuTextPrimary,
                                        ),
                                        border = FilterChipDefaults.filterChipBorder(
                                            enabled = true,
                                            selected = selected,
                                            borderColor = AuInputBorder,
                                            selectedBorderColor = PrimaryDark,
                                            borderWidth = 1.dp,
                                            selectedBorderWidth = 1.5.dp,
                                        ),
                                        modifier = Modifier
                                            .weight(1f)
                                            .minimumInteractiveComponentSize()
                                            .heightIn(min = 48.dp),
                                    )
                                }
                            }
                        }

                        OutlinedTextField(
                            value = contactInput,
                            onValueChange = { contactInput = it },
                            label = { Text(stringResource(R.string.doctor_dni_field_contact)) },
                            placeholder = {
                                Text(
                                    stringResource(
                                        if (isBrazil) R.string.reg_patient_placeholder_contact_br
                                        else R.string.reg_patient_placeholder_contact_ar,
                                    ),
                                )
                            },
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.Outlined.Email,
                                    contentDescription = null,
                                    tint = PrimaryDark,
                                    modifier = Modifier.size(18.dp),
                                )
                            },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = PrimaryDark,
                                unfocusedBorderColor = AuInputBorder,
                                focusedLabelColor = PrimaryDark,
                                unfocusedLabelColor = AuTextSecondary,
                                unfocusedPlaceholderColor = AuTextSecondary,
                                focusedContainerColor = AuSurface,
                                unfocusedContainerColor = AuSurface,
                            ),
                        )

                        if (isBrazil || needsManualName) {
                            OutlinedTextField(
                                value = manualNameInput,
                                onValueChange = { manualNameInput = it },
                                label = { Text(stringResource(R.string.doctor_dni_field_manual_name)) },
                                placeholder = { Text(stringResource(R.string.doctor_dni_placeholder_full_name)) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(12.dp),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = PrimaryDark,
                                    unfocusedBorderColor = AuInputBorder,
                                    focusedLabelColor = PrimaryDark,
                                    unfocusedLabelColor = AuTextSecondary,
                                    unfocusedPlaceholderColor = AuTextSecondary,
                                    focusedContainerColor = AuSurface,
                                    unfocusedContainerColor = AuSurface,
                                ),
                            )
                        }

                        dniLookupError?.takeIf { it.isNotBlank() }?.let { err ->
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = ErrorContainer,
                                border = BorderStroke(1.dp, AuDangerText.copy(alpha = 0.45f)),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .semantics { liveRegion = LiveRegionMode.Assertive },
                            ) {
                                Text(
                                    text = err,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = AuDangerText,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                )
                            }
                        }

                        Button(
                            onClick = {
                                onLookupByDni(
                                    dniInput,
                                    genderInput,
                                    contactInput,
                                    manualNameInput.trim().takeIf { it.isNotBlank() },
                                )
                            },
                            enabled = canSubmitEventualPatientQuickForm(
                                dniInput = dniInput,
                                contactInput = contactInput,
                                manualNameInput = manualNameInput,
                                isBrazil = isBrazil,
                                isRegisteringDni = isRegisteringDni,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .minimumInteractiveComponentSize()
                                .heightIn(min = 48.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = PrimaryDark,
                                contentColor = Color.White,
                            ),
                        ) {
                            if (isRegisteringDni) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(18.dp),
                                    color = Color.White,
                                    strokeWidth = 2.dp,
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(stringResource(R.string.doctor_dni_searching_btn), fontWeight = FontWeight.Bold)
                            } else {
                                Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(stringResource(R.string.doctor_dni_submit_btn), fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
    }

    if (expanded) {
        PatientSelectorModalSheet(
            selectorState = selectorState,
            selectedPatient = selectedPatient,
            searchQuery = searchQuery,
            onSearchQueryChange = onSearchQueryChange,
            onSelectPatient = onSelectPatient,
            onLoadMore = onLoadMore,
            onRetry = onRetrySearch,
            onDismiss = { onExpandedChange(false) },
            onOpenQuickAddWithQuery = { querySnapshot ->
                val digits = PatientSearchNormalizer.normalizeDigits(querySnapshot)
                if (digits.length >= 7) {
                    dniInput = digits
                }
                onExpandedChange(false)
                showDniQuickForm = true
            },
            isBrazil = isBrazil,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PatientSelectorModalSheet(
    selectorState: PatientSelectorUiState,
    selectedPatient: PrescriptionPatientItem?,
    searchQuery: String,
    onSearchQueryChange: (String) -> Unit,
    onSelectPatient: (PrescriptionPatientItem) -> Unit,
    onLoadMore: () -> Unit,
    onRetry: () -> Unit,
    onDismiss: () -> Unit,
    onOpenQuickAddWithQuery: (String) -> Unit,
    isBrazil: Boolean = false,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val listState = rememberLazyListState()
    val searchFocusRequester = remember { FocusRequester() }
    val focusManager = LocalFocusManager.current
    val selectedStateText = stringResource(R.string.doctor_dni_selected_state)
    val notSelectedStateText = stringResource(R.string.doctor_dni_not_selected_state)

    LaunchedEffect(Unit) {
        runCatching { searchFocusRequester.requestFocus() }
    }

    LaunchedEffect(
        listState,
        selectorState.items.size,
        selectorState.hasMore,
        selectorState.isLoadingMore,
        selectorState.loadMoreErrorKind,
    ) {
        snapshotFlow {
            val layoutInfo = listState.layoutInfo
            val total = layoutInfo.totalItemsCount
            val lastVisible = layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            total > 0 && lastVisible >= (total - 5).coerceAtLeast(0)
        }
            .distinctUntilChanged()
            .collect { nearEnd ->
                if (
                    nearEnd &&
                    selectorState.hasMore &&
                    !selectorState.isInitialLoading &&
                    !selectorState.isSearching &&
                    !selectorState.isLoadingMore &&
                    selectorState.loadMoreErrorKind == null
                ) {
                    onLoadMore()
                }
            }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = AuBackground,
        dragHandle = { BottomSheetDefaults.DragHandle(color = AuInputBorder.copy(alpha = 0.45f)) },
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.88f)
                .navigationBarsPadding()
                .imePadding(),
        ) {
            // Sticky Header + Search Input (always visible, zero nested scroll)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.doctor_dni_sheet_title),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.ExtraBold,
                            color = AuTextPrimary,
                        )
                        Text(
                            text = stringResource(R.string.doctor_dni_sheet_subtitle),
                            style = MaterialTheme.typography.labelSmall,
                            color = AuTextSecondary,
                        )
                    }
                    IconButton(
                        onClick = onDismiss,
                        modifier = Modifier.minimumInteractiveComponentSize(),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Close,
                            contentDescription = stringResource(R.string.clinical_ops_back),
                            tint = AuTextSecondary,
                        )
                    }
                }

                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = onSearchQueryChange,
                    placeholder = {
                        Text(
                            text = stringResource(
                                if (isBrazil) R.string.reg_patient_search_placeholder_br
                                else R.string.reg_patient_search_placeholder_ar,
                            ),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Outlined.Search,
                            contentDescription = null,
                            tint = PrimaryDark,
                            modifier = Modifier.size(20.dp),
                        )
                    },
                    trailingIcon = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (selectorState.isSearching) {
                                CircularProgressIndicator(
                                    modifier = Modifier
                                        .padding(end = if (searchQuery.isNotEmpty()) 4.dp else 12.dp)
                                        .size(18.dp),
                                    color = PrimaryDark,
                                    strokeWidth = 2.dp,
                                )
                            }
                            if (searchQuery.isNotEmpty()) {
                                IconButton(
                                    onClick = { onSearchQueryChange("") },
                                    modifier = Modifier.minimumInteractiveComponentSize(),
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Close,
                                        contentDescription = stringResource(R.string.doctor_dni_search_clear_cd),
                                        tint = AuTextSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        }
                    },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { focusManager.clearFocus() }),
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = PrimaryDark,
                        unfocusedBorderColor = AuInputBorder,
                        focusedContainerColor = AuSurface,
                        unfocusedContainerColor = AuSurface,
                        focusedPlaceholderColor = AuTextSecondary,
                        unfocusedPlaceholderColor = AuTextSecondary,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(searchFocusRequester),
                )

                if (selectorState.hasMore && searchQuery.isBlank() && !selectorState.isInitialLoading) {
                    Text(
                        text = stringResource(
                            if (isBrazil) R.string.reg_patient_sheet_scale_hint_br
                            else R.string.reg_patient_sheet_scale_hint_ar,
                        ),
                        style = MaterialTheme.typography.labelSmall,
                        color = PrimaryDark,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                if (selectorState.isSearching && selectorState.items.isNotEmpty()) {
                    LinearProgressIndicator(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(2.dp),
                        color = PrimaryDark,
                        trackColor = PrimaryContainer,
                    )
                } else {
                    HorizontalDivider(color = AuBorder)
                }
            }

            // Virtualized Body Area
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                when {
                    selectorState.isInitialLoading && selectorState.items.isEmpty() -> {
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(24.dp)
                                .semantics { liveRegion = LiveRegionMode.Polite },
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            CircularProgressIndicator(
                                color = PrimaryDark,
                                strokeWidth = 2.5.dp,
                                modifier = Modifier.size(34.dp),
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = stringResource(R.string.doctor_dni_loading_initial),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = AuTextSecondary,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }

                    selectorState.errorKind != null && selectorState.items.isEmpty() -> {
                        val isOffline = selectorState.errorKind == PatientSelectorErrorKind.OFFLINE
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(20.dp)
                                .semantics { liveRegion = LiveRegionMode.Assertive },
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = if (isOffline) AuSurface else ErrorContainer,
                                border = BorderStroke(
                                    1.dp,
                                    if (isOffline) AuInputBorder else AuDangerText.copy(alpha = 0.45f),
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier.padding(20.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(44.dp)
                                            .clip(CircleShape)
                                            .background(if (isOffline) PrimaryContainer else Color.White),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = if (isOffline) Icons.Outlined.CloudOff else Icons.Default.Warning,
                                            contentDescription = null,
                                            tint = if (isOffline) PrimaryDark else AuDangerText,
                                            modifier = Modifier.size(22.dp),
                                        )
                                    }
                                    Text(
                                        text = stringResource(
                                            if (isOffline) R.string.doctor_dni_offline_title
                                            else R.string.doctor_dni_error_title
                                        ),
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = if (isOffline) AuTextPrimary else AuDangerText,
                                        textAlign = TextAlign.Center,
                                    )
                                    Text(
                                        text = stringResource(
                                            if (isOffline) R.string.doctor_dni_offline_body
                                            else R.string.doctor_dni_error_body
                                        ),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = AuTextSecondary,
                                        textAlign = TextAlign.Center,
                                    )
                                    Button(
                                        onClick = onRetry,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .minimumInteractiveComponentSize()
                                            .heightIn(min = 48.dp),
                                        shape = RoundedCornerShape(12.dp),
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = PrimaryDark,
                                            contentColor = Color.White,
                                        ),
                                    ) {
                                        Text(
                                            text = stringResource(R.string.doctor_dni_retry_btn),
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    selectorState.items.isEmpty() && !selectorState.isBusy -> {
                        val trimmedQuery = searchQuery.trim()
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(20.dp)
                                .semantics { liveRegion = LiveRegionMode.Polite },
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = AuSurface,
                                border = BorderStroke(1.dp, AuInputBorder.copy(alpha = 0.35f)),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier.padding(20.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(44.dp)
                                            .clip(CircleShape)
                                            .background(PrimaryContainer),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Person,
                                            contentDescription = null,
                                            tint = PrimaryDark,
                                            modifier = Modifier.size(22.dp),
                                        )
                                    }
                                    Text(
                                        text = stringResource(
                                            if (trimmedQuery.isEmpty()) R.string.doctor_dni_empty_no_query_title
                                            else R.string.doctor_dni_empty_query_title
                                        ),
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = AuTextPrimary,
                                        textAlign = TextAlign.Center,
                                    )
                                    Text(
                                        text = if (trimmedQuery.isEmpty()) {
                                            stringResource(
                                                if (isBrazil) R.string.reg_patient_empty_no_query_body_br
                                                else R.string.reg_patient_empty_no_query_body_ar,
                                            )
                                        } else {
                                            stringResource(
                                                if (isBrazil) R.string.reg_patient_empty_query_body_br
                                                else R.string.reg_patient_empty_query_body_ar,
                                                trimmedQuery,
                                            )
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = AuTextSecondary,
                                        textAlign = TextAlign.Center,
                                    )
                                    Button(
                                        onClick = { onOpenQuickAddWithQuery(trimmedQuery) },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .minimumInteractiveComponentSize()
                                            .heightIn(min = 48.dp),
                                        shape = RoundedCornerShape(12.dp),
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = PrimaryDark,
                                            contentColor = Color.White,
                                        ),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.Add,
                                            contentDescription = null,
                                            modifier = Modifier.size(18.dp),
                                        )
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(
                                            text = stringResource(
                                                if (isBrazil) R.string.reg_patient_quick_add_btn_br
                                                else R.string.reg_patient_quick_add_btn_ar,
                                            ),
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    else -> {
                        LazyColumn(
                            state = listState,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(
                                items = selectorState.items,
                                key = { it.patientId },
                                contentType = { "patient_selector_item" },
                            ) { patient ->
                                val isPatientSelected = selectedPatient?.patientId == patient.patientId
                                SelectablePatientRowCard(
                                    patient = patient,
                                    isSelected = isPatientSelected,
                                    isBrazil = isBrazil,
                                    selectedStateText = selectedStateText,
                                    notSelectedStateText = notSelectedStateText,
                                    onClick = { onSelectPatient(patient) },
                                )
                            }

                            if (selectorState.isLoadingMore) {
                                item(key = "pagination_loading") {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 12.dp),
                                        horizontalArrangement = Arrangement.Center,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(18.dp),
                                            color = PrimaryDark,
                                            strokeWidth = 2.dp,
                                        )
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text(
                                            text = stringResource(R.string.doctor_dni_loading_more),
                                            style = MaterialTheme.typography.labelMedium,
                                            color = AuTextSecondary,
                                        )
                                    }
                                }
                            } else if (selectorState.loadMoreErrorKind != null) {
                                item(key = "pagination_error") {
                                    Surface(
                                        shape = RoundedCornerShape(12.dp),
                                        color = ErrorContainer,
                                        border = BorderStroke(1.dp, AuDangerText.copy(alpha = 0.4f)),
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Text(
                                                text = stringResource(R.string.doctor_dni_load_more_error),
                                                style = MaterialTheme.typography.bodySmall,
                                                color = AuDangerText,
                                                fontWeight = FontWeight.Medium,
                                                modifier = Modifier.weight(1f),
                                            )
                                            OutlinedButton(
                                                onClick = onRetry,
                                                modifier = Modifier
                                                    .minimumInteractiveComponentSize()
                                                    .heightIn(min = 48.dp),
                                                shape = RoundedCornerShape(10.dp),
                                                border = BorderStroke(1.dp, PrimaryDark),
                                            ) {
                                                Text(
                                                    text = stringResource(R.string.doctor_dni_retry_btn),
                                                    color = PrimaryDark,
                                                    fontWeight = FontWeight.Bold,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (selectorState.items.isNotEmpty()) {
                Surface(
                    color = AuSurface,
                    border = BorderStroke(1.dp, AuBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    OutlinedButton(
                        onClick = { onOpenQuickAddWithQuery(searchQuery.trim()) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 10.dp)
                            .minimumInteractiveComponentSize()
                            .heightIn(min = 48.dp),
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, PrimaryDark),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = PrimaryDark),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Add,
                            contentDescription = null,
                            tint = PrimaryDark,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = stringResource(
                                if (isBrazil) R.string.reg_patient_quick_add_btn_br
                                else R.string.reg_patient_quick_add_btn_ar,
                            ),
                            color = PrimaryDark,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SelectablePatientRowCard(
    patient: PrescriptionPatientItem,
    isSelected: Boolean,
    isBrazil: Boolean,
    selectedStateText: String,
    notSelectedStateText: String,
    onClick: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = if (isSelected) PrimaryContainer else AuSurface,
        border = BorderStroke(
            width = if (isSelected) 2.dp else 1.dp,
            color = if (isSelected) PrimaryDark else AuInputBorder.copy(alpha = 0.45f),
        ),
        modifier = Modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .heightIn(min = 64.dp)
            .clip(RoundedCornerShape(14.dp))
            .selectable(
                selected = isSelected,
                role = Role.RadioButton,
                onClick = onClick,
            )
            .semantics {
                stateDescription = if (isSelected) selectedStateText else notSelectedStateText
            },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            PatientSmallAvatar(
                fullName = patient.fullName,
                avatarUrl = patient.avatarUrl,
                size = 42.dp,
            )

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = patient.fullName,
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = if (isSelected) FontWeight.ExtraBold else FontWeight.Bold,
                    color = AuTextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )

                val formattedDoc = PatientSearchNormalizer.formatCpfIfApplicable(patient.dni)
                val docLabel = formattedDoc?.let {
                    stringResource(
                        if (isBrazil) R.string.reg_patient_document_prefix_br
                        else R.string.reg_patient_document_prefix_ar,
                        it,
                    )
                }.orEmpty()
                val contactLabel = patient.contact?.takeIf { it.isNotBlank() }?.let {
                    if (docLabel.isNotBlank()) " · $it" else it
                }.orEmpty()
                val metadataLine = (docLabel + contactLabel).ifBlank {
                    stringResource(R.string.doctor_dni_tap_to_select)
                }

                Text(
                    text = metadataLine,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (isSelected) PrimaryDark else AuTextSecondary,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            if (isSelected) {
                Box(
                    modifier = Modifier
                        .size(24.dp)
                        .clip(CircleShape)
                        .background(PrimaryDark),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Default.Check,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(15.dp),
                    )
                }
            } else {
                Box(
                    modifier = Modifier
                        .size(22.dp)
                        .border(1.5.dp, PrimaryDark.copy(alpha = 0.55f), CircleShape),
                )
            }
        }
    }
}

@Composable
fun PatientSmallAvatar(
    fullName: String,
    avatarUrl: String?,
    size: Dp = 42.dp,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(PrimaryContainer),
        contentAlignment = Alignment.Center,
    ) {
        if (!avatarUrl.isNullOrBlank()) {
            AsyncImage(
                model = avatarUrl,
                contentDescription = fullName,
                modifier = Modifier
                    .fillMaxSize()
                    .clip(CircleShape),
                contentScale = ContentScale.Crop,
            )
        } else {
            val initials = fullName
                .trim()
                .split(Regex("\\s+"))
                .filter { it.isNotBlank() }
                .take(2)
                .joinToString("") { it.take(1).uppercase() }
                .ifBlank { "P" }
            Text(
                text = initials,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.ExtraBold,
                color = PrimaryDark,
            )
        }
    }
}

@Composable
fun ShareDocumentToPatientButton(
    patient: PrescriptionPatientItem?,
    documentTitle: String,
    cuir: String,
    context: Context,
    modifier: Modifier = Modifier,
) {
    val contact = patient?.contact?.trim().orEmpty()
    val verifyUrl = "https://www.autamedica.com/verify/$cuir"
    val fallbackName = stringResource(R.string.doctor_dni_share_patient_fallback)
    val patientName = patient?.fullName?.takeIf { it.isNotBlank() } ?: fallbackName
    val shareMessage = stringResource(R.string.doctor_dni_share_message_fmt, patientName, documentTitle, cuir, verifyUrl)

    OutlinedButton(
        onClick = {
            runCatching {
                val digits = contact.filter(Char::isDigit)
                if (digits.length >= 8 && !contact.contains("@")) {
                    val waUri = Uri.parse("https://wa.me/$digits?text=" + Uri.encode(shareMessage))
                    context.startActivity(Intent(Intent.ACTION_VIEW, waUri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } else if (contact.contains("@")) {
                    val mailIntent = Intent(Intent.ACTION_SENDTO).apply {
                        data = Uri.parse("mailto:$contact")
                        putExtra(Intent.EXTRA_SUBJECT, "$documentTitle AutaMedica - $cuir")
                        putExtra(Intent.EXTRA_TEXT, shareMessage)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(mailIntent)
                } else {
                    val sendIntent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, shareMessage)
                    }
                    context.startActivity(Intent.createChooser(sendIntent, documentTitle).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
            }
        },
        modifier = modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .heightIn(min = 48.dp),
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.5.dp, PrimaryDark),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = PrimaryDark),
    ) {
        Icon(Icons.Outlined.Share, contentDescription = null, tint = PrimaryDark, modifier = Modifier.size(18.dp))
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = if (contact.isNotBlank()) {
                stringResource(R.string.doctor_dni_share_direct_btn, contact)
            } else {
                stringResource(R.string.doctor_dni_share_generic_btn)
            },
            fontWeight = FontWeight.ExtraBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

internal fun canSubmitEventualPatientQuickForm(
    dniInput: String,
    contactInput: String,
    manualNameInput: String,
    isBrazil: Boolean,
    isRegisteringDni: Boolean,
): Boolean {
    if (isRegisteringDni) return false
    val digits = dniInput.filter(Char::isDigit)
    val hasValidDocLength = if (isBrazil) digits.length == 11 else digits.length in 7..10
    if (!hasValidDocLength) return false
    if (contactInput.isBlank()) return false
    if (isBrazil && manualNameInput.trim().length < 3) return false
    return true
}
