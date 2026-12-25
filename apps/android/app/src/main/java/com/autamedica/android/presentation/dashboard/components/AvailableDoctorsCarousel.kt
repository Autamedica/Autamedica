package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.autamedica.android.R
import com.autamedica.android.domain.model.ClinicalWorkspaceLogic
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.DoctorFeeFormatter
import com.autamedica.android.presentation.health.isPortugueseUi
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlin.math.abs

@Composable
fun AvailableDoctorsCarousel(
    doctors: List<DoctorBookingInfo>,
    isLoading: Boolean,
    onDoctorClick: (DoctorBookingInfo) -> Unit,
    onViewAllClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val listState = rememberLazyListState()
    var isUserInteracting by remember { mutableStateOf(false) }

    LaunchedEffect(listState.isScrollInProgress) {
        if (listState.isScrollInProgress) {
            isUserInteracting = true
            delay(3500L)
            isUserInteracting = false
        }
    }

    LaunchedEffect(isUserInteracting, doctors.size, isLoading) {
        if (isUserInteracting || isLoading || doctors.size <= 1) return@LaunchedEffect
        while (isActive) {
            listState.scrollBy(1.0f)
            delay(28L)
            if (!listState.canScrollForward) {
                listState.scrollToItem(0)
            }
        }
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = stringResource(R.string.patient_home_doctors_title),
                    style = AutamedicaTokens.Typography.Title.copy(fontSize = AutamedicaTokens.Typography.Section.fontSize, lineHeight = AutamedicaTokens.Typography.Section.lineHeight),
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = stringResource(R.string.patient_home_doctors_subtitle),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            val viewAllLabel = stringResource(R.string.patient_home_doctors_view_all)
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .sizeIn(
                        minWidth = AutamedicaTokens.Sizing.MinTouchTarget,
                        minHeight = AutamedicaTokens.Sizing.MinTouchTarget,
                    )
                    .clip(AutamedicaTokens.Shapes.Pill)
                    .clickable(
                        onClickLabel = viewAllLabel,
                        onClick = onViewAllClick,
                    )
                    .padding(horizontal = AutamedicaTokens.Spacing.Xs),
            ) {
                Text(
                    text = viewAllLabel,
                    style = AutamedicaTokens.Typography.BodyStrong.copy(fontSize = AutamedicaTokens.Typography.Body.fontSize),
                    color = AutamedicaTokens.Colors.RxText,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }

        if (doctors.isEmpty() && !isLoading) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = AutamedicaTokens.Shapes.Card,
                color = AutamedicaTokens.Colors.SurfaceSubtle,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.Colors.Border,
                ),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(AutamedicaTokens.Spacing.Md),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = stringResource(R.string.patient_home_doctors_empty),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        } else {
            LazyRow(
                state = listState,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                contentPadding = PaddingValues(vertical = AutamedicaTokens.Spacing.Xxs),
                modifier = Modifier.fillMaxWidth(),
            ) {
                itemsIndexed(doctors, key = { _, doc -> doc.id }) { _, doctor ->
                    DoctorCard(
                        doctor = doctor,
                        onClick = { onDoctorClick(doctor) },
                    )
                }
            }
        }
    }
}

