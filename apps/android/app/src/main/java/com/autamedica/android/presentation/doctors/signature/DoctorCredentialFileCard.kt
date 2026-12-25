package com.autamedica.android.presentation.doctors.signature

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.School
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.autamedica.android.data.repository.readDoctorCredential
import com.autamedica.android.domain.model.DoctorCredential
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.doctors.common.credentialFileDetail
import com.autamedica.android.presentation.doctors.common.credentialLabel
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun DoctorCredentialFileCard(
    item: DoctorCredential,
    state: DoctorSignatureState,
    viewModel: DoctorSignatureViewModel,
) {
    val resolver = LocalContext.current.contentResolver
    val scope = rememberCoroutineScope()
    var reading by remember(item) { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            reading = true
            try {
                val bytes = withContext(Dispatchers.IO) {
                    require(uri.scheme == "content")
                    requireNotNull(resolver.openInputStream(uri)).use(::readDoctorCredential)
                }
                viewModel.uploadCredential(item, bytes)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                viewModel.onCredentialPickerError(item)
            } finally {
                reading = false
            }
        }
    }

    val file = state.files.find { it.kind == item.fileKind }
    val isDegree = item == DoctorCredential.DEGREE
    val icon = if (isDegree) Icons.Rounded.School else Icons.Rounded.CreditCard
    val iconBg = if (isDegree) AutamedicaTokens.Colors.OrdersVivid else AutamedicaTokens.Colors.ImagingVivid
    val borderColor = when (file?.status) {
        "accepted" -> AutamedicaTokens.Colors.SuccessBorder
        "rejected" -> AutamedicaTokens.Colors.DangerBorder
        else -> AutamedicaTokens.Colors.Border
    }
    val statusBg = when (file?.status) {
        "accepted" -> AutamedicaTokens.Colors.CertificateTint
        "rejected" -> AutamedicaTokens.Colors.DangerTint
        null -> AutamedicaTokens.Colors.SurfaceMuted
        else -> AutamedicaTokens.Colors.RxSurface
    }
    val statusFg = when (file?.status) {
        "accepted" -> AutamedicaTokens.Colors.CertificateText
        "rejected" -> AutamedicaTokens.Colors.DangerText
        null -> AutamedicaTokens.Colors.TextMuted
        else -> AutamedicaTokens.Colors.RxText
    }

    Surface(
        color = AutamedicaTokens.Colors.Surface,
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                VividFunctionIconBadge(
                    icon = icon,
                    containerColor = iconBg,
                    size = 40.dp,
                    iconSize = 20.dp,
                    cornerRadius = AutamedicaTokens.Radius.Md,
                )
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    Text(
                        credentialLabel(item, state.careCountry),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Surface(shape = AutamedicaTokens.Shapes.Pill, color = statusBg) {
                        Text(
                            file?.let { credentialFileDetail(it) } ?: healthText("Pendiente", "Pendente"),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = statusFg,
                            modifier = Modifier
                                .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 3.dp)
                                .semantics { liveRegion = LiveRegionMode.Polite },
                        )
                    }
                }
            }
            Text(
                healthText(
                    "PDF, JPG o PNG (máx. 10 MB).",
                    "PDF, JPG ou PNG (máx. 10 MB).",
                ),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
            )
            if (file != null) {
                Text(
                    healthText(
                        "Subir un nuevo archivo reemplaza al anterior.",
                        "Um novo envio substitui o arquivo anterior.",
                    ),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
            if (state.fileError == item) {
                Surface(
                    color = AutamedicaTokens.Colors.DangerTint,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DangerBorder),
                    shape = AutamedicaTokens.Shapes.Tag,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        healthText(
                            "No se pudo subir. Revisá formato, peso o conexión.",
                            "Não foi possível enviar. Confira formato, tamanho ou conexão.",
                        ),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.DangerText,
                        modifier = Modifier
                            .padding(AutamedicaTokens.Spacing.Xs)
                            .semantics { liveRegion = LiveRegionMode.Assertive },
                    )
                }
            }
            Button(
                onClick = {
                    runCatching { picker.launch(arrayOf("application/pdf", "image/jpeg", "image/png")) }
                        .onFailure { viewModel.onCredentialPickerError(item) }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                shape = AutamedicaTokens.Shapes.Pill,
                enabled = !reading && state.uploading == null,
                colors = ButtonDefaults.buttonColors(
                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                    disabledContainerColor = AutamedicaTokens.Colors.DisabledSurface,
                    disabledContentColor = AutamedicaTokens.Colors.DisabledContent,
                ),
            ) {
                Text(
                    when {
                        reading || state.uploading == item -> healthText("Subiendo…", "Enviando…")
                        file == null -> healthText("Subir archivo", "Enviar arquivo")
                        else -> healthText("Reemplazar archivo", "Substituir arquivo")
                    },
                    style = AutamedicaTokens.Typography.BodyStrong,
                )
            }
        }
    }
}
