package com.autamedica.android.presentation.doctors.common

import android.content.res.Configuration
import android.view.ContextThemeWrapper
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Badge
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.autamedica.android.domain.model.DoctorAccess
import com.autamedica.android.domain.model.DoctorAccessError
import com.autamedica.android.domain.model.DoctorAccessStatus
import com.autamedica.android.domain.model.DoctorCredential
import com.autamedica.android.domain.model.DoctorCredentialFile
import com.autamedica.android.domain.model.DoctorEligibility
import com.autamedica.android.domain.model.DoctorProfile
import com.autamedica.android.domain.model.isProvisionalLicense
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.PortalDoctorsAction
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** A null target opens initial enrollment, a named target opens the corresponding editor. */
internal val LocalDoctorCredentialEditor = staticCompositionLocalOf<(DoctorCredential?) -> Unit> {
    { error("Doctor credential navigation unavailable") }
}

internal fun doctorLanguageTag(country: String?): String = when (country) {
    "BR" -> "pt-BR"
    "AR" -> "es-AR"
    else -> "es"
}

/** Scoped to the doctor workspace, including stringResource and date formatting. */
@Composable
internal fun DoctorLocale(country: String?, content: @Composable () -> Unit) {
    val base = LocalContext.current
    val config = LocalConfiguration.current
    val localized = remember(base, config, country) {
        ContextThemeWrapper(base, 0).apply {
            applyOverrideConfiguration(Configuration(config).apply {
                setLocale(Locale.forLanguageTag(doctorLanguageTag(country)))
            })
        }
    }
    CompositionLocalProvider(
        LocalContext provides localized,
        LocalConfiguration provides localized.resources.configuration,
        content = content,
    )
}

@Composable
internal fun RefreshDoctorOnReturn(refresh: () -> Unit) {
    val owner = LocalLifecycleOwner.current
    val currentRefresh = androidx.compose.runtime.rememberUpdatedState(refresh)
    // NavHost detaches an off-screen destination. Save the first resume across
    // disposal so returning from an editor always re-reads the server decision.
    val hasResumed = rememberSaveable { mutableStateOf(false) }
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (hasResumed.value) currentRefresh.value()
                hasResumed.value = true
            }
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
}

@Composable
internal fun DoctorAccessScreen(
    access: DoctorAccess,
    onRetry: () -> Unit,
    onBack: (() -> Unit)? = null,
    forDocuments: Boolean = false,
    forPrescription: Boolean = false,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier.fillMaxSize().background(Color.White).safeDrawingPadding()
            .verticalScroll(rememberScrollState()).padding(16.dp),
    ) {
        if (onBack != null) TextButton(onClick = onBack) { Text(healthText("Volver", "Voltar")) }
        DoctorAccessPanel(access, onRetry, forDocuments = forDocuments, forPrescription = forPrescription)
    }
}

/** A failed eligibility read has a retry path, even if the page loaded successfully. */
@Composable
internal fun DoctorDocumentBlock(
    eligibility: DoctorEligibility?,
    loading: Boolean,
    onRetry: () -> Unit,
    onBack: (() -> Unit)?,
    prescription: Boolean = false,
) {
    val access = if (loading) DoctorAccess.loading()
    else eligibility?.access ?: DoctorAccess.error(DoctorAccessError.APPROVAL)
    DoctorAccessScreen(access, onRetry, onBack, forDocuments = true, forPrescription = prescription)
}

