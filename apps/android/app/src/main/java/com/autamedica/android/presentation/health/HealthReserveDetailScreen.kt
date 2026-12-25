package com.autamedica.android.presentation.health

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Biotech
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CreditCard
import androidx.compose.material.icons.outlined.FamilyRestroom
import androidx.compose.material.icons.outlined.HealthAndSafety
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.MonetizationOn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.domain.model.ExplicitCurrency
import com.autamedica.android.presentation.health.components.BenefitCategoryCard
import com.autamedica.android.presentation.health.components.DetailedPlanCard
import com.autamedica.android.presentation.health.components.FaqAccordionItem
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.text.NumberFormat
import java.util.Locale

// ── Models ────────────────────────────────────────────────────────────────────

data class PlanFeature(
    val label: String,
    val included: Boolean,
)

data class ReservePlan(
    val name: String,
    val tierKey: String,
    val priceMonthlyArs: Int,
    val monthlyCredits: Int,
    val maxCapCredits: Int,
    val badgeText: String? = null,
    val summaryText: String,
    val color: Color,
    val icon: ImageVector,
    val features: List<PlanFeature>,
    val isPopular: Boolean = false,
)

data class BenefitCategoryItem(
    val categoryKey: String,
    val title: String,
    val creditsCost: Int,
    val referenceMarketPriceArs: Int,
    val description: String,
    val examples: String,
    val icon: ImageVector,
    val accentColor: Color,
)

// ── Canonical Data Definitions ────────────────────────────────────────────────

val defaultReservePlans: List<ReservePlan> = listOf(
    ReservePlan(
        name = "Free",
        tierKey = "free",
        priceMonthlyArs = 0,
        monthlyCredits = 0,
        maxCapCredits = 0,
        badgeText = null,
        summaryText = "Acceso libre a la plataforma de telemedicina y recetas digitales para consultas puntuales.",
        color = AutamedicaTokens.Colors.TextMuted,
        icon = Icons.Outlined.HealthAndSafety,
        features = listOf(
            PlanFeature("Historia clínica digital en tu celular", true),
            PlanFeature("Receta médica con firma electrónica", true),
            PlanFeature("Pago individual por consulta avulsa", true),
            PlanFeature("1 consulta médica mensual incluida", false),
            PlanFeature("Reserva de créditos acumulativos", false),
            PlanFeature("Prioridad en guardia virtual 24/7", false),
        ),
    ),
    ReservePlan(
        name = "Cuidado",
        tierKey = "cuidado",
        priceMonthlyArs = 4_990,
        monthlyCredits = 22,
        maxCapCredits = 600,
        badgeText = "Más Elegido",
        summaryText = "1 teleconsulta médica mensual incluida y Reserva de Salud: si no usás tu consulta, acumulás créditos para especialistas, laboratorios y farmacia.",
        color = AutamedicaTokens.Colors.RxText,
        icon = Icons.Outlined.MedicalServices,
        features = listOf(
            PlanFeature("1 teleconsulta médica clínica mensual", true),
            PlanFeature("Usa o Acumula: +22 créditos/mes sin uso", true),
            PlanFeature("Canje en especialistas, laboratorios y farmacia", true),
            PlanFeature("Recetas e indicaciones electrónicas ilimitadas", true),
            PlanFeature("Prioridad de atención en guardia 24/7", true),
            PlanFeature("Pago simple vía Pix o Tarjeta de crédito", true),
        ),
        isPopular = true,
    ),
    ReservePlan(
        name = "Familiar",
        tierKey = "familiar",
        priceMonthlyArs = 12_990,
        monthlyCredits = 66,
        maxCapCredits = 1_800,
        badgeText = "Cobertura Compartida",
        summaryText = "Protección médica para hasta 4 miembros del grupo familiar con reserva unificada y acumulación compartida.",
        color = AutamedicaTokens.Colors.OrdersText,
        icon = Icons.Outlined.FamilyRestroom,
        features = listOf(
            PlanFeature("Cobertura integral para hasta 4 integrantes", true),
            PlanFeature("Consultas mensuales para todo el grupo familiar", true),
            PlanFeature("Reserva unificada: acumulan juntos cada mes", true),
            PlanFeature("Canje flexible para cualquier miembro", true),
            PlanFeature("Historia clínica separada por familiar", true),
            PlanFeature("Asistencia médica prioritaria continua", true),
        ),
    ),
)

