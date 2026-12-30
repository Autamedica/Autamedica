package com.autamedica.android.presentation.videocall

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.autamedica.android.domain.model.CertificateType
import com.autamedica.android.domain.model.PatientClinicalContext
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.videocall.components.CLINICAL_RAIL_ITEMS
import com.google.common.truth.Truth.assertThat
import com.google.common.truth.Truth.assertWithMessage
import org.junit.Test
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

class ClinicalVideoCallRailContractTest {

    private val androidMainDir: File by lazy {
        listOf(
            File("src/main/java/com/autamedica/android"),
            File("app/src/main/java/com/autamedica/android"),
            File("apps/android/app/src/main/java/com/autamedica/android"),
        ).first { it.exists() }
    }

    private val androidResDir: File by lazy {
        listOf(
            File("src/main/res"),
            File("app/src/main/res"),
            File("apps/android/app/src/main/res"),
        ).first { it.exists() }
    }

    private val appBuildGradleFile: File by lazy {
        listOf(
            File("apps/android/app/build.gradle.kts"),
            File("app/build.gradle.kts"),
            File("build.gradle.kts"),
        ).first { it.exists() }
    }

    private val versionsCatalogFile: File by lazy {
        listOf(
            File("apps/android/gradle/libs.versions.toml"),
            File("gradle/libs.versions.toml"),
            File("../gradle/libs.versions.toml"),
        ).first { it.exists() }
    }

    @Test
    fun `single-active clinical rail switches cleanly and collapses on repeat tap`() {
        var active: ClinicalRailFunction? = null

        active = resolveNextClinicalRailFunction(active, ClinicalRailFunction.PRESCRIPTION)
        assertThat(active).isEqualTo(ClinicalRailFunction.PRESCRIPTION)

        // Switching to Orders closes Prescription while preserving drafts in state
        active = resolveNextClinicalRailFunction(active, ClinicalRailFunction.ORDERS)
        assertThat(active).isEqualTo(ClinicalRailFunction.ORDERS)

        // Tapping the active function returns to clean full-bleed camera view
        active = resolveNextClinicalRailFunction(active, ClinicalRailFunction.ORDERS)
        assertThat(active).isNull()
    }