@Composable
internal fun DoctorAccessPanel(
    access: DoctorAccess,
    onRetry: () -> Unit,
    profileMode: Boolean = false,
    forDocuments: Boolean = false,
    forPrescription: Boolean = false,
) {
    val doctor = access.profile
    val openEditor = LocalDoctorCredentialEditor.current
    val needsEnrollment = doctor?.licenseNumber.isProvisionalLicense() || doctor?.countryCode == null
    val title = when (access.status) {
        DoctorAccessStatus.LOADING -> healthText("Consultando tu perfil médico…", "Consultando seu perfil médico…")
        DoctorAccessStatus.ERROR -> healthText("No pudimos verificar tu identidad médica", "Não foi possível verificar sua identidade médica")
        DoctorAccessStatus.IRREGULAR -> healthText("Credenciales para revisar", "Credenciais a corrigir")
        DoctorAccessStatus.CREDENTIALS_REQUIRED -> healthText("Completá tus credenciales", "Complete suas credenciais")
        DoctorAccessStatus.PENDING_REVIEW -> healthText("En revisión administrativa", "Em análise pela administração")
        DoctorAccessStatus.APPROVED -> if (forDocuments) {
            healthText("Faltan datos para emitir", "Faltam dados para emitir")
        } else healthText("Perfil médico aprobado", "Perfil médico aprovado")
    }
    Surface(
        color = Color.White, border = BorderStroke(1.dp, Color(0xFFBAE6FD)),
        shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Icon(Icons.Outlined.Badge, contentDescription = null, tint = PortalDoctorsAction)
                Text(
                    title, style = MaterialTheme.typography.titleLarge, color = AuTextPrimary,
                    fontWeight = FontWeight.Bold, modifier = Modifier.semantics { heading() },
                )
            }
            if (access.status == DoctorAccessStatus.LOADING) {
                CircularProgressIndicator(color = PortalDoctorsAction)
                return@Column
            }
            if (access.failure != null) {
                Text(doctorAccessProblem(access.failure), color = AuTextSecondary)
            } else {
                Text(doctorAccessExplanation(access, forDocuments), color = AuTextSecondary)
                Text(
                    when (doctor?.countryCode) {
                        "AR" -> "Argentina · Español"
                        "BR" -> "Brasil · Português"
                        else -> healthText("País de atención por definir · Español", "País de atendimento a definir · Português")
                    },
                    style = MaterialTheme.typography.titleSmall, color = Color(0xFF0369A1),
                )
                if (profileMode) {
                    val total = access.totalChecks
                    val done = access.completedChecks
                    Text(
                        healthText(
                            "Perfil profesional ${access.completionPercent}% · $done de $total, incluida la aprobación",
                            "Perfil profissional ${access.completionPercent}% · $done de $total, incluindo a aprovação",
                        ),
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                doctor?.lastCheckedAt?.let { date ->
                    Text(healthText("Última revisión", "Última análise") + " · " + shortDate(date))
                }
                if (needsEnrollment) {
                    Text(healthText(
                        "Primero guardá el país, la matrícula y la especialidad. Después podés adjuntar los archivos.",
                        "Primeiro salve o país, o registro e a especialidade. Depois anexe os arquivos.",
                    ))
                    OutlinedButton(onClick = { openEditor(null) }, modifier = Modifier.fillMaxWidth()) {
                        Text(healthText("Cargar datos profesionales", "Cadastrar dados profissionais"))
                    }
                }
                for (item in access.credentials) {
                    val missing = item in access.missing
                    if (forDocuments && access.canPractice && item !in access.missingForIssuance(forPrescription)) continue
                    HorizontalDivider(color = Color(0xFFE0F2FE))
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable(role = Role.Button) { openEditor(if (needsEnrollment) null else item) }
                            .heightIn(min = 56.dp).padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(credentialLabel(item, doctor?.countryCode), fontWeight = FontWeight.SemiBold)
                            Text(
                                credentialDetail(item, doctor, missing),
                                color = if (missing) Color(0xFF0369A1) else AuTextSecondary,
                                style = MaterialTheme.typography.bodyMedium,
                            )
                        }
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = PortalDoctorsAction)
                    }
                }
            }
            if (!access.canPractice || profileMode || forDocuments) {
                OutlinedButton(onClick = onRetry, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text(if (access.failure != null) healthText("Reintentar", "Tentar novamente")
                    else healthText("Actualizar estado", "Atualizar situação"))
                }
            }
            DoctorSupport()
        }
    }
}

@Composable
internal fun DoctorSupport() {
    val handler = LocalUriHandler.current
    val email = "soporte@autamedica.com"
    SelectionContainer {
        TextButton(onClick = { runCatching { handler.openUri("mailto:$email") } }) {
            Text(healthText("Soporte", "Suporte") + " · " + email, color = Color(0xFF0369A1))
        }
    }
}

@Composable
private fun doctorAccessProblem(error: DoctorAccessError): String = when (error) {
    DoctorAccessError.SESSION -> healthText(
        "No pudimos confirmar tu sesión. Volvé a ingresar o contactá a soporte.",
        "Não foi possível confirmar sua sessão. Entre novamente ou fale com o suporte.",
    )
    DoctorAccessError.TIMEOUT -> healthText(
        "La consulta tardó demasiado. Revisá tu conexión y reintentá.",
        "A consulta demorou demais. Confira a conexão e tente novamente.",
    )
    DoctorAccessError.IDENTITY -> healthText(
        "La ficha profesional no coincide con tu sesión. Reintentá o pedí ayuda a soporte.",
        "O cadastro profissional não corresponde à sua sessão. Tente novamente ou fale com o suporte.",
    )
    DoctorAccessError.APPROVAL, DoctorAccessError.PROFILE -> healthText(
        "No se pudo leer tu ficha o confirmar los permisos de acceso. Las acciones clínicas quedan bloqueadas hasta verificarla.",
        "Não foi possível ler seu cadastro ou confirmar as permissões. As ações clínicas ficam bloqueadas até a verificação.",
    )
}