val defaultBenefitCategories: List<BenefitCategoryItem> = listOf(
    BenefitCategoryItem(
        categoryKey = "specialists",
        title = "Consultas con Especialistas",
        creditsCost = 100,
        referenceMarketPriceArs = 15_000,
        description = "Cardiología, dermatología, traumatología, ginecología y más de 20 especialidades en red.",
        examples = "Videoconsultas de 30 minutos o turnos presenciales sin copagos.",
        icon = Icons.Outlined.MedicalServices,
        accentColor = AutamedicaTokens.Colors.RxText,
    ),
    BenefitCategoryItem(
        categoryKey = "labs",
        title = "Estudios y Laboratorios",
        creditsCost = 60,
        referenceMarketPriceArs = 9_000,
        description = "Paneles completos de rutina preventiva y análisis clínicos en laboratorios conveniados.",
        examples = "Hemograma completo, perfil lipídico, glucemia y orina completa.",
        icon = Icons.Outlined.Biotech,
        accentColor = AutamedicaTokens.Colors.SuccessText,
    ),
    BenefitCategoryItem(
        categoryKey = "pharmacy",
        title = "Farmacia y Medicamentos",
        creditsCost = 55,
        referenceMarketPriceArs = 8_000,
        description = "Vouchers directos para medicamentos recetados de uso continuo y tratamientos crónicos.",
        examples = "Antihipertensivos, hipoglucemiantes y fármacos ambulatorios esenciales.",
        icon = Icons.Outlined.Medication,
        accentColor = AutamedicaTokens.Colors.OrdersText,
    ),
)

// ── Pure Helper Functions ─────────────────────────────────────────────────────

fun calculateEstimatedArs(credits: Int): Int = credits * 150

fun calculateProgressFraction(credits: Int, maxCap: Int): Float {
    if (maxCap <= 0) return 0f
    return (credits.toFloat() / maxCap.toFloat()).coerceIn(0f, 1f)
}

fun formatCredits(credits: Int): String =
    NumberFormat.getNumberInstance(Locale("es", "AR")).format(credits)

fun formatArs(amount: Int): String {
    // "ARS 15.000": the bare "$" is ambiguous between Argentine and Brazilian users.
    return ExplicitCurrency.formatMajor(amount.toDouble(), ExplicitCurrency.ARS, fractionDigits = 0).orEmpty()
}

fun getPlanByTier(tierKey: String): ReservePlan =
    defaultReservePlans.find { it.tierKey == tierKey.lowercase() } ?: defaultReservePlans.first()

private val ptReservePlans: List<ReservePlan> = listOf(
    defaultReservePlans[0].copy(
        name = "Gratuito",
        summaryText = "Acesso livre à plataforma de telemedicina e receitas digitais para consultas avulsas.",
        features = listOf(
            PlanFeature("Prontuário clínico digital no seu celular", true),
            PlanFeature("Receita médica com assinatura eletrônica", true),
            PlanFeature("Pagamento individual por consulta avulsa", true),
            PlanFeature("1 consulta médica mensal incluída", false),
            PlanFeature("Reserva de créditos acumulativos", false),
            PlanFeature("Prioridade no plantão virtual 24/7", false),
        ),
    ),
    defaultReservePlans[1].copy(
        name = "Cuidado",
        badgeText = "Mais Escolhido",
        summaryText = "1 teleconsulta médica mensal incluída e Reserva de Saúde: se você não usar sua consulta, acumula créditos para especialistas, laboratórios e farmácia.",
        features = listOf(
            PlanFeature("1 teleconsulta clínica mensal", true),
            PlanFeature("Use ou Acumule: +22 créditos/mês sem uso", true),
            PlanFeature("Resgate em especialistas, laboratórios e farmácia", true),
            PlanFeature("Receitas e pedidos eletrônicos ilimitados", true),
            PlanFeature("Prioridade de atendimento no plantão 24/7", true),
            PlanFeature("Pagamento simples via Pix ou Cartão de crédito", true),
        ),
    ),
    defaultReservePlans[2].copy(
        name = "Familiar",
        badgeText = "Cobertura Compartilhada",
        summaryText = "Proteção médica para até 4 membros do grupo familiar com reserva unificada e acúmulo compartilhado.",
        features = listOf(
            PlanFeature("Cobertura integral para até 4 integrantes", true),
            PlanFeature("Consultas mensais para todo o grupo familiar", true),
            PlanFeature("Reserva unificada: acumulem juntos todo mês", true),
            PlanFeature("Resgate flexível para qualquer membro", true),
            PlanFeature("Prontuário separado por familiar", true),
            PlanFeature("Assistência médica prioritária contínua", true),
        ),
    ),
)