    @Test
    fun `collapsed clinical guide pill stays visible during document emission and hides in clean camera or expanded guide`() {
        assertThat(shouldShowCollapsedGuidePill(null)).isFalse()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.PRESCRIPTION)).isTrue()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.CERTIFICATE)).isTrue()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.ORDERS)).isTrue()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.CHART_SOAP)).isTrue()
        assertThat(shouldShowCollapsedGuidePill(ClinicalRailFunction.GUIDE)).isFalse()
    }

    @Test
    fun `in-call clinical drafts detect user edits and survive function switches`() {
        val emptyRx = InCallPrescriptionDraft()
        assertThat(emptyRx.hasDraftContent).isFalse()

        val editedRx = emptyRx.copy(
            items = listOf(
                InCallPrescriptionDraftItem(
                    medicationName = "Paracetamol",
                    dosage = "500 mg",
                    frequency = "Cada 8 horas",
                ),
            ),
            diagnosis = "Cefalea tensional",
        )
        assertThat(editedRx.hasDraftContent).isTrue()

        val emptyCert = InCallCertificateDraft()
        assertThat(emptyCert.hasDraftContent).isFalse()
        assertThat(emptyCert.copy(type = CertificateType.CONSTANCIA_ATENCION).hasDraftContent).isTrue()
        assertThat(emptyCert.copy(daysOfRest = 5).hasDraftContent).isTrue()

        val emptyOrder = InCallOrderDraft()
        assertThat(emptyOrder.hasDraftContent).isFalse()
        val editedOrder = emptyOrder.copy(
            studyType = StudyType.LABORATORY,
            practices = listOf("Hemograma completo"),
            diagnosis = "Control clínico",
        )
        assertThat(editedOrder.hasDraftContent).isTrue()
    }

    @Test
    fun `vertical clinical rail defines 5 distinct semantic colors in approved order with WCAG AA contrast and no glow`() {
        assertThat(CLINICAL_RAIL_ITEMS.map { it.function }).containsExactly(
            ClinicalRailFunction.PRESCRIPTION,
            ClinicalRailFunction.CERTIFICATE,
            ClinicalRailFunction.ORDERS,
            ClinicalRailFunction.CHART_SOAP,
            ClinicalRailFunction.GUIDE,
        ).inOrder()

        // Distinct semantic colors per function, with strictly ONE sky-blue token (never all-blue)
        val distinctContainers = CLINICAL_RAIL_ITEMS.map { it.selectedContainerColor }.distinct()
        assertThat(distinctContainers).hasSize(5)

        val skyTokens = setOf(
            AutamedicaTokens.Colors.BrandCeleste,
            AutamedicaTokens.Colors.BrandCelestePressed,
            AutamedicaTokens.Colors.SkyAction,
        )
        assertWithMessage("Vertical clinical rail must use at most ONE sky-blue token (Receta only)")
            .that(CLINICAL_RAIL_ITEMS.count { it.selectedContainerColor in skyTokens })
            .isEqualTo(1)

        val byFunction = CLINICAL_RAIL_ITEMS.associateBy { it.function }
        assertThat(byFunction.getValue(ClinicalRailFunction.PRESCRIPTION).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.BrandCeleste)
        assertThat(byFunction.getValue(ClinicalRailFunction.CERTIFICATE).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.Success)
        assertThat(byFunction.getValue(ClinicalRailFunction.ORDERS).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.OrdersVivid)
        assertThat(byFunction.getValue(ClinicalRailFunction.CHART_SOAP).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.OtherOrdersVivid)
        assertThat(byFunction.getValue(ClinicalRailFunction.GUIDE).selectedContainerColor)
            .isEqualTo(AutamedicaTokens.Colors.Surface)

        CLINICAL_RAIL_ITEMS.forEach { spec ->
            assertWithMessage("Rail item ${spec.function} selected contrast must satisfy WCAG AA")
                .that(contrastRatio(spec.selectedContentColor, spec.selectedContainerColor))
                .isAtLeast(4.5)
        }

        // Unselected icons stay visibly subdued (0.38f) until tapped; secondary media is near-invisible (0.28f);
        // doctor self-check micro-PiP is compact (48x64dp), strictly smaller than traditional 72x98dp PiP.
        assertThat(AutamedicaTokens.VideoOverlay.RailUnselectedAlpha).isEqualTo(0.38f)
        assertThat(AutamedicaTokens.VideoOverlay.SecondaryMediaCollapsedAlpha).isEqualTo(0.28f)
        assertThat(AutamedicaTokens.VideoOverlay.RailUnselectedAlpha)
            .isLessThan(AutamedicaTokens.VideoOverlay.RailSelectedAlpha)
        assertThat(AutamedicaTokens.VideoOverlay.RailSelectedAlpha).isEqualTo(1.0f)
        assertThat(AutamedicaTokens.VideoOverlay.DoctorMicroPipWidth).isEqualTo(48.dp)
        assertThat(AutamedicaTokens.VideoOverlay.DoctorMicroPipHeight).isEqualTo(64.dp)
        assertThat(AutamedicaTokens.VideoOverlay.DoctorMicroPipWidth.value).isLessThan(72f)
        assertThat(AutamedicaTokens.VideoOverlay.DoctorMicroPipHeight.value).isLessThan(98f)
    }

    @Test
    fun `patientQuickFacts never exposes Anamnesis percentage`() {
        val state = VideoCallUiState(
            isDoctor = true,
            patientClinicalContext = PatientClinicalContext(
                hasAnamnesis = true,
                ageYears = 42,
                allergies = listOf("Penicilina"),
                chronicDiseases = listOf("Hipertension"),
                medications = "Enalapril 10 mg",
                anamnesisCompletion = 85,
            ),
        )
        val facts = state.patientQuickFacts
        assertThat(facts.any { it.contains("42") }).isTrue()
        assertThat(facts.any { it.contains("Penicilina") }).isTrue()
        assertThat(facts.any { it.contains("Anamnes", ignoreCase = true) || it.contains("85%") }).isFalse()
    }

    @Test
    fun `videocall surfaces follow Eduardo clinical camera model without dock, overflow, forbidden colors, or unproven claims`() {
        val componentsDir = File(androidMainDir, "presentation/videocall/components")
        assertWithMessage("Media overflow sheet must be removed in favor of single collapsible media button")
            .that(File(componentsDir, "CallActionsOverflowSheet.kt").exists())
            .isFalse()

        val screenSrc = File(androidMainDir, "presentation/videocall/VideoCallScreen.kt").readText()
        val viewModelSrc = File(androidMainDir, "presentation/videocall/VideoCallViewModel.kt").readText()
        val railSrc = File(componentsDir, "ClinicalVerticalRail.kt").readText()
        val controlsSrc = File(componentsDir, "CallControlsBar.kt").readText()
        val topBarSrc = File(componentsDir, "CallTopBar.kt").readText()
        val hudSrc = File(componentsDir, "ClinicalHudLayer.kt").readText()
        val guideSrc = File(componentsDir, "DoctorClinicalGuidePanel.kt").readText()
        val avatarSrc = File(componentsDir, "RemoteAvatarFallback.kt").readText()
        val chatPanelSrc = File(componentsDir, "ChatPanel.kt").readText()
        val preconsultSrc = File(componentsDir, "PatientPreconsultationSection.kt").readText()
        val waitingRoomSrc = File(componentsDir, "PatientWaitingRoomOverlay.kt").readText()
        val rendererSrc = File(componentsDir, "VideoRenderer.kt").readText()
        val soapSheetSrc = File(componentsDir, "SoapEvolutionSheet.kt").readText()
        val inCallBottomSheetSrc = File(componentsDir, "InCallClinicalBottomSheet.kt").readText()
        val dispatchSrc = File(androidMainDir, "presentation/dashboard/components/UberIncomingDispatchAlert.kt").readText()

        // Layer 0: full-bleed patient rendered before clinical rail/overlays
        assertThat(screenSrc).contains("videoTrack = remoteTrack")
        assertThat(screenSrc.indexOf("videoTrack = remoteTrack"))
            .isLessThan(screenSrc.indexOf("ClinicalVerticalRail("))
        val avatarBlock = screenSrc.substringAfter("RemoteAvatarFallback(").substringBefore("// ── LAYER 1:")
        assertThat(avatarBlock).contains("onEndCall = null")

        // Compact doctor micro-PiP only when clean camera is active (hidden when emitting or chatting, zero TÚ pill)
        val doctorPipBlock = screenSrc.substringAfter("visible = showDoctorMicroPip").substringBefore("val showPatientPip")
        assertThat(screenSrc).contains("val showDoctorMicroPip = uiState.isDoctor")
        assertThat(doctorPipBlock).contains("DoctorMicroPipWidth")
        assertThat(doctorPipBlock).contains("DoctorMicroPipHeight")
        assertThat(doctorPipBlock).doesNotContain("video_self_label")
        assertThat(screenSrc).contains("val showPatientPip = !uiState.isDoctor && !uiState.isChatOpen")

        // Clinical overlays wired cleanly, <= 44% height AFTER imePadding, and zero duplicate TopBar/Pill alerts
        assertThat(screenSrc).contains("ClinicalVerticalRail(")
        assertThat(screenSrc).contains("CollapsedClinicalGuidePill(")
        assertThat(screenSrc).contains("visible = !showGuidePill &&")
        assertThat(screenSrc).contains("DoctorMinimalCameraControls(")
        assertThat(screenSrc).contains("InCallPrescriptionGlassPanel(")
        assertThat(screenSrc).contains("InCallCertificateGlassPanel(")
        assertThat(screenSrc).contains("InCallOrdersGlassPanel(")
        assertThat(screenSrc).contains("ClinicalChartSoapGlassPanel(")
        assertThat(screenSrc).contains("MemedPrescriberWebView(")
        assertThat(screenSrc).contains("val maxClinicalPanelHeight = (LocalConfiguration.current.screenHeightDp * 0.44f)")
        assertThat(screenSrc).contains("heightIn(max = maxClinicalPanelHeight)")
        assertThat(screenSrc).contains("onMinimize = if (uiState.isDoctor) null else onMinimizeCall")
        assertThat(screenSrc).doesNotContain("fillMaxHeight(0.54f)")
        assertThat(screenSrc).doesNotContain("fillMaxHeight(0.46f)")
        assertThat(screenSrc).doesNotContain("CallActionsOverflowSheet")
        assertThat(screenSrc).doesNotContain("fadeIn() +")
        assertThat(screenSrc).doesNotContain("fadeOut() +")

        val layer4Block = screenSrc.substringAfter("// ── LAYER 4:").substringBefore("// ── LAYER 4B:")
        val layer4BBlock = screenSrc.substringAfter("// ── LAYER 4B:").substringBefore("// ── LAYER 5:")
        assertThat(layer4Block.indexOf(".imePadding()")).isAtLeast(0)
        assertThat(layer4Block.indexOf(".imePadding()"))
            .isLessThan(layer4Block.indexOf(".heightIn(max = maxClinicalPanelHeight)"))
        assertThat(layer4BBlock.indexOf(".imePadding()")).isAtLeast(0)
        assertThat(layer4BBlock.indexOf(".imePadding()"))
            .isLessThan(layer4BBlock.indexOf(".heightIn(max = maxClinicalPanelHeight)"))
        assertThat(inCallBottomSheetSrc).doesNotContain(".imePadding(")
        assertThat(hudSrc).doesNotContain(".imePadding(")
        assertThat(chatPanelSrc).doesNotContain(".imePadding(")
        assertThat(rendererSrc).contains("LocalReducedMotion")
        assertThat(viewModelSrc).doesNotContain("isActionsOverflowOpen")
        assertThat(viewModelSrc).doesNotContain("toggleActionsOverflow")
        assertThat(viewModelSrc).doesNotContain("closeActionsOverflow")

        // Doctor media controls: foreground shows ONLY hangup + near-invisible toggle; ALL auxiliary media inside collapsible
        val doctorControlsBody = controlsSrc.substringAfter("fun DoctorMinimalCameraControls(")
        val collapsibleBlock = doctorControlsBody.substringBefore("val toggleCd = stringResource(")
        val foregroundRow = doctorControlsBody.substringAfter("val toggleCd = stringResource(")

        assertThat(collapsibleBlock).contains("Icons.Rounded.Mic")
        assertThat(collapsibleBlock).contains("Icons.Rounded.Refresh")
        assertThat(collapsibleBlock).contains("Icons.Rounded.FlashOn")
        assertThat(collapsibleBlock).contains("Icons.Rounded.Videocam")
        assertThat(collapsibleBlock).contains("Icons.AutoMirrored.Rounded.VolumeUp")
        assertThat(collapsibleBlock).contains("Icons.AutoMirrored.Rounded.Chat")
        assertThat(collapsibleBlock).contains("UnreadBadge(")

        assertThat(doctorControlsBody).contains("SecondaryMediaCollapsedAlpha")
        assertThat(doctorControlsBody).contains("val secondaryContainerColor by animateColorAsState(")
        assertThat(doctorControlsBody).contains("val secondaryIconColor by animateColorAsState(")
        assertThat(doctorControlsBody).contains("val secondaryBorderColor by animateColorAsState(")
        assertThat(foregroundRow).contains("color = secondaryContainerColor")
        assertThat(foregroundRow).contains("secondaryBorderColor")
        assertThat(foregroundRow).contains("tint = secondaryIconColor")
        assertThat(foregroundRow).doesNotContain(".alpha(")
        assertThat(foregroundRow).contains("AutamedicaTokens.Sizing.HangupButtonSize")
        assertThat(foregroundRow).contains("Icons.Rounded.CallEnd")
        assertThat(foregroundRow).doesNotContain("VolumeUp")
        assertThat(foregroundRow).doesNotContain("VolumeOff")
        assertThat(foregroundRow).doesNotContain("AutoMirrored.Rounded.Chat")
        assertThat(foregroundRow).doesNotContain("Videocam")
        assertThat(foregroundRow).doesNotContain("MicOff")
        assertThat(foregroundRow).doesNotContain("UnreadBadge")

        // Rail circles are matte (zero Material elevation/colored glow) and have zero Text inside ClinicalVerticalRail
        val railComposableBody = railSrc.substringAfter("fun ClinicalVerticalRail(")
            .substringBefore("fun CollapsedClinicalGuidePill(")
        assertThat(railComposableBody).contains("shadowElevation = AutamedicaTokens.Elevation.None")
        assertThat(railComposableBody).contains("AutamedicaTokens.Sizing.MinTouchTarget")
        assertThat(railComposableBody).doesNotContain("Text(")
        assertThat(railComposableBody).doesNotContain(".alpha(")

        // TopBar: handles ConnectionState.CLOSED, zero navy, zero amber timer, 48dp minimize button
        assertThat(topBarSrc).contains("ConnectionState.CLOSED")
        assertThat(topBarSrc).contains("AutamedicaTokens.Sizing.MinTouchTarget")

        // Zero local Color(0x...), forbidden palette tokens, market refs, or unproven claims across videocall Kotlin
        assertThat(AutamedicaTokens.VideoOverlay.GlassPanel.alpha).isLessThan(1.0f)
        assertThat(AutamedicaTokens.VideoOverlay.GlassPanel.alpha).isGreaterThan(0.0f)
        listOf(
            "ClinicalVerticalRail.kt" to railSrc,
            "ClinicalHudLayer.kt" to hudSrc,
            "DoctorClinicalGuidePanel.kt" to guideSrc,
            "InCallClinicalBottomSheet.kt" to inCallBottomSheetSrc,
        ).forEach { (fileName, src) ->
            assertWithMessage("$fileName must use frosted GlassPanel overlay over video")
                .that(src)
                .contains("AutamedicaTokens.VideoOverlay.GlassPanel")
        }

        val videocallFiles = listOf(
            "VideoCallScreen.kt" to screenSrc,
            "ClinicalVerticalRail.kt" to railSrc,
            "CallControlsBar.kt" to controlsSrc,
            "CallTopBar.kt" to topBarSrc,
            "ClinicalHudLayer.kt" to hudSrc,
            "InCallClinicalBottomSheet.kt" to inCallBottomSheetSrc,
            "DoctorClinicalGuidePanel.kt" to guideSrc,
            "RemoteAvatarFallback.kt" to avatarSrc,
            "ChatPanel.kt" to chatPanelSrc,
            "PatientPreconsultationSection.kt" to preconsultSrc,
            "PatientWaitingRoomOverlay.kt" to waitingRoomSrc,
            "VideoRenderer.kt" to rendererSrc,
            "SoapEvolutionSheet.kt" to soapSheetSrc,
        )
        val localHexColorRegex = Regex("""Color\(0x[0-9A-Fa-f]+""")
        val marketRefRegex = Regex("""\b(?:Zoom|Nubank|Meet|Teams|FaceTime)\b""")
        val forbiddenColorTokenRegex = Regex(
            """\b(?:DeepNavy|BrandCyan|BrandCyanPressed|OnBrandCyan|Amber|Teal|AuWarning|AuCyan)\b|Color\.(?:White|Black|Cyan|Blue|Yellow)|Brush\.verticalGradient""",
        )
        val unprovenClaimsRegex = Regex("""(?i)autoguard|autosave|cpf\s*parcial|icp-brasil|\bsisa\b|anamnesis_pct""")
        videocallFiles.forEach { (fileName, src) ->
            assertWithMessage("$fileName must use AutamedicaTokens instead of local Color(0x...)")
                .that(localHexColorRegex.containsMatchIn(src))
                .isFalse()
            assertWithMessage("$fileName must not reference external market apps")
                .that(marketRefRegex.containsMatchIn(src))
                .isFalse()
            assertWithMessage("$fileName must not use forbidden navy/cyan/amber/teal/white color tokens")
                .that(forbiddenColorTokenRegex.containsMatchIn(src))
                .isFalse()
            assertWithMessage("$fileName must not contain autoguardado, CPF parcial, or unproven claim strings")
                .that(unprovenClaimsRegex.containsMatchIn(src))
                .isFalse()
            assertWithMessage("$fileName must not use doll silhouette Icons.Rounded.Person")
                .that(src)
                .doesNotContain("Icons.Rounded.Person")
        }

        // No unproven signature / ICP-Brasil / SISA / dead Anamnesis % claims in frosted sheets or ES/PT/PT-BR strings
        assertThat(inCallBottomSheetSrc).doesNotContain("VerifiedUser")
        assertThat(inCallBottomSheetSrc).doesNotContain("videocall_in_call_rx_signature")
        val xmlDirs = listOf("values", "values-pt", "values-pt-rBR")
        val keyRegex = Regex("""<string name="([^"]+)">""")
        val forbiddenXmlRegex = Regex(
            """(?i)videocall_in_call_rx_signature|videocall_hud_anamnesis_pct|icp-brasil|firma y sello electrónico verificados|assinatura e carimbo eletrônicos verificados|autoguard|cpf\s*parcial|borrador guardado|rascunho salvo""",
        )
        val keySets = xmlDirs.map { dirName ->
            val xml = androidResDir.resolve("$dirName/strings_appointments.xml").readText()
            assertThat(xml).doesNotContain("videocall_in_call_rx_signature")
            assertThat(xml).doesNotContain("videocall_hud_anamnesis_pct")
            assertThat(xml).doesNotContain("ICP-Brasil")
            assertThat(xml).doesNotContain("Firma y sello electrónico verificados")
            assertThat(xml).doesNotContain("Assinatura e carimbo eletrônicos verificados")
            if (dirName == "values") {
                assertThat(xml).doesNotContain("SISA")
            }
            assertWithMessage("$dirName/strings_appointments.xml must not contain unproven claims")
                .that(forbiddenXmlRegex.containsMatchIn(xml))
                .isFalse()
            keyRegex.findAll(xml).map { it.groupValues[1] }.toSet()
        }
        assertThat(keySets[1]).containsExactlyElementsIn(keySets[0])
        assertThat(keySets[2]).containsExactlyElementsIn(keySets[0])

        val consultDocsKeySets = listOf("values", "values-es-rAR", "values-pt", "values-pt-rBR").map { dirName ->
            val docsXml = androidResDir.resolve("$dirName/strings_consult_docs.xml").readText()
            assertWithMessage("$dirName/strings_consult_docs.xml must not claim ICP-Brasil in in-call Memed copy")
                .that(docsXml)
                .doesNotContain("ICP-Brasil")
            keyRegex.findAll(docsXml).map { it.groupValues[1] }.toSet()
        }
        consultDocsKeySets.drop(1).forEach { keys ->
            assertThat(keys).containsExactlyElementsIn(consultDocsKeySets[0])
        }

        // Dispatch alert: no sub-48dp critical buttons
        assertThat(dispatchSrc).doesNotContain(".size(34.dp)")
        assertThat(dispatchSrc).doesNotContain(".height(36.dp)")
    }

    @Test
    fun `floating glass tokens enforce 2 to 4dp neutral shadow, 1dp specular border 4D-66 white, and fill-only alpha`() {
        // 1. Soft neutral black floating shadow in 2–4dp range, strictly zero chromatic glow/halo
        val controlElevation = AutamedicaTokens.VideoOverlay.FloatingGlassShadowElevation.value
        val panelElevation = AutamedicaTokens.VideoOverlay.FloatingPanelShadowElevation.value
        assertThat(controlElevation).isAtLeast(2f)
        assertThat(controlElevation).isAtMost(4f)
        assertThat(panelElevation).isAtLeast(2f)
        assertThat(panelElevation).isAtMost(4f)

        val ambientShadow = AutamedicaTokens.VideoOverlay.GlassShadowAmbient
        val spotShadow = AutamedicaTokens.VideoOverlay.GlassShadowSpot
        listOf("GlassShadowAmbient" to ambientShadow, "GlassShadowSpot" to spotShadow).forEach { (name, color) ->
            assertWithMessage("$name must be pure neutral black (zero colored glow/halo)")
                .that(Triple(color.red, color.green, color.blue))
                .isEqualTo(Triple(0f, 0f, 0f))
            assertWithMessage("$name must stay very subtle")
                .that(color.alpha)
                .isGreaterThan(0.05f)
            assertWithMessage("$name must stay very subtle")
                .that(color.alpha)
                .isAtMost(0.40f)
        }

        // 2. Crisp visible 1dp specular white rim strictly inside #4DFFFFFF–#66FFFFFF
        assertThat(AutamedicaTokens.Sizing.BorderHairline).isEqualTo(1.dp)
        val minRimAlpha = 0x4D / 255f
        val maxRimAlpha = 0x66 / 255f
        val glassBorders = listOf(
            "GlassBorderSubtle" to AutamedicaTokens.VideoOverlay.GlassBorderSubtle,
            "GlassBorder" to AutamedicaTokens.VideoOverlay.GlassBorder,
            "GlassBorderStrong" to AutamedicaTokens.VideoOverlay.GlassBorderStrong,
        )
        glassBorders.forEach { (name, color) ->
            assertWithMessage("$name must be pure white specular rim")
                .that(Triple(color.red, color.green, color.blue))
                .isEqualTo(Triple(1f, 1f, 1f))
            assertWithMessage("$name alpha must be >= #4DFFFFFF")
                .that(color.alpha)
                .isAtLeast(minRimAlpha - 1e-4f)
            assertWithMessage("$name alpha must be <= #66FFFFFF")
                .that(color.alpha)
                .isAtMost(maxRimAlpha + 1e-4f)
        }
        assertThat(AutamedicaTokens.VideoOverlay.GlassBorderSubtle.alpha)
            .isLessThan(AutamedicaTokens.VideoOverlay.GlassBorder.alpha)
        assertThat(AutamedicaTokens.VideoOverlay.GlassBorder.alpha)
            .isLessThan(AutamedicaTokens.VideoOverlay.GlassBorderStrong.alpha)

        // 3. Neutral frosted base & fill/icon alpha constants (0.38 rail / 0.28 collapsed media)
        val controlBase = AutamedicaTokens.VideoOverlay.GlassControlBase
        assertThat(controlBase.red).isEqualTo(controlBase.green)
        assertThat(controlBase.green).isEqualTo(controlBase.blue)
        assertThat(controlBase.red).isAtMost(0.2f)
        assertThat(AutamedicaTokens.VideoOverlay.RailUnselectedAlpha).isEqualTo(0.38f)
        assertThat(AutamedicaTokens.VideoOverlay.SecondaryMediaCollapsedAlpha).isEqualTo(0.28f)

        // 4. Floating shadow & unattenuated rim wired across rail, media collapsible, pills, and sheets
        val componentsDir = File(androidMainDir, "presentation/videocall/components")
        val screenSrc = File(androidMainDir, "presentation/videocall/VideoCallScreen.kt").readText()
        val railSrc = File(componentsDir, "ClinicalVerticalRail.kt").readText()
        val controlsSrc = File(componentsDir, "CallControlsBar.kt").readText()
        val topBarSrc = File(componentsDir, "CallTopBar.kt").readText()
        val guideSrc = File(componentsDir, "DoctorClinicalGuidePanel.kt").readText()
        val hudSrc = File(componentsDir, "ClinicalHudLayer.kt").readText()
        val sheetSrc = File(componentsDir, "InCallClinicalBottomSheet.kt").readText()
        val chatSrc = File(componentsDir, "ChatPanel.kt").readText()

        val shadowHelperBlock = railSrc.substringAfter("fun Modifier.floatingGlassShadow(")
            .substringBefore("fun ClinicalVerticalRail(")
        assertThat(shadowHelperBlock).contains("clip = false")
        assertThat(shadowHelperBlock).contains("AutamedicaTokens.VideoOverlay.GlassShadowAmbient")
        assertThat(shadowHelperBlock).contains("AutamedicaTokens.VideoOverlay.GlassShadowSpot")

        val railComposableBody = railSrc.substringAfter("fun ClinicalVerticalRail(")
            .substringBefore("fun CollapsedClinicalGuidePill(")
        assertThat(railComposableBody).contains("GlassControlBase.copy(")
        assertThat(railComposableBody).contains("OnScrim.copy(")
        assertThat(railComposableBody).contains("AutamedicaTokens.VideoOverlay.RailUnselectedAlpha")
        assertThat(railComposableBody).contains("AutamedicaTokens.VideoOverlay.GlassBorder")
        assertThat(railComposableBody).contains("AutamedicaTokens.VideoOverlay.GlassBorderStrong")
        assertThat(railComposableBody).contains("floatingGlassShadow(shape = CircleShape)")
        assertThat(railComposableBody).contains("AutamedicaMotion.microTween(reducedMotion)")
        assertThat(railComposableBody).doesNotContain(".alpha(")

        val guidePillBody = railSrc.substringAfter("fun CollapsedClinicalGuidePill(")
        assertThat(guidePillBody).contains("floatingGlassShadow(shape = AutamedicaTokens.Shapes.Pill)")

        val doctorControlsBody = controlsSrc.substringAfter("fun DoctorMinimalCameraControls(")
        assertThat(doctorControlsBody).contains("GlassControlBase.copy(")
        assertThat(doctorControlsBody).contains("OnScrim.copy(")
        assertThat(doctorControlsBody).contains("AutamedicaTokens.VideoOverlay.SecondaryMediaCollapsedAlpha")
        assertThat(doctorControlsBody).contains("AutamedicaTokens.VideoOverlay.GlassBorderSubtle")
        assertThat(doctorControlsBody).contains("AutamedicaTokens.VideoOverlay.GlassBorderStrong")
        assertThat(doctorControlsBody).contains("floatingGlassShadow(shape = CircleShape)")
        assertThat(doctorControlsBody).contains("floatingGlassShadow(shape = AutamedicaTokens.Shapes.Pill)")
        assertThat(doctorControlsBody).contains("AutamedicaMotion.microTween(reducedMotion)")
        assertThat(controlsSrc).doesNotContain(".alpha(")

        assertThat(topBarSrc).contains("floatingGlassShadow(shape = AutamedicaTokens.Shapes.Pill)")
        assertThat(guideSrc).contains("FloatingPanelShadowElevation")
        assertThat(hudSrc).contains("FloatingPanelShadowElevation")
        assertThat(sheetSrc).contains("FloatingPanelShadowElevation")
        assertThat(chatSrc).contains("FloatingPanelShadowElevation")

        // Micro-PiP stays visually subordinate without shadow over SurfaceViewRenderer hole-punch
        val doctorPipBlock = screenSrc.substringAfter("visible = showDoctorMicroPip")
            .substringBefore("val showPatientPip")
        assertThat(doctorPipBlock).contains("shadowElevation = AutamedicaTokens.Elevation.None")
        assertThat(doctorPipBlock).doesNotContain("floatingGlassShadow(")
    }

    @Test
    fun `webrtc renderer retains SurfaceViewRenderer and documents emulated frosted glass without unverified blur deps`() {
        val rendererSrc = File(androidMainDir, "presentation/videocall/components/VideoRenderer.kt").readText()
        val tokensSrc = File(androidMainDir, "presentation/theme/AutamedicaTokens.kt").readText()
        val appGradleSrc = appBuildGradleFile.readText()
        val catalogSrc = versionsCatalogFile.readText()

        assertThat(rendererSrc).contains("SurfaceViewRenderer(context)")
        assertThat(rendererSrc).contains("setZOrderMediaOverlay(zOrderMediaOverlay)")
        assertThat(rendererSrc).contains("setEnableHardwareScaler(true)")
        assertThat(rendererSrc).doesNotContain("TextureView(")
        assertThat(rendererSrc).doesNotContain("RenderEffect.createBlurEffect")
        assertThat(rendererSrc).contains("emulated frosted glass")

        assertThat(tokensSrc).contains("SurfaceViewRenderer")
        assertThat(tokensSrc).contains("emulated frosted glass")
        assertThat(tokensSrc).doesNotContain("API 31+, scrim fallback on older APIs")

        assertWithMessage("Must not add unverified Haze blur dependency without device validation")
            .that(appGradleSrc.lowercase())
            .doesNotContain("haze")
        assertWithMessage("Must not add unverified Haze blur dependency without device validation")
            .that(catalogSrc.lowercase())
            .doesNotContain("haze")
    }

    @Test
    fun `patientQuickFacts localizes to pt-BR for Brazil and es for Argentina`() {
        val clinicalContext = PatientClinicalContext(
            hasAnamnesis = true,
            ageYears = 38,
            allergies = listOf("Dipirona"),
            chronicDiseases = listOf("Asma"),
            medications = "Budesonida",
        )
        val brState = VideoCallUiState(
            isDoctor = true,
            doctorCountryCode = "BR",
            patientCareCountryCode = "BR",
            patientClinicalContext = clinicalContext,
        )
        assertThat(brState.patientQuickFacts).contains("38 anos")
        assertThat(brState.patientQuickFacts).contains("Medicação: Budesonida")
        assertThat(brState.patientQuickFacts.none { it.contains("años") || it.contains("Medicación") }).isTrue()

        val arState = VideoCallUiState(
            isDoctor = true,
            doctorCountryCode = "AR",
            patientCareCountryCode = "AR",
            patientClinicalContext = clinicalContext,
        )
        assertThat(arState.patientQuickFacts).contains("38 años")
        assertThat(arState.patientQuickFacts).contains("Medicación: Budesonida")
    }

    @Test
    fun `toggleSuggestedPractice fills blank slot, appends up to cap, and removes on repeat tap`() {
        var practices = listOf("")
        practices = toggleSuggestedPractice(practices, "Hemograma completo")
        assertThat(practices).containsExactly("Hemograma completo").inOrder()

        practices = toggleSuggestedPractice(practices, "Glucemia")
        assertThat(practices).containsExactly("Hemograma completo", "Glucemia").inOrder()

        // Repeat tap removes (case-insensitive)
        practices = toggleSuggestedPractice(practices, "hemograma completo")
        assertThat(practices).containsExactly("Glucemia").inOrder()

        // Removing the last item preserves a single blank input slot
        practices = toggleSuggestedPractice(practices, "Glucemia")
        assertThat(practices).containsExactly("").inOrder()

        // Cap at maxPractices
        val full = (1..8).map { "Estudio $it" }
        assertThat(toggleSuggestedPractice(full, "Estudio 9", maxPractices = 8)).hasSize(8)
    }

    @Test
    fun `in-call clinical filters expose duration, allergy reminder, rest return date, exam quick picks, chronic chart history, and sky SOAP sheet`() {
        val componentsDir = File(androidMainDir, "presentation/videocall/components")
        val inCallBottomSheetSrc = File(componentsDir, "InCallClinicalBottomSheet.kt").readText()
        val hudSrc = File(componentsDir, "ClinicalHudLayer.kt").readText()
        val soapSheetSrc = File(componentsDir, "SoapEvolutionSheet.kt").readText()
        val viewModelSrc = File(androidMainDir, "presentation/videocall/VideoCallViewModel.kt").readText()
        val doctorRepoSrc = File(androidMainDir, "data/repository/DoctorRepositoryImpl.kt").readText()

        // Receta filter: duration field + presets + inline allergy safety reminder
        assertThat(inCallBottomSheetSrc).contains("COMMON_DURATION_PRESETS")
        assertThat(inCallBottomSheetSrc).contains("videocall_in_call_rx_duration_label")
        assertThat(inCallBottomSheetSrc).contains("allergyAlerts: List<String>")

        // Atestado filter: coherent return date preview using InCallDocumentPolicy.returnDate
        assertThat(inCallBottomSheetSrc).contains("InCallDocumentPolicy.returnDate(")
        assertThat(inCallBottomSheetSrc).contains("cert_rest_end_date_label")

        // Exames filter: localized quick-pick suggestions for all 4 study types
        assertThat(inCallBottomSheetSrc).contains("R.array.order_suggestions_lab")
        assertThat(inCallBottomSheetSrc).contains("R.array.order_suggestions_imaging")
        assertThat(inCallBottomSheetSrc).contains("R.array.order_suggestions_cardiology")
        assertThat(inCallBottomSheetSrc).contains("R.array.order_suggestions_other")
        assertThat(inCallBottomSheetSrc).contains("onToggleSuggestedPractice")

        // Ficha filter: merges chronicDiseases with pathologicalHistory and repository extracts all chart sections
        assertThat(hudSrc).contains("context?.chronicDiseases")
        assertThat(doctorRepoSrc).contains("physiologicalHistory = physiologicalHistory.distinct()")
        assertThat(doctorRepoSrc).contains("pathologicalHistory = pathologicalHistory.distinct()")
        assertThat(doctorRepoSrc).contains("familyHistory = familyHistory.distinct()")

        // Collapsible media menu yields activeClinicalFunction so media tray never collides with filter submit button
        val mediaMenuBlock = viewModelSrc.substringAfter("fun toggleMediaMenu()").substringBefore("fun closeMediaMenu()")
        assertThat(mediaMenuBlock).contains("activeClinicalFunction = if (opening) null else current.activeClinicalFunction")

        // Post-call SOAP sheet uses white + sky tokens (zero legacy PortalDoctor / AuBackground / ImagingVivid)
        assertThat(soapSheetSrc).contains("AutamedicaTokens.Colors.SkyAction")
        assertThat(soapSheetSrc).doesNotContain("PortalDoctor")
        assertThat(soapSheetSrc).doesNotContain("AuBackground")
        assertThat(soapSheetSrc).doesNotContain("ImagingVivid")
    }

    private fun relativeLuminance(color: Color): Double {
        fun linearize(channel: Float): Double {
            val c = channel.toDouble()
            return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * linearize(color.red) +
            0.7152 * linearize(color.green) +
            0.0722 * linearize(color.blue)
    }

    private fun contrastRatio(foreground: Color, background: Color): Double {
        val l1 = relativeLuminance(foreground)
        val l2 = relativeLuminance(background)
        val lighter = max(l1, l2)
        val darker = min(l1, l2)
        return (lighter + 0.05) / (darker + 0.05)
    }
}