@Composable
private fun doctorAccessExplanation(access: DoctorAccess, forDocuments: Boolean): String = when (access.status) {
    DoctorAccessStatus.CREDENTIALS_REQUIRED -> healthText(
        "Revisá los datos que faltan. Para atender, registrar pacientes, enviar mensajes o emitir documentos necesitás aprobación.",
        "Confira o que falta. Para atender, cadastrar pacientes, enviar mensagens ou emitir documentos é necessária a aprovação.",
    )
    DoctorAccessStatus.PENDING_REVIEW -> healthText(
        "Tus datos están enviados. La administración debe validar la matrícula antes de habilitar las acciones clínicas.",
        "Seus dados foram enviados. A administração precisa validar o registro antes de liberar as ações clínicas.",
    )
    DoctorAccessStatus.IRREGULAR -> when (access.profile?.verificationStatus) {
        "rejected" -> healthText("Matrícula rechazada. Corregí los datos para una nueva revisión.", "Registro rejeitado. Corrija os dados para uma nova análise.")
        "suspended", "cassado", "revoked" -> healthText("Matrícula suspendida o revocada. Contactá a soporte.", "Registro suspenso ou cassado. Fale com o suporte.")
        else -> healthText(
            "No hay una habilitación vigente para estos datos. Revisá las observaciones o contactá a soporte.",
            "Não há autorização vigente para estes dados. Confira as observações ou fale com o suporte.",
        )
    }
    DoctorAccessStatus.APPROVED -> if (forDocuments) {
        healthText("Completá los requisitos de emisión en tu perfil profesional.", "Complete os requisitos de emissão no perfil profissional.")
    } else healthText(
        "Matrícula habilitada. Podés revisar y actualizar tus datos.",
        "Registro habilitado. Você pode revisar e atualizar seus dados.",
    )
    else -> ""
}

@Composable
internal fun credentialLabel(item: DoctorCredential, country: String?): String = when (item) {
    DoctorCredential.LICENSE -> if (country == "BR") "CRM / UF" else healthText("Matrícula MN o MP", "Registro profissional")
    DoctorCredential.SPECIALTY -> healthText("Especialidad", "Especialidade")
    DoctorCredential.IDENTITY -> healthText("Documento de identidad", "Documento de identidade")
    DoctorCredential.DEGREE -> healthText("Título o credencial profesional", "Diploma ou carteira profissional")
    DoctorCredential.STAMP -> healthText("Sello", "Carimbo")
    DoctorCredential.SIGNATURE -> healthText("Firma gráfica", "Assinatura gráfica")
    DoctorCredential.ADDRESS -> healthText("Domicilio profesional", "Endereço profissional")
    DoctorCredential.REFEPS -> "REFEPS"
    DoctorCredential.CPF -> "CPF"
}

@Composable
private fun credentialDetail(item: DoctorCredential, doctor: DoctorProfile?, missing: Boolean): String {
    val file = doctor?.credentialFiles?.find { it.kind == item.fileKind }
    if (file != null) return credentialFileDetail(file)
    if (doctor == null || missing) return healthText("Falta cargar", "Falta enviar")
    val received = healthText("Cargado", "Enviado")
    return when (item) {
        DoctorCredential.LICENSE -> {
            val type = doctor.licenseType?.takeUnless { doctor.licenseNumber.startsWith(it, ignoreCase = true) }
            val number = listOfNotNull(type, doctor.licenseNumber, doctor.ufBrazil)
                .filter(String::isNotBlank).joinToString(" ")
            val review = when {
                doctor.guardApproved == true -> healthText("Habilitada", "Habilitado")
                doctor.verificationStatus == "rejected" -> healthText("Rechazada", "Rejeitado")
                doctor.verificationStatus in setOf("pending", "pending_review") -> healthText("En revisión", "Em análise")
                else -> healthText("Sin habilitación", "Sem autorização")
            }
            val date = doctor.credentialSubmittedAt?.let { " · " + shortDate(it) }.orEmpty()
            "$number · $review$date"
        }
        DoctorCredential.SPECIALTY -> doctor.specialty
        DoctorCredential.ADDRESS -> doctor.professionalAddress.orEmpty()
        DoctorCredential.REFEPS -> doctor.refepsId.orEmpty()
        DoctorCredential.CPF -> "•••.•••.•••-" + doctor.cpf.orEmpty().takeLast(2)
        else -> received
    }
}

@Composable
internal fun credentialFileDetail(file: DoctorCredentialFile): String {
    val label = when (file.status) {
        "accepted" -> healthText("Aceptado", "Aceito")
        "rejected" -> healthText("Volvé a cargar", "Envie novamente") + " · " + file.correctionReason.orEmpty()
        else -> healthText("En revisión", "Em análise")
    }
    return label + " · " + shortDate(file.reviewedAt ?: file.submittedAt)
}

private fun shortDate(value: String): String =
    runCatching { LocalDate.parse(value.take(10)).format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) }.getOrDefault("")