private val ptBenefitCategories: List<BenefitCategoryItem> = listOf(
    defaultBenefitCategories[0].copy(
        title = "Consultas com Especialistas",
        description = "Cardiologia, dermatologia, ortopedia, ginecologia e mais de 20 especialidades na rede.",
        examples = "Videoconsultas de 30 minutos ou consultas presenciais sem coparticipação.",
    ),
    defaultBenefitCategories[1].copy(
        title = "Exames e Laboratórios",
        description = "Painéis completos de rotina preventiva e análises clínicas em laboratórios credenciados.",
        examples = "Hemograma completo, perfil lipídico, glicemia e urina tipo 1.",
    ),
    defaultBenefitCategories[2].copy(
        title = "Farmácia e Medicamentos",
        description = "Vouchers diretos para medicamentos prescritos de uso contínuo e tratamentos crônicos.",
        examples = "Anti-hipertensivos, hipoglicemiantes e medicamentos ambulatoriais essenciais.",
    ),
)

internal fun isBrazilReserveMarket(
    careCountry: String?,
    walletCurrency: String?,
    fallbackIsPortuguese: Boolean,
): Boolean = when {
    careCountry.equals("BR", ignoreCase = true) -> true
    careCountry.equals("AR", ignoreCase = true) -> false
    walletCurrency.equals("BRL", ignoreCase = true) -> true
    walletCurrency.equals("ARS", ignoreCase = true) -> false
    else -> fallbackIsPortuguese
}

internal fun buildHealthReserveWebUrl(baseUrl: String, tierKey: String): String {
    val cleanBase = baseUrl.trimEnd('/')
    val cleanTier = tierKey.trim().lowercase(Locale.ROOT)
    return if (cleanTier.isNotEmpty() && cleanTier != "free") {
        "$cleanBase/patients/reserva-saude?plan=$cleanTier"
    } else {
        "$cleanBase/patients/reserva-saude"
    }
}

internal fun localizedReservePlans(
    isPortuguese: Boolean,
    isBrazilMarket: Boolean = isPortuguese,
): List<ReservePlan> {
    val basePlans = if (isPortuguese) ptReservePlans else defaultReservePlans
    val paymentFeatureLabel = when {
        isBrazilMarket && isPortuguese -> "Pagamento simples via Pix ou Cartão de crédito"
        isBrazilMarket -> "Pago simple vía Pix o Tarjeta de crédito"
        isPortuguese -> "Pagamento simples via Mercado Pago ou Cartão"
        else -> "Pago simple vía Mercado Pago, transferencia o Tarjeta"
    }
    return basePlans.map { plan ->
        if (plan.tierKey == "cuidado") {
            plan.copy(
                features = plan.features.map { feature ->
                    if (feature.label.contains("Pix", ignoreCase = true)) {
                        feature.copy(label = paymentFeatureLabel)
                    } else {
                        feature
                    }
                },
            )
        } else {
            plan
        }
    }
}

internal fun localizedBenefitCategories(isPortuguese: Boolean): List<BenefitCategoryItem> =
    if (isPortuguese) ptBenefitCategories else defaultBenefitCategories

internal fun getLocalizedPlanByTier(
    tierKey: String,
    isPortuguese: Boolean,
    isBrazilMarket: Boolean = isPortuguese,
): ReservePlan {
    val plans = localizedReservePlans(isPortuguese, isBrazilMarket)
    return plans.find { it.tierKey == tierKey.lowercase() } ?: plans.first()
}

internal fun formatLocalizedCredits(credits: Int, isPortuguese: Boolean): String =
    if (isPortuguese) {
        NumberFormat.getNumberInstance(Locale("pt", "BR")).format(credits)
    } else {
        formatCredits(credits)
    }

internal fun formatLocalizedReferenceAmount(
    amountArs: Int,
    isPortuguese: Boolean,
    isBrazilMarket: Boolean = isPortuguese,
): String {
    if (!isBrazilMarket) return formatArs(amountArs)
    return ExplicitCurrency.formatMinor(amountArs.toLong(), ExplicitCurrency.BRL, fractionDigits = 0).orEmpty()
}