@Composable
private fun DoctorCard(
    doctor: DoctorBookingInfo,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val defaultLicenseLabel = stringResource(R.string.patient_home_doctor_license_default)
    val feeFallback = stringResource(R.string.patient_home_doctor_fee_tbd)

    Surface(
        modifier = modifier
            .width(280.dp)
            .height(212.dp)
            .clip(AutamedicaTokens.Shapes.Dialog)
            .clickable(onClick = onClick),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.Border,
        ),
        shadowElevation = AutamedicaTokens.Elevation.None,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                val fallbackAvatarRes = getDoctorFallbackAvatar(doctor.id, doctor.name)
                Box(
                    modifier = Modifier
                        .size(54.dp)
                        .clip(AutamedicaTokens.Shapes.Card)
                        .background(AutamedicaTokens.Colors.RxSurface),
                    contentAlignment = Alignment.Center,
                ) {
                    if (!doctor.avatarUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = doctor.avatarUrl,
                            contentDescription = doctor.name,
                            contentScale = ContentScale.Crop,
                            placeholder = painterResource(id = fallbackAvatarRes),
                            error = painterResource(id = fallbackAvatarRes),
                            modifier = Modifier.fillMaxSize(),
                        )
                    } else {
                        Image(
                            painter = painterResource(id = fallbackAvatarRes),
                            contentDescription = doctor.name,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = doctor.name,
                            style = AutamedicaTokens.Typography.BodyStrong.copy(
                                fontSize = AutamedicaTokens.Typography.Body.fontSize,
                                lineHeight = AutamedicaTokens.Typography.Body.lineHeight,
                                fontWeight = FontWeight.Bold,
                            ),
                            color = AutamedicaTokens.Colors.TextPrimary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        val isVerified = doctor.sssValidationStatus == "valid" || doctor.sssValidationStatus == "exempt"
                        if (isVerified) {
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                            Icon(
                                imageVector = Icons.Rounded.CheckCircle,
                                contentDescription = stringResource(R.string.patient_home_doctor_verified),
                                tint = AutamedicaTokens.Colors.RxVivid,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }

                    Text(
                        text = ClinicalWorkspaceLogic.localizeSpecialty(doctor.specialty, isPortugueseUi()),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.RxText,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )

                    val formattedLicense = formatLicenseDisplay(
                        rawLicense = doctor.licenseNumber,
                        defaultLabel = defaultLicenseLabel,
                    )
                    if (formattedLicense.isNotBlank()) {
                        Text(
                            text = formattedLicense,
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    if (doctor.isVademecumValidator) {
                        Text(
                            text = stringResource(R.string.patient_home_doctor_vademecum_validator),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.RxText,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (doctor.rankPosition != null) {
                        Text(
                            text = stringResource(
                                R.string.patient_home_doctor_rank_completed,
                                doctor.rankPosition,
                                doctor.completedConsultations,
                            ),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(AutamedicaTokens.Sizing.BorderHairline)
                    .background(AutamedicaTokens.Colors.Border),
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.patient_home_doctor_fee_label),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                    val feeText = doctor.consultationFee?.takeIf { it > 0 }?.let { fee ->
                        DoctorFeeFormatter.format(fee, doctor.careCountry)
                    } ?: feeFallback
                    Text(
                        text = feeText,
                        style = AutamedicaTokens.Typography.BodyStrong.copy(fontWeight = FontWeight.Bold),
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                OutlinedButton(
                    onClick = onClick,
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderInteractive,
                        AutamedicaTokens.Colors.BorderInteractive,
                    ),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = AutamedicaTokens.Colors.Surface,
                        contentColor = AutamedicaTokens.Colors.TextPrimary,
                    ),
                    modifier = Modifier.sizeIn(
                        minWidth = AutamedicaTokens.Sizing.MinTouchTarget,
                        minHeight = AutamedicaTokens.Sizing.ButtonHeight,
                    ),
                    contentPadding = PaddingValues(
                        horizontal = AutamedicaTokens.Spacing.Md,
                        vertical = AutamedicaTokens.Spacing.Xs,
                    ),
                ) {
                    Text(
                        text = stringResource(R.string.patient_home_doctor_book_action),
                        style = AutamedicaTokens.Typography.BodyStrong.copy(fontSize = AutamedicaTokens.Typography.Caption.fontSize),
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

private fun formatLicenseDisplay(
    rawLicense: String?,
    defaultLabel: String,
): String {
    if (rawLicense.isNullOrBlank()) return defaultLabel
    val trimmed = rawLicense.trim()
    if (trimmed.startsWith("PENDING", ignoreCase = true)) {
        return defaultLabel
    }
    val isUuidOrHex = trimmed.contains(Regex("[0-9a-fA-F]{4,}-[0-9a-fA-F]{4,}")) ||
        trimmed.matches(Regex("^[0-9a-fA-F-]{16,}$"))
    if (isUuidOrHex) {
        return defaultLabel
    }
    // Never infer MN vs CRM from UI locale when only unprefixed digits are present.
    if (trimmed.matches(Regex("^\\d{4,8}$"))) {
        return defaultLabel
    }
    return trimmed
}

private fun getDoctorFallbackAvatar(doctorId: String, name: String): Int {
    val clean = name.lowercase()
    val isFemale = clean.contains("dra.") ||
        clean.contains("doctora") ||
        clean.contains("amancay") ||
        clean.contains("layla") ||
        clean.contains("bianca") ||
        clean.contains("bárbara") ||
        clean.contains("barbara") ||
        clean.contains("julieta") ||
        clean.contains("leticia") ||
        clean.contains("camila") ||
        clean.contains("valentina") ||
        clean.contains("sofía") ||
        clean.contains("sofia") ||
        clean.contains("carolina") ||
        clean.contains("mariana") ||
        clean.contains("rachel") ||
        clean.contains("manuela") ||
        clean.contains("lucía") ||
        clean.contains("lucia") ||
        clean.contains("maría") ||
        clean.contains("maria") ||
        clean.contains("victoria") ||
        clean.contains("laura") ||
        clean.contains("ana") ||
        clean.contains("paula") ||
        clean.contains("claudia") ||
        clean.contains("andrea") ||
        clean.contains("natalia") ||
        clean.contains("gabriela") ||
        clean.contains("daniela") ||
        clean.contains("melisa") ||
        clean.contains("melissa")

    val isMale = clean.contains("dr.") ||
        clean.contains("doctor ") ||
        clean.contains("alejandro") ||
        clean.contains("carlos") ||
        clean.contains("lucas") ||
        clean.contains("martín") ||
        clean.contains("martin") ||
        clean.contains("nicolás") ||
        clean.contains("nicolas") ||
        clean.contains("lucio") ||
        clean.contains("laureiro") ||
        clean.contains("tomaz") ||
        clean.contains("davide") ||
        clean.contains("emilio") ||
        clean.contains("maximiliano")

    val hash = abs(doctorId.hashCode() xor name.hashCode())

    return when {
        isFemale && !isMale -> {
            when (hash % 3) {
                0 -> R.drawable.avatar_doctor_f1
                1 -> R.drawable.avatar_doctor_f2
                else -> R.drawable.avatar_doctor_f3
            }
        }
        isMale && !isFemale -> {
            when (hash % 3) {
                0 -> R.drawable.avatar_doctor_m1
                1 -> R.drawable.avatar_doctor_m2
                else -> R.drawable.avatar_doctor_m3
            }
        }
        else -> {
            when (hash % 6) {
                0 -> R.drawable.avatar_doctor_f1
                1 -> R.drawable.avatar_doctor_m1
                2 -> R.drawable.avatar_doctor_f2
                3 -> R.drawable.avatar_doctor_m2
                4 -> R.drawable.avatar_doctor_f3
                else -> R.drawable.avatar_doctor_m3
            }
        }
    }
}
