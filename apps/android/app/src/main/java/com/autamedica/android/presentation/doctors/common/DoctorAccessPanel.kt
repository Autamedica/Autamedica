package com.autamedica.android.presentation.doctors.common

import android.content.res.Configuration
import android.view.ContextThemeWrapper
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Badge
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.MedicalServices
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.School
import androidx.compose.material.icons.rounded.SupportAgent
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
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
import com.autamedica.android.domain.model.formatDoctorCredentialLabel
import com.autamedica.android.domain.model.isProvisionalLicense
import com.autamedica.android.domain.model.resolveDoctorActivationChecklist
import com.autamedica.android.presentation.health.healthText
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** A null target opens initial enrollment, a named target opens the corresponding editor. */
internal val LocalDoctorCredentialEditor = staticCompositionLocalOf<(DoctorCredential?) -> Unit> {
    { error("Doctor credential navigation unavailable") }
}

/** Opens a named multi-card section in DoctorSignatureScreen (e.g. visual signature + stamp). */
internal val LocalDoctorSignatureSectionNavigator = staticCompositionLocalOf<(String) -> Unit> {
    {}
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
    phone: String? = null,
    sssMatriculaNacional: String? = null,
    onEditWhatsAppPhone: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background)
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(AutamedicaTokens.Spacing.Md),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        if (onBack != null) {
            TextButton(
                onClick = onBack,
                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                )
                Spacer(Modifier.width(AutamedicaTokens.Spacing.Xxs))
                Text(
                    healthText("Volver", "Voltar"),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            }
        }
        DoctorAccessPanel(
            access = access,
            onRetry = onRetry,
            forDocuments = forDocuments,
            forPrescription = forPrescription,
            phone = phone,
            sssMatriculaNacional = sssMatriculaNacional,
            onEditWhatsAppPhone = onEditWhatsAppPhone,
        )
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

private data class AccessVisualStyle(
    val icon: ImageVector,
    val badgeColor: Color,
    val surfaceColor: Color,
    val borderColor: Color,
    val accentTextColor: Color,
)

@Composable
private fun accessVisualStyle(status: DoctorAccessStatus): AccessVisualStyle = when (status) {
    DoctorAccessStatus.APPROVED -> AccessVisualStyle(
        icon = Icons.Rounded.VerifiedUser,
        badgeColor = AutamedicaTokens.Colors.CertificateVivid,
        surfaceColor = AutamedicaTokens.Colors.CertificateTint,
        borderColor = AutamedicaTokens.Colors.SuccessBorder,
        accentTextColor = AutamedicaTokens.Colors.CertificateText,
    )
    DoctorAccessStatus.PENDING_REVIEW -> AccessVisualStyle(
        icon = Icons.Rounded.Schedule,
        badgeColor = AutamedicaTokens.Colors.RxVivid,
        surfaceColor = AutamedicaTokens.Colors.RxSurface,
        borderColor = AutamedicaTokens.Colors.RxBorder,
        accentTextColor = AutamedicaTokens.Colors.RxText,
    )
    DoctorAccessStatus.CREDENTIALS_REQUIRED -> AccessVisualStyle(
        icon = Icons.Rounded.Badge,
        badgeColor = AutamedicaTokens.Colors.BrandCeleste,
        surfaceColor = AutamedicaTokens.Colors.RxSurface,
        borderColor = AutamedicaTokens.Colors.RxBorder,
        accentTextColor = AutamedicaTokens.Colors.RxText,
    )
    DoctorAccessStatus.IRREGULAR, DoctorAccessStatus.ERROR -> AccessVisualStyle(
        icon = Icons.Rounded.ErrorOutline,
        badgeColor = AutamedicaTokens.Colors.DangerVivid,
        surfaceColor = AutamedicaTokens.Colors.DangerTint,
        borderColor = AutamedicaTokens.Colors.DangerBorder,
        accentTextColor = AutamedicaTokens.Colors.DangerText,
    )
    DoctorAccessStatus.LOADING -> AccessVisualStyle(
        icon = Icons.Rounded.Badge,
        badgeColor = AutamedicaTokens.Colors.BrandCeleste,
        surfaceColor = AutamedicaTokens.Colors.RxSurface,
        borderColor = AutamedicaTokens.Colors.RxBorder,
        accentTextColor = AutamedicaTokens.Colors.RxText,
    )
}

