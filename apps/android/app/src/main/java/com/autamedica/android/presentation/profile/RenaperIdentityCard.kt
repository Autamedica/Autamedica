package com.autamedica.android.presentation.profile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.RenaperBlockReason
import com.autamedica.android.domain.model.RenaperIdentity
import com.autamedica.android.domain.model.RenaperLookupPolicy
import com.autamedica.android.domain.model.RenaperSexId
import com.autamedica.android.presentation.common.AuCheckbox
import com.autamedica.android.presentation.common.AuRadioButton
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Argentina-only patient identity lookup. Input and preview stay in Compose
 * memory; the server owns masking and persists official status in Postgres.
 */
@Composable
fun RenaperIdentityCard(
    patient: PatientProfileSnapshot,
    loading: Boolean,
    identity: RenaperIdentity?,
    errorStatus: Int?,
    dniSavedNotice: Boolean = false,
    onEditDni: () -> Unit = {},
    onLookup: (RenaperSexId) -> Unit,
    onClear: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val registeredSex = RenaperLookupPolicy.registeredSex(patient)
    var sex by remember { mutableStateOf<RenaperSexId?>(registeredSex) }
    var consent by remember { mutableStateOf(false) }

    LaunchedEffect(registeredSex, dniSavedNotice) {
        if (registeredSex != null && (sex == null || dniSavedNotice)) {
            sex = registeredSex
        }
    }

    val isLocked = RenaperLookupPolicy.isIdentityLocked(patient)
    val maskedDni = RenaperLookupPolicy.maskedDni(patient)
    val blockReason = RenaperLookupPolicy.blockReason(patient, sex)
    val defaultCoverageSource = stringResource(R.string.renaper_coverage_source_default)

    Surface(
        modifier = modifier.fillMaxWidth(),
        color = Color.White,
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Text(
                text = stringResource(R.string.renaper_title),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = stringResource(R.string.renaper_notice),
                style = MaterialTheme.typography.bodySmall,
            )

            if (patient.identityStatus == "verified_renaper") {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = Color(0xFFF0FDF4),
                    border = BorderStroke(1.dp, Color(0xFFBBF7D0)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        Text(
                            text = stringResource(R.string.renaper_status_recorded_title),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFF166534),
                        )
                        Text(
                            text = stringResource(R.string.renaper_status_recorded_notice),
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFF166534),
                        )
                        val persistedCoverageText = if (!patient.pucoCoverageName.isNullOrBlank()) {
                            stringResource(
                                R.string.renaper_coverage_with_source,
                                defaultCoverageSource,
                                patient.pucoCoverageName,
                            )
                        } else {
                            stringResource(
                                R.string.renaper_coverage_none_with_source,
                                defaultCoverageSource,
                            )
                        }
                        Text(
                            text = persistedCoverageText,
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFF166534),
                        )
                    }
                }
            }

            if (dniSavedNotice) {
                Surface(
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
                    color = Color(0xFFF0FDF4),
                    border = BorderStroke(1.dp, Color(0xFFBBF7D0)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = stringResource(R.string.renaper_dni_saved_notice),
                        style = MaterialTheme.typography.bodySmall,
                        color = Color(0xFF166534),
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                    )
                }
            }

            // The client never accepts a free-text DNI for the RENAPER lookup itself.
            // It reads only the patient's saved document and offers an explicit profile editor when unlocked.
            if (maskedDni == null) {
                Text(
                    text = stringResource(R.string.renaper_dni_missing),
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
                if (!isLocked) {
                    OutlinedButton(
                        onClick = onEditDni,
                        enabled = !loading,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Edit,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(stringResource(R.string.renaper_register_dni_action))
                    }
                }
            } else {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Text(
                        text = stringResource(R.string.renaper_dni_registered, maskedDni),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    if (!isLocked) {
                        OutlinedButton(
                            onClick = onEditDni,
                            enabled = !loading,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Edit,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(stringResource(R.string.renaper_edit_dni_action))
                        }
                    }
                }
            }

            if (blockReason == RenaperBlockReason.MISSING_REGISTERED_SEX) {
                Text(
                    text = stringResource(R.string.renaper_registered_sex_missing),
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
                if (!isLocked) {
                    OutlinedButton(
                        onClick = onEditDni,
                        enabled = !loading,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Edit,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(stringResource(R.string.renaper_register_sex_action))
                    }
                }
            }

            Text(
                text = stringResource(R.string.renaper_sex_label),
                style = MaterialTheme.typography.bodyMedium,
            )
            listOf(
                RenaperSexId.FEMALE to R.string.renaper_sex_female,
                RenaperSexId.MALE to R.string.renaper_sex_male,
                RenaperSexId.OTHER to R.string.renaper_sex_other,
            ).forEach { (value, label) ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(enabled = !loading) {
                            sex = value
                            onClear()
                        },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    AuRadioButton(
                        selected = sex == value,
                        enabled = !loading,
                        onClick = {
                            sex = value
                            onClear()
                        },
                    )
                    Text(
                        text = stringResource(label),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }

            if (blockReason == RenaperBlockReason.SEX_MISMATCH && registeredSex != null) {
                val registeredSexLabel = stringResource(sexLabelRes(registeredSex))
                Text(
                    text = stringResource(R.string.renaper_sex_mismatch_hint, registeredSexLabel),
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                AuCheckbox(
                    checked = consent,
                    enabled = !loading,
                    onCheckedChange = {
                        consent = it
                        onClear()
                    },
                )
                Text(
                    text = stringResource(R.string.renaper_consent),
                    style = MaterialTheme.typography.bodySmall,
                )
            }

            Button(
                onClick = {
                    val selectedSex = sex ?: return@Button
                    onLookup(selectedSex)
                },
                enabled = !loading && consent && (sex?.let { RenaperLookupPolicy.canQuery(patient, it) } == true),
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (loading) {
                    AuSpinner(strokeWidth = 2.dp, size = 18.dp)
                } else {
                    Text(stringResource(R.string.renaper_action))
                }
            }

            if (errorStatus != null) {
                val errorMessage = when (errorStatus) {
                    400 -> R.string.renaper_error_invalid
                    401 -> R.string.renaper_error_auth
                    403 -> R.string.renaper_error_scope
                    409 -> R.string.renaper_error_mismatch
                    429 -> R.string.renaper_error_limit
                    503, 504 -> R.string.renaper_error_unavailable
                    else -> R.string.renaper_error_default
                }
                Text(
                    text = stringResource(errorMessage),
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
            }

            if (identity != null) {
                RenaperResultDetails(
                    identity = identity,
                    defaultCoverageSource = defaultCoverageSource,
                )
            }
        }
    }
}

@Composable
private fun RenaperResultDetails(
    identity: RenaperIdentity,
    defaultCoverageSource: String,
) {
    val notProvided = stringResource(R.string.renaper_field_not_provided)

    Surface(
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = Color(0xFFF8FAFC),
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Text(
                text = stringResource(R.string.renaper_data_matched),
                fontWeight = FontWeight.SemiBold,
                style = MaterialTheme.typography.bodyMedium,
            )
            Text(
                text = stringResource(R.string.renaper_identity_not_verified),
                style = MaterialTheme.typography.bodySmall,
            )

            // Access conditions banner (paid/full vs unpaid/partial server masking)
            Surface(
                shape = com.autamedica.android.presentation.theme.AutamedicaTokens.Shapes.Tag,
                color = if (identity.hasPaid) com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxSurface else com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.WarningSurface,
                border = BorderStroke(
                    1.dp,
                    if (identity.hasPaid) com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxBorder else com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.WarningBorder,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = stringResource(
                        if (identity.hasPaid) R.string.renaper_access_full
                        else R.string.renaper_access_partial,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = if (identity.hasPaid) com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.RxText else com.autamedica.android.presentation.theme.AutamedicaTokens.Colors.WarningContent,
                    modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                )
            }

            if (identity.identityStatus == "mismatch") {
                Text(
                    text = stringResource(R.string.renaper_status_mismatch),
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
            }

            val name = listOf(identity.firstName, identity.lastName)
                .filter(String::isNotBlank)
                .joinToString(" ")
            if (name.isNotBlank()) {
                Text(
                    text = stringResource(R.string.renaper_name, name),
                    style = MaterialTheme.typography.bodySmall,
                )
            }

            // CUIL, birth date, and registral sex shown under server access conditions
            Text(
                text = stringResource(
                    R.string.renaper_cuil,
                    identity.cuil.ifBlank { notProvided },
                ),
                style = MaterialTheme.typography.bodySmall,
            )
            Text(
                text = stringResource(
                    R.string.renaper_birth_date,
                    identity.birthDate.ifBlank { notProvided },
                ),
                style = MaterialTheme.typography.bodySmall,
            )
            val genderLabel = localizedGenderFromProvider(identity.gender) ?: notProvided
            Text(
                text = stringResource(R.string.renaper_gender_value, genderLabel),
                style = MaterialTheme.typography.bodySmall,
            )

            // Coverage: always identify both result and source (e.g. PUCO)
            val coverageSource = identity.coverageSource?.takeIf { it.isNotBlank() } ?: defaultCoverageSource
            val coverageText = if (!identity.coverageName.isNullOrBlank()) {
                val rnosSuffix = identity.coverageRnos?.takeIf { it.isNotBlank() }?.let { " · RNOS $it" }.orEmpty()
                stringResource(
                    R.string.renaper_coverage_with_source,
                    coverageSource,
                    identity.coverageName + rnosSuffix,
                )
            } else {
                stringResource(R.string.renaper_coverage_none_with_source, coverageSource)
            }
            Text(
                text = coverageText,
                style = MaterialTheme.typography.bodySmall,
            )

            // Official domicile: clearly state protected address when present, or absent
            Text(
                text = if (identity.maskedAddress.isNotBlank()) {
                    stringResource(R.string.renaper_address, identity.maskedAddress)
                } else {
                    stringResource(R.string.renaper_address_unavailable)
                },
                style = MaterialTheme.typography.bodySmall,
            )

            // Official photo: clearly distinguish restricted preview vs not provided by RENAPER.
            // Never decode, display, or download RENAPER image bytes here.
            if (identity.photoAvailable) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    Box(
                        modifier = Modifier
                            .size(56.dp)
                            .background(
                                MaterialTheme.colorScheme.surfaceVariant,
                                RoundedCornerShape(AutamedicaTokens.Radius.Md),
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Person,
                            contentDescription = null,
                            modifier = Modifier.size(30.dp),
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Icon(
                            imageVector = Icons.Outlined.Lock,
                            contentDescription = null,
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .padding(AutamedicaTokens.Spacing.Xxs)
                                .size(15.dp),
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = stringResource(R.string.renaper_photo_hidden),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            text = stringResource(R.string.renaper_photo_preview_note),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            } else {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Info,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        text = stringResource(R.string.renaper_photo_unavailable),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            if (identity.checkedAt.isNotBlank()) {
                Text(
                    text = stringResource(R.string.renaper_checked_at, identity.checkedAt),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

private fun sexLabelRes(sex: RenaperSexId): Int = when (sex) {
    RenaperSexId.FEMALE -> R.string.renaper_sex_female
    RenaperSexId.MALE -> R.string.renaper_sex_male
    RenaperSexId.OTHER -> R.string.renaper_sex_other
}

@Composable
private fun localizedGenderFromProvider(raw: String): String? = when (raw.trim().lowercase()) {
    "female", "f", "femenino", "feminino" -> stringResource(R.string.renaper_sex_female)
    "male", "m", "masculino" -> stringResource(R.string.renaper_sex_male)
    "other", "x", "otro", "outro" -> stringResource(R.string.renaper_sex_other)
    else -> null
}
