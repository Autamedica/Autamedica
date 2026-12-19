package com.autamedica.android.presentation.health

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class HealthReserveDetailTest {

    @Test
    fun `calculateEstimatedArs calculates realistic healthcare market equivalents`() {
        assertThat(calculateEstimatedArs(0)).isEqualTo(0)
        assertThat(calculateEstimatedArs(22)).isEqualTo(3_300)
        assertThat(calculateEstimatedArs(55)).isEqualTo(8_250)
        assertThat(calculateEstimatedArs(60)).isEqualTo(9_000)
        assertThat(calculateEstimatedArs(100)).isEqualTo(15_000)
        assertThat(calculateEstimatedArs(600)).isEqualTo(90_000)
    }

    @Test
    fun `calculateProgressFraction calculates fraction and clamps safely`() {
        assertThat(calculateProgressFraction(0, 600)).isEqualTo(0f)
        assertThat(calculateProgressFraction(300, 600)).isEqualTo(0.5f)
        assertThat(calculateProgressFraction(600, 600)).isEqualTo(1f)
        assertThat(calculateProgressFraction(750, 600)).isEqualTo(1f)
        assertThat(calculateProgressFraction(-50, 600)).isEqualTo(0f)
        assertThat(calculateProgressFraction(100, 0)).isEqualTo(0f)
    }

    @Test
    fun `getPlanByTier resolves canonical plans accurately`() {
        val freePlan = getPlanByTier("free")
        assertThat(freePlan.tierKey).isEqualTo("free")
        assertThat(freePlan.priceMonthlyArs).isEqualTo(0)
        assertThat(freePlan.monthlyCredits).isEqualTo(0)
        assertThat(freePlan.maxCapCredits).isEqualTo(0)

        val cuidadoPlan = getPlanByTier("cuidado")
        assertThat(cuidadoPlan.tierKey).isEqualTo("cuidado")
        assertThat(cuidadoPlan.priceMonthlyArs).isEqualTo(4_990)
        assertThat(cuidadoPlan.monthlyCredits).isEqualTo(22)
        assertThat(cuidadoPlan.maxCapCredits).isEqualTo(600)
        assertThat(cuidadoPlan.isPopular).isTrue()

        val familiarPlan = getPlanByTier("familiar")
        assertThat(familiarPlan.tierKey).isEqualTo("familiar")
        assertThat(familiarPlan.priceMonthlyArs).isEqualTo(12_990)
        assertThat(familiarPlan.monthlyCredits).isEqualTo(66)
        assertThat(familiarPlan.maxCapCredits).isEqualTo(1_800)

        // Case insensitivity
        assertThat(getPlanByTier("CUIDADO").tierKey).isEqualTo("cuidado")
        assertThat(getPlanByTier("Familiar").tierKey).isEqualTo("familiar")

        // Unknown defaults to first plan (Free)
        assertThat(getPlanByTier("unknown_tier").tierKey).isEqualTo("free")
    }

    @Test
    fun `defaultReservePlans contains exactly Free, Cuidado and Familiar with faithful features`() {
        assertThat(defaultReservePlans).hasSize(3)

        val tiers = defaultReservePlans.map { it.tierKey }
        assertThat(tiers).containsExactly("free", "cuidado", "familiar").inOrder()

        val free = defaultReservePlans[0]
        val cuidado = defaultReservePlans[1]
        val familiar = defaultReservePlans[2]

        // Free plan: no reserve
        val freeReserveFeature = free.features.firstOrNull { it.label.contains("Reserva") }
        assertThat(freeReserveFeature?.included).isFalse()

        // Cuidado plan: 1 consultation included + 22 monthly credits accrual
        val cuidadoAccrualFeature = cuidado.features.firstOrNull { it.label.contains("Usa o Acumula") }
        assertThat(cuidadoAccrualFeature?.included).isTrue()
        assertThat(cuidado.monthlyCredits).isEqualTo(22)

        // Familiar plan: shared coverage for up to 4 members + 66 credits
        val familiarCoverageFeature = familiar.features.firstOrNull { it.label.contains("4 integrantes") }
        assertThat(familiarCoverageFeature?.included).isTrue()
        assertThat(familiar.monthlyCredits).isEqualTo(66)
    }

    @Test
    fun `defaultBenefitCategories contains specialists, labs and pharmacy with canonical redemption costs`() {
        assertThat(defaultBenefitCategories).hasSize(3)

        val keys = defaultBenefitCategories.map { it.categoryKey }
        assertThat(keys).containsExactly("specialists", "labs", "pharmacy").inOrder()

        val specialists = defaultBenefitCategories[0]
        assertThat(specialists.creditsCost).isEqualTo(100)
        assertThat(specialists.referenceMarketPriceArs).isEqualTo(15_000)
        assertThat(specialists.title).contains("Especialistas")

        val labs = defaultBenefitCategories[1]
        assertThat(labs.creditsCost).isEqualTo(60)
        assertThat(labs.referenceMarketPriceArs).isEqualTo(9_000)
        assertThat(labs.title).contains("Laboratorios")

        val pharmacy = defaultBenefitCategories[2]
        assertThat(pharmacy.creditsCost).isEqualTo(55)
        assertThat(pharmacy.referenceMarketPriceArs).isEqualTo(8_000)
        assertThat(pharmacy.title).contains("Farmacia")
    }

    @Test
    fun `formatCredits formats numbers with thousands separators`() {
        val formatted = formatCredits(1800)
        assertThat(formatted).contains("1.800")
    }

    @Test
    fun `formatArs formats currency without decimals`() {
        val formatted = formatArs(15000)
        assertThat(formatted).contains("15.000")
        assertThat(formatted).contains("ARS")
        assertThat(formatted).doesNotContain("$")
    }

    @Test
    fun `portuguese localization provides pt-BR plans, categories, and BRL formatting`() {
        val ptPlans = localizedReservePlans(isPortuguese = true)
        assertThat(ptPlans.map { it.name }).containsExactly("Gratuito", "Cuidado", "Familiar").inOrder()
        assertThat(ptPlans[1].badgeText).isEqualTo("Mais Escolhido")
        assertThat(ptPlans[1].summaryText).doesNotContain("usás")
        assertThat(ptPlans[1].summaryText).doesNotContain("acumulás")

        assertThat(formatLocalizedMonthlyPlanPrice(ptPlans[0], isPortuguese = true)).isEqualTo("Grátis")
        assertThat(formatLocalizedMonthlyPlanPrice(ptPlans[0], isPortuguese = true, forModal = true))
            .isEqualTo("Grátis para sempre")
        assertThat(formatLocalizedMonthlyPlanPrice(ptPlans[1], isPortuguese = true)).isEqualTo("BRL 49,90 / mês")
        assertThat(formatLocalizedMonthlyPlanPrice(ptPlans[2], isPortuguese = true)).isEqualTo("BRL 119,90 / mês")

        val ptCategories = localizedBenefitCategories(isPortuguese = true)
        assertThat(ptCategories.map { it.title }).containsExactly(
            "Consultas com Especialistas",
            "Exames e Laboratórios",
            "Farmácia e Medicamentos",
        ).inOrder()

        val refFormatted = formatLocalizedReferenceAmount(15_000, isPortuguese = true)
        assertThat(refFormatted).contains("BRL")
        assertThat(refFormatted).contains("150")
        assertThat(refFormatted).doesNotContain("15.000")
    }

    @Test
    fun `argentine patient on Portuguese device sees ARS pricing and Mercado Pago instead of BRL or Pix`() {
        val isBrazil = isBrazilReserveMarket(
            careCountry = "AR",
            walletCurrency = "ARS",
            fallbackIsPortuguese = true,
        )
        assertThat(isBrazil).isFalse()

        val plans = localizedReservePlans(isPortuguese = true, isBrazilMarket = isBrazil)
        val cuidado = plans.first { it.tierKey == "cuidado" }
        assertThat(cuidado.features.none { it.label.contains("Pix", ignoreCase = true) }).isTrue()
        assertThat(cuidado.features.any { it.label.contains("Mercado Pago") }).isTrue()

        val cuidadoPrice = formatLocalizedMonthlyPlanPrice(
            plan = cuidado,
            isPortuguese = true,
            isBrazilMarket = isBrazil,
        )
        assertThat(cuidadoPrice).contains("ARS")
        assertThat(cuidadoPrice).doesNotContain("BRL")
        assertThat(cuidadoPrice).contains("/ mês")

        val refFormatted = formatLocalizedReferenceAmount(
            amountArs = 15_000,
            isPortuguese = true,
            isBrazilMarket = isBrazil,
        )
        assertThat(refFormatted).contains("15.000")
        assertThat(refFormatted).doesNotContain("BRL")
    }

    @Test
    fun `brazilian patient on Spanish device sees BRL pricing and Pix regardless of locale`() {
        val isBrazil = isBrazilReserveMarket(
            careCountry = "BR",
            walletCurrency = "BRL",
            fallbackIsPortuguese = false,
        )
        assertThat(isBrazil).isTrue()

        val plans = localizedReservePlans(isPortuguese = false, isBrazilMarket = isBrazil)
        val cuidado = plans.first { it.tierKey == "cuidado" }
        assertThat(cuidado.features.any { it.label.contains("Pix") }).isTrue()

        val cuidadoPrice = formatLocalizedMonthlyPlanPrice(
            plan = cuidado,
            isPortuguese = false,
            isBrazilMarket = isBrazil,
        )
        assertThat(cuidadoPrice).isEqualTo("BRL 49,90 / mes")
    }

    @Test
    fun `buildHealthReserveWebUrl points to patient web portal with optional plan parameter`() {
        assertThat(buildHealthReserveWebUrl("https://portal.localhost/", "cuidado"))
            .isEqualTo("https://portal.localhost/patients/reserva-saude?plan=cuidado")
        assertThat(buildHealthReserveWebUrl("https://portal.localhost", "free"))
            .isEqualTo("https://portal.localhost/patients/reserva-saude")
    }
}