private fun credentialVisual(item: DoctorCredential): Pair<ImageVector, Color> = when (item) {
    DoctorCredential.LICENSE -> Icons.Rounded.Badge to AutamedicaTokens.Colors.RxVivid
    DoctorCredential.SPECIALTY -> Icons.Rounded.MedicalServices to AutamedicaTokens.Colors.OrdersVivid
    DoctorCredential.IDENTITY -> Icons.Rounded.CreditCard to AutamedicaTokens.Colors.ImagingVivid
    DoctorCredential.DEGREE -> Icons.Rounded.School to AutamedicaTokens.Colors.OrdersVivid
    DoctorCredential.STAMP -> Icons.Rounded.Verified to AutamedicaTokens.Colors.CertificateVivid
    DoctorCredential.SIGNATURE -> Icons.Rounded.Edit to AutamedicaTokens.Colors.RxVivid
    DoctorCredential.ADDRESS -> Icons.Rounded.LocationOn to AutamedicaTokens.Colors.ImagingVivid
    DoctorCredential.REFEPS -> Icons.Rounded.VerifiedUser to AutamedicaTokens.Colors.CertificateVivid
    DoctorCredential.CPF -> Icons.Rounded.Fingerprint to AutamedicaTokens.Colors.RxVivid
}

@Composable
internal fun DoctorAccessPanel(
    access: DoctorAccess,
    onRetry: () -> Unit,
    profileMode: Boolean = false,
    forDocuments: Boolean = false,
    forPrescription: Boolean = false,
    phone: String? = null,
    sssMatriculaNacional: String? = null,
    onEditWhatsAppPhone: (() -> Unit)? = null,
) {
    val doctor = access.profile
    val openEditor = LocalDoctorCredentialEditor.current
    val openSignatureSection = LocalDoctorSignatureSectionNavigator.current
    val needsEnrollment = doctor?.licenseNumber.isProvisionalLicense() || doctor?.countryCode == null
    val visual = accessVisualStyle(access.status)
    val title = when (access.status) {
        DoctorAccessStatus.LOADING -> healthText("Cargando tu perfil…", "Carregando seu perfil…")
        DoctorAccessStatus.ERROR -> healthText("No pudimos cargar tu perfil", "Não foi possível carregar seu perfil")
        DoctorAccessStatus.IRREGULAR -> healthText("Revisá tus credenciales", "Revise suas credenciais")
        DoctorAccessStatus.CREDENTIALS_REQUIRED -> healthText("Completá tu perfil médico", "Complete seu perfil médico")
        DoctorAccessStatus.PENDING_REVIEW -> healthText("En revisión", "Em análise")
        DoctorAccessStatus.APPROVED -> if (forDocuments) {
            healthText("Completá estos datos para emitir", "Complete estes dados para emitir")
        } else healthText("Perfil habilitado", "Perfil habilitado")
    }

    Surface(
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, visual.borderColor),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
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
                    icon = visual.icon,
                    containerColor = visual.badgeColor,
                    size = 44.dp,
                    iconSize = 22.dp,
                    cornerRadius = AutamedicaTokens.Radius.Md,
                )
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        title,
                        style = AutamedicaTokens.Typography.Title,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    if (access.status != DoctorAccessStatus.LOADING && access.failure == null) {
                        val countryTag = when (doctor?.countryCode) {
                            "AR" -> "AR · Español"
                            "BR" -> "BR · Português"
                            else -> healthText("País por definir", "País a definir")
                        }
                        Surface(
                            shape = AutamedicaTokens.Shapes.Pill,
                            color = visual.surfaceColor,
                        ) {
                            Text(
                                countryTag,
                                style = AutamedicaTokens.Typography.Caption,
                                fontWeight = FontWeight.SemiBold,
                                color = visual.accentTextColor,
                                modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = 3.dp),
                            )
                        }
                    }
                }
            }

            if (access.status == DoctorAccessStatus.LOADING) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = AutamedicaTokens.Spacing.Xs),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    AuSpinner(
                        color = AutamedicaTokens.Colors.BrandCeleste,
                        strokeWidth = 2.5.dp,
                        size = 22.dp,
                    )
                    Text(
                        healthText("Un momento…", "Um instante…"),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
                return@Column
            }

            if (access.failure != null) {
                Surface(
                    color = AutamedicaTokens.Colors.DangerTint,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.DangerBorder),
                    shape = AutamedicaTokens.Shapes.Card,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        doctorAccessProblem(access.failure),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.DangerText,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                    )
                }
            } else {
                Text(
                    doctorAccessExplanation(access, forDocuments),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )

                if (profileMode) {
                    val total = access.totalChecks
                    val done = access.completedChecks
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(AutamedicaTokens.Shapes.Card)
                            .background(AutamedicaTokens.Colors.SurfaceSubtle)
                            .padding(AutamedicaTokens.Spacing.Sm),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                healthText("Avance de perfil", "Progresso do perfil"),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                            Text(
                                "${access.completionPercent}%",
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = visual.accentTextColor,
                            )
                        }
                        LinearProgressIndicator(
                            progress = { (access.completionPercent / 100f).coerceIn(0f, 1f) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(8.dp)
                                .clip(AutamedicaTokens.Shapes.Pill),
                            color = visual.badgeColor,
                            trackColor = AutamedicaTokens.Colors.Border,
                        )
                        Text(
                            healthText("$done de $total listos", "$done de $total prontos"),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                }

                doctor?.lastCheckedAt?.let { date ->
                    Text(
                        healthText("Revisado el", "Revisado em") + " " + shortDate(date),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                    )
                }

                if (!forDocuments) {
                    val activationChecklist = resolveDoctorActivationChecklist(
                        access = access,
                        phone = phone,
                        sssMatriculaNacional = sssMatriculaNacional,
                    )
                    DoctorActivationChecklistCard(
                        checklist = activationChecklist,
                        onEditWhatsAppPhone = {
                            if (onEditWhatsAppPhone != null) {
                                onEditWhatsAppPhone()
                            } else {
                                openEditor(null)
                            }
                        },
                        onOpenSignatureAndStamp = {
                            if (needsEnrollment) {
                                openEditor(null)
                            } else {
                                openSignatureSection(DOCTOR_SIGNATURE_SECTION_VISUAL_ASSETS)
                            }
                        },
                        onOpenRefepsOrCredentials = {
                            if (needsEnrollment) {
                                openEditor(null)
                            } else {
                                openEditor(
                                    if (doctor?.countryCode == "BR") DoctorCredential.CPF
                                    else DoctorCredential.REFEPS,
                                )
                            }
                        },
                    )
                }

                if (needsEnrollment) {
                    Surface(
                        color = AutamedicaTokens.Colors.RxSurface,
                        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.RxBorder),
                        shape = AutamedicaTokens.Shapes.Card,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            Text(
                                healthText(
                                    "Cargá país, matrícula y especialidad para subir tus documentos.",
                                    "Informe país, registro e especialidade para enviar seus documentos.",
                                ),
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.RxText,
                            )
                            Button(
                                onClick = { openEditor(null) },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                                shape = AutamedicaTokens.Shapes.Pill,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AutamedicaTokens.Colors.BrandCeleste,
                                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                                ),
                            ) {
                                Text(
                                    healthText("Cargar datos", "Cadastrar dados"),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                )
                            }
                        }
                    }
                }

                Column(modifier = Modifier.fillMaxWidth()) {
                    for (item in access.credentials) {
                        val missing = item in access.missing
                        if (forDocuments && access.canPractice && item !in access.missingForIssuance(forPrescription)) continue
                        val file = doctor?.credentialFiles?.find { it.kind == item.fileKind }
                        val rejected = file?.status == "rejected"
                        val acceptedOrReady = !missing && !rejected
                        val (itemIcon, itemVivid) = credentialVisual(item)
                        val badgeBg = when {
                            rejected -> AutamedicaTokens.Colors.DangerVivid
                            acceptedOrReady -> itemVivid
                            else -> AutamedicaTokens.Colors.SurfaceMuted
                        }
                        val badgeFg = if (acceptedOrReady || rejected) Color.White else AutamedicaTokens.Colors.TextMuted
                        val detailColor = when {
                            rejected -> AutamedicaTokens.Colors.DangerText
                            missing -> AutamedicaTokens.Colors.RxText
                            file?.status == "accepted" -> AutamedicaTokens.Colors.CertificateText
                            else -> AutamedicaTokens.Colors.TextSecondary
                        }

                        HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clickable(role = Role.Button) { openEditor(if (needsEnrollment) null else item) }
                                .heightIn(min = 60.dp)
                                .padding(vertical = AutamedicaTokens.Spacing.Xs),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            VividFunctionIconBadge(
                                icon = if (file?.status == "accepted") Icons.Rounded.CheckCircle else itemIcon,
                                containerColor = badgeBg,
                                contentColor = badgeFg,
                                size = 36.dp,
                                iconSize = 18.dp,
                                cornerRadius = AutamedicaTokens.Radius.Sm,
                            )
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    credentialLabel(item, doctor?.countryCode),
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                                Text(
                                    credentialDetail(item, doctor, missing),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = detailColor,
                                )
                            }
                            Icon(
                                Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.size(22.dp),
                            )
                        }
                    }
                }
            }

            if (!access.canPractice || profileMode || forDocuments) {
                OutlinedButton(
                    onClick = onRetry,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        if (access.failure != null) AutamedicaTokens.Colors.RxVivid else AutamedicaTokens.Colors.BorderStrong,
                    ),
                    colors = ButtonDefaults.outlinedButtonColors(
                        contentColor = if (access.failure != null) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextPrimary,
                    ),
                ) {
                    Text(
                        if (access.failure != null) healthText("Reintentar", "Tentar novamente")
                        else healthText("Actualizar estado", "Atualizar status"),
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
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
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.Center,
        ) {
            TextButton(
                onClick = { runCatching { handler.openUri("mailto:$email") } },
                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
            ) {
                Icon(
                    imageVector = Icons.Rounded.SupportAgent,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxText,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    healthText("Soporte", "Suporte") + " · " + email,
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.RxText,
                )
            }
        }
    }
}

