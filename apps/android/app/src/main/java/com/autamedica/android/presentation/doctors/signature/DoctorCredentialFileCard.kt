package com.autamedica.android.presentation.doctors.signature

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.autamedica.android.data.repository.readDoctorCredential
import com.autamedica.android.domain.model.DoctorCredential
import com.autamedica.android.presentation.doctors.common.credentialFileDetail
import com.autamedica.android.presentation.doctors.common.credentialLabel
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.theme.AuBorder
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.PortalDoctorsAction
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
    Surface(
        color = Color.White,
        shape = RoundedCornerShape(18.dp),
        border = BorderStroke(1.dp, AuBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(credentialLabel(item, state.careCountry), style = MaterialTheme.typography.titleMedium)
            Text(
                file?.let { credentialFileDetail(it) } ?: healthText("Falta cargar", "Falta enviar"),
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
            Text(
                healthText(
                    "Al elegir un archivo lo enviás a revisión privada. PDF, JPG o PNG de hasta 10 MB.",
                    "Ao escolher um arquivo você o envia para análise privada. PDF, JPG ou PNG de até 10 MB.",
                ),
                color = AuTextSecondary,
            )
            if (file != null) Text(healthText(
                "Un nuevo envío reemplaza el archivo y vuelve a iniciar su revisión.",
                "Um novo envio substitui o arquivo e reinicia sua análise.",
            ))
            if (state.fileError == item) {
                Text(
                    healthText(
                        "No pudimos confirmar el envío. Verificá el formato, el tamaño y la conexión antes de reintentar.",
                        "Não foi possível confirmar o envio. Confira o formato, o tamanho e a conexão e tente novamente.",
                    ),
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
                )
            }
            Button(
                onClick = {
                    runCatching { picker.launch(arrayOf("application/pdf", "image/jpeg", "image/png")) }
                        .onFailure { viewModel.onCredentialPickerError(item) }
                },
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                enabled = !reading && state.uploading == null,
                colors = ButtonDefaults.buttonColors(containerColor = PortalDoctorsAction),
            ) {
                Text(when {
                    reading || state.uploading == item -> healthText("Enviando…", "Enviando…")
                    file == null -> healthText("Elegir y enviar archivo", "Escolher e enviar arquivo")
                    else -> healthText("Reemplazar archivo", "Substituir arquivo")
                })
            }
        }
    }
}