internal fun formatLocalizedMonthlyPlanPrice(
    plan: ReservePlan,
    isPortuguese: Boolean,
    forModal: Boolean = false,
    isBrazilMarket: Boolean = isPortuguese,
): String {
    val monthSuffix = if (isPortuguese) "/ mês" else "/ mes"
    if (plan.priceMonthlyArs <= 0) {
        return when {
            isPortuguese && forModal -> "Grátis para sempre"
            isPortuguese -> "Grátis"
            forModal -> "Gratis para siempre"
            else -> "Gratis"
        }
    }
    if (!isBrazilMarket) {
        return "${formatArs(plan.priceMonthlyArs)} $monthSuffix"
    }
    return when {
        plan.tierKey == "cuidado" -> "BRL 49,90 $monthSuffix"
        plan.tierKey == "familiar" -> "BRL 119,90 $monthSuffix"
        else -> "${formatLocalizedReferenceAmount(plan.priceMonthlyArs, isPortuguese, isBrazilMarket = true)} $monthSuffix"
    }
}

// ── Main Screen Composable ────────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HealthReserveDetailScreen(
    subscriptionTier: String = "free",
    benefitBalanceCredits: Int = 0,
    maxCapCredits: Int = 0,
    careCountry: String? = null,
    walletCurrency: String? = null,
    onBack: () -> Unit = {},
    onActivatePlan: ((String) -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    var activeTier by remember(subscriptionTier) { mutableStateOf(subscriptionTier.lowercase()) }
    var currentCredits by remember(benefitBalanceCredits) { mutableIntStateOf(benefitBalanceCredits) }
    var currentMaxCap by remember(maxCapCredits) { mutableIntStateOf(maxCapCredits.coerceAtLeast(0)) }
    var selectedPlanForActivation by remember { mutableStateOf<ReservePlan?>(null) }
    var isActivating by remember { mutableStateOf(false) }
    var activationSuccessMessage by remember { mutableStateOf<String?>(null) }
    var simulatedMonths by remember { mutableIntStateOf(3) }

    val isPortuguese = isPortugueseUi()
    val isBrazilMarket = isBrazilReserveMarket(
        careCountry = careCountry,
        walletCurrency = walletCurrency,
        fallbackIsPortuguese = isPortuguese,
    )
    val plans = localizedReservePlans(isPortuguese, isBrazilMarket)
    val categories = localizedBenefitCategories(isPortuguese)
    val currentPlan = getLocalizedPlanByTier(activeTier, isPortuguese, isBrazilMarket)
    val progressFraction = calculateProgressFraction(currentCredits, currentMaxCap)

    // BackHandler: cierra modal de activación si está abierto, o regresa a Inicio
    BackHandler {
        if (selectedPlanForActivation != null) {
            selectedPlanForActivation = null
        } else {
            onBack()
        }
    }

    // Animación suave de la barra de progreso al cargar o cambiar saldo
    var targetProgress by remember { mutableFloatStateOf(0f) }
    val animatedProgress by animateFloatAsState(
        targetValue = targetProgress,
        animationSpec = tween(durationMillis = 900, easing = FastOutSlowInEasing),
        label = "HealthReserveProgressAnimation",
    )
    LaunchedEffect(progressFraction) {
        targetProgress = progressFraction
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = healthText("Reserva de Salud", "Reserva de Saúde"),
                            fontSize = AutamedicaTokens.Typography.Section.fontSize,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        Text(
                            text = healthText(
                                es = "Planes Transparentes & Beneficios Acumulables",
                                pt = "Planos Transparentes & Benefícios Acumuláveis",
                            ),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                },
                navigationIcon = {
                    IconButton(
                        onClick = onBack,
                        modifier = Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = healthText("Regresar al inicio", "Voltar ao início"),
                            tint = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = AutamedicaTokens.Colors.Background),
            )
        },
        containerColor = AutamedicaTokens.Colors.Background,
        modifier = modifier,
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            if (activationSuccessMessage != null) {
                item {
                    Surface(
                        shape = AutamedicaTokens.Shapes.Dialog,
                        color = AutamedicaTokens.Colors.SuccessSurface,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.SuccessBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.CheckCircle,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.SuccessText,
                                modifier = Modifier.size(24.dp),
                            )
                            Spacer(Modifier.width(AutamedicaTokens.Spacing.Sm))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = healthText("¡Plan actualizado!", "Plano atualizado!"),
                                    fontSize = AutamedicaTokens.Typography.Body.fontSize,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                                Text(
                                    text = activationSuccessMessage ?: "",
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.SuccessText,
                                )
                            }
                            IconButton(
                                onClick = { activationSuccessMessage = null },
                                modifier = Modifier.size(48.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Close,
                                    contentDescription = healthText("Cerrar", "Fechar"),
                                    tint = AutamedicaTokens.Colors.TextMuted,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }
            }

            // ── 1. Hero Card: Créditos Acumulados & Estimación ARS ────────
            item {
                Surface(
                    shape = AutamedicaTokens.Shapes.SheetTop,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                    shadowElevation = AutamedicaTokens.Elevation.Card,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Surface(
                                shape = AutamedicaTokens.Shapes.Pill,
                                color = AutamedicaTokens.Colors.RxSurface,
                                border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.AutoAwesome,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.Colors.RxText,
                                        modifier = Modifier.size(13.dp),
                                    )
                                    Spacer(Modifier.width(AutamedicaTokens.Spacing.Xxs))
                                    Text(
                                        text = healthText("RESERVA DE SALUD", "RESERVA DE SAÚDE"),
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.RxText,
                                        letterSpacing = 0.6.sp,
                                    )
                                }
                            }

                            Surface(
                                shape = AutamedicaTokens.Shapes.Pill,
                                color = AutamedicaTokens.Colors.SurfaceMuted,
                            ) {
                                Text(
                                    text = if (isPortuguese) "Plano ${currentPlan.name}" else "Plan ${currentPlan.name}",
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = currentPlan.color,
                                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
                                )
                            }
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Bottom,
                            ) {
                                Column {
                                    Text(
                                        text = formatLocalizedCredits(currentCredits, isPortuguese),
                                        fontSize = 42.sp, // Excepción #1255: glifo de display (avatar/emoji/contador), fuera de la escala de texto Figma
                                        fontWeight = FontWeight.Light,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                        letterSpacing = (-1).sp,
                                    )
                                    Text(
                                        text = healthText(
                                            es = "AUTA Créditos disponibles",
                                            pt = "Créditos AUTA disponíveis",
                                        ),
                                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                        fontWeight = FontWeight.Medium,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                    )
                                }

                                Column(horizontalAlignment = Alignment.End) {
                                    val estimatedArs = calculateEstimatedArs(currentCredits)
                                    Text(
                                        text = formatLocalizedReferenceAmount(
                                            estimatedArs,
                                            isPortuguese,
                                            isBrazilMarket = isBrazilMarket,
                                        ),
                                        fontSize = AutamedicaTokens.Typography.Section.fontSize,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.RxText,
                                    )
                                    Text(
                                        text = healthText(
                                            es = "equiv. estimado en red",
                                            pt = "equiv. estimado na rede",
                                        ),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextMuted,
                                    )
                                }
                            }

                            Spacer(Modifier.height(AutamedicaTokens.Spacing.Xxs))

                            LinearProgressIndicator(
                                progress = { animatedProgress },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(10.dp)
                                    .clip(AutamedicaTokens.Shapes.Pill),
                                color = AutamedicaTokens.Colors.BrandCeleste,
                                trackColor = AutamedicaTokens.Colors.SurfaceMuted,
                                strokeCap = StrokeCap.Round,
                            )

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = healthText("0 créditos", "0 créditos"),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextMuted,
                                )
                                Text(
                                    text = if (isPortuguese) {
                                        "Limite acumulável: ${formatLocalizedCredits(currentMaxCap, true)} pts"
                                    } else {
                                        "Tope acumulable: ${formatCredits(currentMaxCap)} pts"
                                    },
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                )
                            }
                        }

                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.RxSurface,
                            border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = healthText(
                                    es = "Si estás sano y no usás tu consulta del mes, tu dinero no se pierde: se transforma en créditos de salud para especialistas, análisis clínicos y farmacia.",
                                    pt = "Se estiver saudável e não usar sua consulta do mês, seu valor não se perde: vira créditos de saúde para especialistas, exames e farmácia.",
                                ),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Sm),
                            )
                        }
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm)) {
                    Text(
                        text = healthText(
                            es = "¿Dónde podés usar tus créditos?",
                            pt = "Onde você pode usar seus créditos?",
                        ),
                        fontSize = AutamedicaTokens.Typography.Section.fontSize,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = healthText(
                            es = "Canjeá directamente en la red de prestadores sin copagos sorpresa.",
                            pt = "Resgate direto na rede credenciada sem copagamentos surpresa.",
                        ),
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            items(categories.size) { index ->
                val category = categories[index]
                val hasEnoughCredits = currentCredits >= category.creditsCost
                BenefitCategoryCard(
                    category = category,
                    currentCredits = currentCredits,
                    hasEnoughCredits = hasEnoughCredits,
                    isBrazilMarket = isBrazilMarket,
                )
            }

            // ── 3. Simulador de Economía: Usa o Acumula ───────────────────
            item {
                Surface(
                    shape = AutamedicaTokens.Shapes.Dialog,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Outlined.AutoAwesome,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.RxText,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = healthText(
                                    es = "Simulador: ¿Cuánto podés acumular?",
                                    pt = "Simulador: quanto você pode acumular?",
                                ),
                                fontSize = AutamedicaTokens.Typography.Body.fontSize,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                        Text(
                            text = healthText(
                                es = "Elegí el tiempo de meses saludables sin consultas para proyectar tus créditos acumulados:",
                                pt = "Escolha a quantidade de meses saudáveis sem consultas para projetar seus créditos acumulados:",
                            ),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                            lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            listOf(1, 3, 6, 12).forEach { months ->
                                val isSelected = simulatedMonths == months
                                FilterChip(
                                    selected = isSelected,
                                    onClick = { simulatedMonths = months },
                                    label = {
                                        Text(
                                            text = if (months == 1) {
                                                healthText("1 mes", "1 mês")
                                            } else {
                                                "$months meses"
                                            },
                                            style = AutamedicaTokens.Typography.Caption,
                                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                                        )
                                    },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = AutamedicaTokens.Colors.BrandCeleste,
                                        selectedLabelColor = AutamedicaTokens.Colors.OnBrandCeleste,
                                        containerColor = AutamedicaTokens.Colors.SurfaceSubtle,
                                        labelColor = AutamedicaTokens.Colors.TextSecondary,
                                    ),
                                    border = FilterChipDefaults.filterChipBorder(
                                        enabled = true,
                                        selected = isSelected,
                                        borderColor = if (isSelected) AutamedicaTokens.Colors.BrandCeleste else AutamedicaTokens.Colors.Border,
                                    ),
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }

                        val projectedCredits = simulatedMonths * 22
                        val projectedArs = calculateEstimatedArs(projectedCredits)

                        Surface(
                            shape = AutamedicaTokens.Shapes.Card,
                            color = AutamedicaTokens.Colors.RxSurface,
                            border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column {
                                    Text(
                                        text = if (isPortuguese) {
                                            "+$projectedCredits Créditos AUTA"
                                        } else {
                                            "+$projectedCredits AUTA Créditos"
                                        },
                                        fontSize = AutamedicaTokens.Typography.Section.fontSize,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.TextPrimary,
                                    )
                                    Text(
                                        text = "Equivalente estimado: ${
                                            formatLocalizedReferenceAmount(
                                                projectedArs,
                                                isPortuguese,
                                                isBrazilMarket = isBrazilMarket,
                                            )
                                        }",
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.RxText,
                                    )
                                }
                                Surface(
                                    shape = AutamedicaTokens.Shapes.Pill,
                                    color = AutamedicaTokens.Colors.Surface,
                                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.RxBorder),
                                ) {
                                    Text(
                                        text = when {
                                            projectedCredits >= 100 -> healthText("Especialistas desbloqueados", "Especialistas liberados")
                                            projectedCredits >= 60 -> healthText("Check-up desbloqueado", "Check-up liberado")
                                            projectedCredits >= 55 -> healthText("Farmacia desbloqueada", "Farmácia liberada")
                                            else -> healthText("Acumulación inicial", "Acúmulo inicial")
                                        },
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.Bold,
                                        color = AutamedicaTokens.Colors.RxText,
                                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Xxs),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // ── 4. Comparador de Planes: Free, Cuidado, Familiar ──────────
            item {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    Text(
                        text = healthText("Comparador de Planes", "Comparador de Planos"),
                        fontSize = AutamedicaTokens.Typography.Section.fontSize,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                    Text(
                        text = healthText(
                            es = "Transparencia total. Cambiá o cancelá tu suscripción cuando lo decidas.",
                            pt = "Transparência total. Altere ou cancele sua assinatura quando quiser.",
                        ),
                        fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }

            items(plans.size) { index ->
                val plan = plans[index]
                val isCurrentPlan = plan.tierKey == activeTier
                DetailedPlanCard(
                    plan = plan,
                    isCurrentPlan = isCurrentPlan,
                    isBrazilMarket = isBrazilMarket,
                    onSelect = {
                        if (!isCurrentPlan) {
                            selectedPlanForActivation = plan
                        }
                    },
                )
            }

            // ── 5. Preguntas Frecuentes (FAQ) ──────────────────────────────
            item {
                Surface(
                    shape = AutamedicaTokens.Shapes.Dialog,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    ) {
                        Text(
                            text = healthText("Preguntas Frecuentes", "Perguntas Frequentes"),
                            fontSize = AutamedicaTokens.Typography.Body.fontSize,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )

                        FaqAccordionItem(
                            question = healthText(
                                es = "¿Qué sucede si no uso mi consulta en el mes?",
                                pt = "O que acontece se eu não usar minha consulta no mês?",
                            ),
                            answer = healthText(
                                es = "Si tenés el Plan Cuidado o Familiar, sumás automáticamente 22 AUTA Créditos a tu Reserva de Salud para canjear más adelante en especialistas, análisis clínicos o farmacia.",
                                pt = "Se você tem o Plano Cuidado ou Familiar, soma automaticamente 22 Créditos AUTA à sua Reserva de Saúde para resgatar depois em especialistas, exames ou farmácia.",
                            ),
                        )
                        FaqAccordionItem(
                            question = healthText("¿Los créditos vencen?", "Os créditos vencem?"),
                            answer = healthText(
                                es = "Tienen una vigencia de hasta 24 meses mientras mantengas tu suscripción activa, permitiéndote acumular hasta el tope fijado por tu plan.",
                                pt = "Eles têm validade de até 24 meses enquanto você mantiver sua assinatura ativa, permitindo acumular até o limite do seu plano.",
                            ),
                        )
                        FaqAccordionItem(
                            question = healthText("¿Cómo canjeo mis créditos?", "Como resgato meus créditos?"),
                            answer = healthText(
                                es = "Directamente desde la app: seleccionás el servicio deseado en la red conveniada, generás tu voucher digital e ingresás a la consulta o presentás el código en farmacia.",
                                pt = "Diretamente pelo app: escolha o serviço desejado na rede credenciada, gere seu voucher digital e acesse a consulta ou apresente o código na farmácia.",
                            ),
                        )
                        FaqAccordionItem(
                            question = healthText("¿Puedo cancelar mi plan cuando quiera?", "Posso cancelar meu plano quando quiser?"),
                            answer = healthText(
                                es = "Sí, 100% online y en cualquier momento sin períodos mínimos de permanencia ni penalizaciones.",
                                pt = "Sim, 100% online e a qualquer momento, sem fidelidade mínima nem multas.",
                            ),
                        )
                    }
                }
            }

            // Disclaimer Legal
            item {
                Text(
                    text = healthText(
                        es = "AutaMedica es una plataforma tecnológica de telemedicina y programa de beneficios en red conveniada. No es una empresa de medicina prepaga ni aseguradora.",
                        pt = "A AutaMedica é uma plataforma tecnológica de telemedicina e programa de benefícios em rede credenciada. Não é operadora de plano de saúde nem seguradora.",
                    ),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    textAlign = TextAlign.Center,
                    lineHeight = AutamedicaTokens.Typography.Caption.lineHeight,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = AutamedicaTokens.Spacing.Xs),
                )
            }

            item { Spacer(Modifier.height(AutamedicaTokens.Spacing.Lg)) }
        }
    }

    // ── 6. Bottom Sheet de Confirmación y Activación ───────────────
    val planToActivate = selectedPlanForActivation
    if (planToActivate != null) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = {
                if (!isActivating) {
                    selectedPlanForActivation = null
                }
            },
            sheetState = sheetState,
            containerColor = AutamedicaTokens.Colors.Surface,
            scrimColor = AutamedicaTokens.VideoOverlay.Scrim,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Lg),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text(
                            text = if (isPortuguese) {
                                "Ativar Plano ${planToActivate.name}"
                            } else {
                                "Activar Plan ${planToActivate.name}"
                            },
                            fontSize = AutamedicaTokens.Typography.Title.fontSize,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                        Text(
                            text = formatLocalizedMonthlyPlanPrice(
                                plan = planToActivate,
                                isPortuguese = isPortuguese,
                                forModal = true,
                                isBrazilMarket = isBrazilMarket,
                            ),
                            fontSize = AutamedicaTokens.Typography.Body.fontSize,
                            color = AutamedicaTokens.Colors.RxText,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    IconButton(
                        onClick = { selectedPlanForActivation = null },
                        enabled = !isActivating,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Close,
                            contentDescription = healthText("Cerrar modal", "Fechar modal"),
                            tint = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                }

                Surface(
                    shape = AutamedicaTokens.Shapes.Card,
                    color = AutamedicaTokens.Colors.SurfaceSubtle,
                    border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Text(
                            text = healthText("Beneficios incluidos:", "Benefícios incluídos:"),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                        planToActivate.features.filter { it.included }.forEach { feature ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    imageVector = Icons.Outlined.Check,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.SuccessText,
                                    modifier = Modifier.size(15.dp),
                                )
                                Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = feature.label,
                                    fontSize = AutamedicaTokens.Typography.Caption.fontSize,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                        }
                    }
                }

                if (planToActivate.priceMonthlyArs > 0) {
                    Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                        Text(
                            text = healthText("Método de pago:", "Forma de pagamento:"),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                        ) {
                            Surface(
                                shape = AutamedicaTokens.Shapes.Card,
                                color = AutamedicaTokens.Colors.RxSurface,
                                border = BorderStroke(1.5.dp, AutamedicaTokens.Colors.RxVivid),
                                modifier = Modifier.weight(1f),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.MonetizationOn,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.Colors.RxText,
                                        modifier = Modifier.size(16.dp),
                                    )
                                    Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
                                    Text(
                                        text = if (isBrazilMarket) {
                                            healthText("Pix / Transferencia", "Pix / Transferência")
                                        } else {
                                            healthText("Mercado Pago / Transferencia", "Mercado Pago / Transferência")
                                        },
                                        style = AutamedicaTokens.Typography.Caption,
                                        fontWeight = FontWeight.SemiBold,
                                        color = AutamedicaTokens.Colors.RxText,
                                    )
                                }
                            }

                            Surface(
                                shape = AutamedicaTokens.Shapes.Card,
                                color = AutamedicaTokens.Colors.SurfaceSubtle,
                                border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                                modifier = Modifier.weight(1f),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.CreditCard,
                                        contentDescription = null,
                                        tint = AutamedicaTokens.Colors.TextMuted,
                                        modifier = Modifier.size(16.dp),
                                    )
                                    Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
                                    Text(
                                        text = healthText("Tarjeta Déb./Créd.", "Cartão Déb./Créd."),
                                        style = AutamedicaTokens.Typography.Caption,
                                        color = AutamedicaTokens.Colors.TextSecondary,
                                    )
                                }
                            }
                        }
                    }
                }

                val (confirmBg, confirmFg) = if (planToActivate.tierKey == "cuidado") {
                    AutamedicaTokens.Colors.BrandCeleste to AutamedicaTokens.Colors.OnBrandCeleste
                } else {
                    planToActivate.color to Color.White
                }
                Button(
                    onClick = {
                        onActivatePlan?.invoke(planToActivate.tierKey)
                        selectedPlanForActivation = null
                    },
                    enabled = !isActivating && onActivatePlan != null,
                    modifier = Modifier
                        .fillMaxWidth()
                        .sizeIn(minHeight = AutamedicaTokens.Sizing.ButtonHeight),
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = confirmBg,
                        contentColor = confirmFg,
                    ),
                ) {
                    if (isActivating) {
                        CircularProgressIndicator(
                            color = confirmFg,
                            modifier = Modifier.size(20.dp),
                            strokeWidth = 2.dp,
                        )
                        Spacer(Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = healthText("Activando plan...", "Ativando plano..."),
                            fontWeight = FontWeight.Bold,
                            fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        )
                    } else {
                        Text(
                            text = when {
                                onActivatePlan == null -> healthText("Activación no disponible", "Ativação indisponível")
                                planToActivate.priceMonthlyArs > 0 -> healthText("Confirmar y Activar", "Confirmar e Ativar")
                                else -> healthText("Confirmar Plan Gratuito", "Confirmar Plano Gratuito")
                            },
                            fontWeight = FontWeight.Bold,
                            fontSize = AutamedicaTokens.Typography.Body.fontSize,
                        )
                    }
                }

                Text(
                    text = healthText(
                        es = "Podés cancelar o cambiar tu plan en cualquier momento sin penalizaciones.",
                        pt = "Você pode cancelar ou alterar seu plano a qualquer momento sem multas.",
                    ),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(AutamedicaTokens.Spacing.Md))
            }
        }
    }
}