@Composable
private fun doctorAccessProblem(error: DoctorAccessError): String = when (error) {
    DoctorAccessError.SESSION -> healthText(
        "Tu sesión venció. Volvé a ingresar.",
        "Sua sessão expirou. Entre novamente.",
    )
    DoctorAccessError.TIMEOUT -> healthText(
        "La conexión demoró demasiado. Reintentá.",
        "A conexão demorou demais. Tente novamente.",
    )
    DoctorAccessError.IDENTITY -> healthText(
        "Tu sesión no coincidió con este perfil. Reintentá.",
        "Sua sessão não corresponde a este perfil. Tente novamente.",
    )
    DoctorAccessError.APPROVAL, DoctorAccessError.PROFILE -> healthText(
        "No pudimos validar tus permisos ahora. Reintentá en unos segundos.",
        "Não foi possível validar suas permissões agora. Tente novamente em instantes.",
    )
}

@Composable
private fun doctorAccessExplanation(access: DoctorAccess, forDocuments: Boolean): String = when (access.status) {
    DoctorAccessStatus.CREDENTIALS_REQUIRED -> healthText(
        "Subí lo que falta para empezar a atender y emitir documentos.",
        "Envie o que falta para começar a atender e emitir documentos.",
    )
    DoctorAccessStatus.PENDING_REVIEW -> healthText(
        "Recibimos tus datos. Te avisamos apenas quede habilitado.",
        "Recebemos seus dados. Avisaremos assim que for liberado.",
    )
    DoctorAccessStatus.IRREGULAR -> when (access.profile?.verificationStatus) {
        "rejected" -> healthText(
            "Hay datos por corregir. Actualizalos para volver a validar.",
            "Há dados para corrigir. Atualize para nova validação.",
        )
        "suspended", "cassado", "revoked" -> healthText(
            "Tu matrícula no está habilitada. Escribinos a soporte.",
            "Seu registro não está habilitado. Fale com o suporte.",
        )
        else -> healthText(
            "Revisá las observaciones para activar tu perfil.",
            "Confira as observações para ativar seu perfil.",
        )
    }
    DoctorAccessStatus.APPROVED -> if (forDocuments) {
        healthText("Cargá los datos que faltan para emitir.", "Preencha os dados que faltam para emitir.")
    } else healthText(
        "Todo listo para atender y emitir documentos.",
        "Tudo pronto para atender e emitir documentos.",
    )
    else -> ""
}

@Composable
internal fun credentialLabel(item: DoctorCredential, country: String?): String = when (item) {
    DoctorCredential.LICENSE -> if (country == "BR") "CRM / UF" else healthText("Matrícula MN o MP", "Registro profissional")
    DoctorCredential.SPECIALTY -> healthText("Especialidad", "Especialidade")
    DoctorCredential.IDENTITY -> healthText("Documento de identidad", "Documento de identidade")
    DoctorCredential.DEGREE -> healthText("Título profesional", "Diploma ou carteira profissional")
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
    if (doctor == null || missing) return healthText("Pendiente", "Pendente")
    val received = healthText("Cargado", "Enviado")
    return when (item) {
        DoctorCredential.LICENSE -> {
            val formatted = formatDoctorCredentialLabel(
                licenseNumber = doctor.licenseNumber,
                licenseType = doctor.licenseType,
                countryCode = doctor.countryCode,
                ufBrazil = doctor.ufBrazil,
            )
            val number = formatted
                ?: doctor.licenseNumber.takeIf { it.isNotBlank() && !it.isProvisionalLicense() }
                ?: healthText("Pendiente", "Pendente")
            val review = when {
                doctor.guardApproved == true -> healthText("Habilitada", "Habilitado")
                doctor.verificationStatus == "rejected" -> healthText("Rechazada", "Rejeitado")
                doctor.verificationStatus in setOf("pending", "pending_review") -> healthText("En revisión", "Em análise")
                else -> healthText("Pendiente", "Pendente")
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
        "rejected" -> healthText("Corregir", "Corrigir") + file.correctionReason?.takeIf(String::isNotBlank)?.let { " · $it" }.orEmpty()
        else -> healthText("En revisión", "Em análise")
    }
    return label + " · " + shortDate(file.reviewedAt ?: file.submittedAt)
}

private fun shortDate(value: String): String =
    runCatching { LocalDate.parse(value.take(10)).format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) }.getOrDefault("")
