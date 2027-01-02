package com.autamedica.android.presentation.payments

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import com.autamedica.android.data.repository.PatientClinicStore
import com.autamedica.android.data.repository.RenaperIdentityClient
import com.autamedica.android.domain.model.AnamnesisSection
import com.autamedica.android.domain.model.AnamnesisSummary
import com.autamedica.android.domain.model.Appointment
import com.autamedica.android.domain.model.AppointmentStatus
import com.autamedica.android.domain.model.AppointmentType
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.domain.model.DispatchClaimResult
import com.autamedica.android.domain.model.DoctorBookingInfo
import com.autamedica.android.domain.model.DoctorDutyStatus
import com.autamedica.android.domain.model.PatientPreventiveProfile
import com.autamedica.android.domain.model.PatientProfileSnapshot
import com.autamedica.android.domain.model.PharmacyDispatchRequest
import com.autamedica.android.domain.model.PortalNotification
import com.autamedica.android.domain.model.RenaperIdentity
import com.autamedica.android.domain.model.RenaperSexId
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.model.WalletMovement
import com.autamedica.android.domain.model.WalletTopupStatus
import com.autamedica.android.domain.repository.AppointmentPaymentExecution
import com.autamedica.android.domain.repository.AppointmentRepository
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.DispatchCheckoutResult
import com.autamedica.android.domain.repository.HealthRepository
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.domain.repository.ProfileRepository
import com.autamedica.android.domain.repository.TelemedicineRepository
import com.autamedica.android.domain.repository.TelemedicineSessionInfo
import com.autamedica.android.domain.repository.UserRegistrationResult
import com.autamedica.android.domain.repository.WalletBalanceDetails
import com.autamedica.android.domain.repository.WalletRepository
import com.autamedica.android.presentation.appointments.AppointmentsViewModel
import com.autamedica.android.presentation.consultation.ConsultationHubViewModel
import com.autamedica.android.presentation.dashboard.DashboardViewModel
import com.autamedica.android.presentation.pharmacy.PharmacyIntakeViewModel
import com.autamedica.android.presentation.pharmacy.components.OnDutyDoctorInfo
import com.autamedica.android.presentation.profile.ProfileViewModel
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Before
import org.junit.Test
import java.net.UnknownHostException

@OptIn(ExperimentalCoroutinesApi::class)
class BricksThreePlacesViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    private val syntheticArUser = User(
        id = "patient-ar-synthetic",
        email = "paciente.ar@example.com",
        role = UserRole.PATIENT,
        firstName = "Lucia",
        lastName = "Gomez",
        phone = "+5491122334455",
    )

    private val syntheticFormData = BricksFormData(
        token = "tok_synthetic_visa_ar",
        paymentMethodId = "visa",
        installments = 1,
        payerEmail = "paciente.ar@example.com",
    )

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    // ── PLACE 1: GUARDIA ANDROID (PharmacyIntakeViewModel) ──────────────────

    @Test
    fun `guardia AR mounts Bricks, guards double tap, preserves queue on error, supports Checkout Pro fallback, and requires server verification`() =
        runTest(testDispatcher) {
            val arDispatch = PharmacyDispatchRequest(
                id = "11111111-1111-4111-8111-111111111111",
                careCountry = "AR",
                currency = "ARS",
                priceMinor = 3_800_000,
                patientDni = "28999888",
                patientPhone = "+5491122334455",
                patientName = "Lucia Gomez",
                status = "in_call",
                cloudflareRoomId = "cf-room-ar-guardia",
                createdAt = "2026-12-25T10:00:00Z",
            )
            val pharmacyRepo = FakeBricksPharmacyRepo(activeRequest = arDispatch)
            val vm = PharmacyIntakeViewModel(
                savedStateHandle = SavedStateHandle(),
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "AR"),
                pharmacyDispatchRepository = pharmacyRepo,
            )
            testScheduler.runCurrent()

            assertThat(vm.uiState.value.activeRequestId).isEqualTo(arDispatch.id)
            assertThat(vm.uiState.value.requiresDispatchPayment).isTrue()

            // Mounts Bricks AR instead of launching Checkout Pro redirect
            vm.beginDispatchCheckout()
            testScheduler.runCurrent()
            val session = vm.uiState.value.activeBricksPayment
            assertThat(session).isNotNull()
            assertThat(session!!.context).isEqualTo(BricksPaymentContext.GUARDIA)
            assertThat(session.amountMinor).isEqualTo(3_800_000L)
            assertThat(vm.uiState.value.paymentCheckoutUrl).isNull()
            assertThat(pharmacyRepo.checkoutProCalls).isEqualTo(0)

            // Double-tap does not overwrite session or start Checkout Pro
            vm.beginDispatchCheckout()
            testScheduler.runCurrent()
            assertThat(vm.uiState.value.activeBricksPayment).isEqualTo(session)
            assertThat(pharmacyRepo.checkoutProCalls).isEqualTo(0)

            // Offline error keeps queue intact for retry
            pharmacyRepo.bricksResult = Result.failure(UnknownHostException("offline"))
            val failed = vm.submitBricksPayment(session.idempotencyKey, syntheticFormData)
            assertThat(failed.isFailure).isTrue()
            assertThat(vm.uiState.value.activeRequestId).isEqualTo(arDispatch.id)
            assertThat(vm.uiState.value.readyToJoinCall).isFalse()

            // Even if Bricks returns approved, server verification still reporting pending must NOT unlock call
            pharmacyRepo.bricksResult = Result.success(
                BricksSubmissionResult(status = "approved", paymentId = "mp-1", reconciled = false),
            )
            pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult(status = "pending"))
            val pendingServer = vm.submitBricksPayment(session.idempotencyKey, syntheticFormData)
            assertThat(pendingServer.getOrNull()?.status).isEqualTo("pending")
            assertThat(vm.uiState.value.readyToJoinCall).isFalse()

            // Server confirms approved -> unlocks readyToJoinCall
            pharmacyRepo.paymentStatusResult = Result.success(DispatchCheckoutResult(status = "approved"))
            val approvedServer = vm.submitBricksPayment(session.idempotencyKey, syntheticFormData)
            assertThat(approvedServer.getOrNull()?.status).isEqualTo("approved")
            assertThat(vm.uiState.value.paymentStatus).isEqualTo("approved")
            assertThat(vm.uiState.value.readyToJoinCall).isTrue()

            // Fallback to Checkout Pro closes Bricks and opens URL without losing request
            pharmacyRepo.paymentStatusResult = Result.success(
                DispatchCheckoutResult("not_started", externalAmountCents = 3_800_000L),
            )
            val fallbackVm = PharmacyIntakeViewModel(
                savedStateHandle = SavedStateHandle(),
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "AR"),
                pharmacyDispatchRepository = pharmacyRepo,
            )
            testScheduler.runCurrent()
            fallbackVm.beginDispatchCheckout()
            testScheduler.runCurrent()
            assertThat(fallbackVm.uiState.value.activeBricksPayment).isNotNull()
            fallbackVm.fallbackToCheckoutProFromBricks()
            testScheduler.runCurrent()
            assertThat(fallbackVm.uiState.value.activeBricksPayment).isNull()
            assertThat(fallbackVm.uiState.value.paymentCheckoutUrl)
                .isEqualTo("https://www.mercadopago.com.ar/checkout/pro-fallback")
            assertThat(fallbackVm.uiState.value.activeRequestId).isEqualTo(arDispatch.id)

            vm.viewModelScope.cancel()
            fallbackVm.viewModelScope.cancel()
        }

    @Test
    fun `guardia credited consultation never opens Bricks and Brazil stays on Checkout Pro`() =
        runTest(testDispatcher) {
            val creditedArDispatch = PharmacyDispatchRequest(
                id = "11111111-1111-4111-8111-111111111112",
                careCountry = "AR",
                currency = "ARS",
                priceMinor = 3_800_000,
                patientDni = "28999888",
                patientPhone = "+5491122334455",
                patientName = "Lucia Gomez",
                status = "searching",
                cloudflareRoomId = "cf-room-credited",
                createdAt = "2026-12-25T10:00:00Z",
                fundedByCredit = true,
            )
            val creditedRepo = FakeBricksPharmacyRepo(activeRequest = creditedArDispatch)
            val creditedVm = PharmacyIntakeViewModel(
                savedStateHandle = SavedStateHandle(),
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "AR"),
                pharmacyDispatchRepository = creditedRepo,
            )
            testScheduler.runCurrent()

            creditedVm.beginDispatchCheckout()
            testScheduler.runCurrent()
            assertThat(creditedVm.uiState.value.fundedByCredit).isTrue()
            assertThat(creditedVm.uiState.value.activeBricksPayment).isNull()
            assertThat(creditedVm.uiState.value.paymentCheckoutUrl).isNull()
            assertThat(creditedRepo.checkoutProCalls).isEqualTo(0)

            // Brazil (BR / BRL 79.00) must stay on Checkout Pro
            val brDispatch = PharmacyDispatchRequest(
                id = "11111111-1111-4111-8111-111111111113",
                careCountry = "BR",
                currency = "BRL",
                priceMinor = 7900,
                patientDni = "52998224725",
                patientPhone = "+5511999998888",
                patientName = "Maria Silva",
                status = "searching",
                cloudflareRoomId = "cf-room-br",
                createdAt = "2026-12-25T10:00:00Z",
            )
            val brRepo = FakeBricksPharmacyRepo(activeRequest = brDispatch)
            val brVm = PharmacyIntakeViewModel(
                savedStateHandle = SavedStateHandle(),
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "BR"),
                pharmacyDispatchRepository = brRepo,
            )
            testScheduler.runCurrent()

            brVm.beginDispatchCheckout()
            testScheduler.runCurrent()
            assertThat(brVm.uiState.value.activeBricksPayment).isNull()
            assertThat(brVm.uiState.value.paymentCheckoutUrl).startsWith("https://")
            assertThat(brRepo.checkoutProCalls).isEqualTo(1)

            creditedVm.viewModelScope.cancel()
            brVm.viewModelScope.cancel()
        }

    @Test
    fun `guardia AR mixed wallet mounts Bricks only for ARS 18000 difference, settles 100pct wallet without Bricks, and exposes walletReleased on rejection`() =
        runTest(testDispatcher) {
            val arDispatch = PharmacyDispatchRequest(
                id = "11111111-1111-4111-8111-111111111199",
                careCountry = "AR",
                currency = "ARS",
                priceMinor = 3_800_000,
                patientDni = "28999888",
                patientPhone = "+5491122334455",
                patientName = "Lucia Gomez",
                status = "pending_payment",
                cloudflareRoomId = "cf-room-ar-mixed",
                createdAt = "2026-12-27T01:00:00Z",
            )
            val mixedRepo = FakeBricksPharmacyRepo(activeRequest = arDispatch)
            mixedRepo.paymentStatusResult = Result.success(
                DispatchCheckoutResult(
                    status = "not_started",
                    totalAmountCents = 3_800_000L,
                    walletAppliedCents = 2_000_000L,
                    externalAmountCents = 1_800_000L,
                ),
            )
            val vm = PharmacyIntakeViewModel(
                savedStateHandle = SavedStateHandle(),
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "AR"),
                pharmacyDispatchRepository = mixedRepo,
            )
            testScheduler.runCurrent()

            vm.beginDispatchCheckout()
            testScheduler.runCurrent()

            val session = vm.uiState.value.activeBricksPayment
            assertThat(session).isNotNull()
            assertThat(session!!.amountMinor).isEqualTo(1_800_000L)
            assertThat(session.totalAmountMinor).isEqualTo(3_800_000L)
            assertThat(session.walletAppliedMinor).isEqualTo(2_000_000L)
            assertThat(session.isMixedWalletPayment).isTrue()
            val hostedUrl = BricksPaymentPolicy.buildHostedBrickUrl(
                baseOrigin = "https://paciente.autamedica.com",
                amountMinor = session.amountMinor,
                locale = "es-AR",
            )
            assertThat(hostedUrl).contains("amountMinor=1800000")

            // Rejected Bricks payment releases wallet hold without losing queue
            mixedRepo.bricksResult = Result.success(
                BricksSubmissionResult(
                    status = "rejected",
                    paymentId = "mp-rej-1",
                    amountCents = 1_800_000L,
                    totalAmountCents = 3_800_000L,
                    walletAppliedCents = 2_000_000L,
                    externalAmountCents = 1_800_000L,
                    walletReleased = true,
                    reconciled = true,
                ),
            )
            mixedRepo.paymentStatusResult = Result.success(
                DispatchCheckoutResult(
                    status = "rejected",
                    totalAmountCents = 3_800_000L,
                    walletAppliedCents = 2_000_000L,
                    externalAmountCents = 1_800_000L,
                    walletReleased = true,
                ),
            )
            val submitRes = vm.submitBricksPayment("brk_grd_mixed_0000000001", syntheticFormData)
            assertThat(submitRes.isSuccess).isTrue()
            assertThat(mixedRepo.bricksExpectedAmount).isEqualTo(1_800_000L)
            assertThat(vm.uiState.value.walletReleased).isTrue()
            assertThat(vm.uiState.value.activeRequestId).isEqualTo(arDispatch.id)

            mixedRepo.checkoutResult = DispatchCheckoutResult(
                status = "pending",
                checkoutUrl = "https://example.invalid/difference",
                totalAmountCents = 3_800_000L,
                walletAppliedCents = 2_000_000L,
                externalAmountCents = 1_800_000L,
            )
            mixedRepo.paymentStatusResult = Result.success(mixedRepo.checkoutResult)
            vm.fallbackToCheckoutProFromBricks()
            testScheduler.runCurrent()
            assertThat(mixedRepo.checkoutExpectedAmount).isEqualTo(1_800_000L)
            assertThat(vm.uiState.value.paymentCheckoutUrl).isEqualTo(mixedRepo.checkoutResult.checkoutUrl)
            assertThat(vm.uiState.value.walletAppliedMinor).isEqualTo(2_000_000L)

            // 100% wallet coverage -> settles via create endpoint without mounting Bricks
            val fullWalletRepo = FakeBricksPharmacyRepo(activeRequest = arDispatch)
            fullWalletRepo.paymentStatusResult = Result.success(
                DispatchCheckoutResult(
                    status = "not_started",
                    totalAmountCents = 3_800_000L,
                    walletAppliedCents = 3_800_000L,
                    externalAmountCents = 0L,
                ),
            )
            fullWalletRepo.checkoutResult = DispatchCheckoutResult(
                status = "approved",
                fundedByCredit = true,
                totalAmountCents = 3_800_000L,
                walletAppliedCents = 3_800_000L,
                externalAmountCents = 0L,
            )
            val fullVm = PharmacyIntakeViewModel(
                savedStateHandle = SavedStateHandle(),
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "AR"),
                pharmacyDispatchRepository = fullWalletRepo,
            )
            testScheduler.runCurrent()
            assertThat(fullVm.uiState.value.isWalletFull).isTrue()
            fullVm.beginDispatchCheckout()
            fullVm.beginDispatchCheckout()
            testScheduler.runCurrent()
            assertThat(fullWalletRepo.checkoutExpectedAmount).isEqualTo(0L)
            assertThat(fullVm.uiState.value.activeBricksPayment).isNull()
            assertThat(fullVm.uiState.value.paymentCheckoutUrl).isNull()
            assertThat(fullVm.uiState.value.paymentStatus).isEqualTo("approved")
            assertThat(fullVm.uiState.value.fundedByCredit).isTrue()
            assertThat(fullVm.uiState.value.showsQueueRadar).isTrue()
            assertThat(fullVm.uiState.value.canStartCheckout).isFalse()
            assertThat(fullWalletRepo.checkoutProCalls).isEqualTo(1)

            vm.viewModelScope.cancel()
            fullVm.viewModelScope.cancel()
        }

    @Test
    fun `guardia cannot default to full price before quote or follow a mismatched Checkout Pro URL`() =
        runTest(testDispatcher) {
            val dispatch = PharmacyDispatchRequest(
                id = "wallet", careCountry = "AR", currency = "ARS", priceMinor = 3_800_000,
                patientDni = "", patientPhone = "", cloudflareRoomId = "",
                status = "pending_payment", createdAt = "2027-01-01T00:00:00Z",
            )
            val repo = FakeBricksPharmacyRepo(dispatch)
            repo.paymentStatusResult = Result.success(DispatchCheckoutResult("not_started"))
            val vm = PharmacyIntakeViewModel(
                SavedStateHandle(), FakeBricksAuthRepo(syntheticArUser),
                FakeBricksProfileRepo(syntheticArUser, careCountry = "AR"), repo,
            )
            testScheduler.runCurrent()
            vm.beginDispatchCheckout()
            assertThat(vm.uiState.value.activeBricksPayment).isNull()
            assertThat(repo.checkoutProCalls).isEqualTo(0)
            repo.paymentStatusResult = Result.success(
                DispatchCheckoutResult("not_started", walletAppliedCents = 2_000_001L, externalAmountCents = 1_799_999L),
            )
            vm.refreshActiveRequest()
            testScheduler.runCurrent()
            vm.beginDispatchCheckout()
            assertThat(vm.uiState.value.activeBricksPayment?.amountMinor).isEqualTo(1_799_999L)
            vm.fallbackToCheckoutProFromBricks()
            testScheduler.runCurrent()
            assertThat(repo.checkoutExpectedAmount).isEqualTo(1_799_999L)
            assertThat(vm.uiState.value.paymentCheckoutUrl).isNull()
            assertThat(vm.uiState.value.paymentError).isNotNull()
            vm.viewModelScope.cancel()
        }

    @Test
    fun `appointments AR mixed wallet mounts Bricks only for external difference and exposes breakdown`() =
        runTest(testDispatcher) {
            val arRepo = FakeBricksAppointmentRepo(careCountry = "AR")
            arRepo.paymentExecution = Result.success(
                AppointmentPaymentExecution(
                    status = "pending",
                    checkoutUrl = "https://www.mercadopago.com.ar/checkout/apt-mixed-18k",
                    amountCents = 1_800_000L,
                    totalAmountCents = 3_800_000L,
                    walletAppliedCents = 2_000_000L,
                    externalAmountCents = 1_800_000L,
                    currency = "ARS",
                    paymentSource = "mixed_wallet_mercadopago",
                ),
            )
            val store = PatientClinicStore(arRepo, FakeBricksTelemedicineRepo(), testDispatcher)
            val vm = AppointmentsViewModel(store, arRepo, FakeBricksAuthRepo(syntheticArUser))
            advanceUntilIdle()

            vm.toggleBookingSection()
            vm.selectDoctor(vm.uiState.value.availableDoctors.first())
            advanceUntilIdle()

            vm.confirmQuickBooking()
            testScheduler.runCurrent()

            val session = vm.uiState.value.activeBricksPayment
            assertThat(session).isNotNull()
            assertThat(session!!.context).isEqualTo(BricksPaymentContext.APPOINTMENT)
            assertThat(session.amountMinor).isEqualTo(1_800_000L)
            assertThat(session.totalAmountMinor).isEqualTo(3_800_000L)
            assertThat(session.walletAppliedMinor).isEqualTo(2_000_000L)
            assertThat(session.isMixedWalletPayment).isTrue()

            vm.viewModelScope.cancel()
        }

    // ── PLACE 2: TURNOS ANDROID (AppointmentsViewModel + ConsultationHubViewModel) ─

    @Test
    fun `appointments AR mounts Bricks, keeps Checkout Pro fallback, preserves credit auto-approval, and keeps Brazil untouched`() =
        runTest(testDispatcher) {
            val arRepo = FakeBricksAppointmentRepo(careCountry = "AR")
            arRepo.paymentExecution = Result.success(
                AppointmentPaymentExecution(
                    status = "pending",
                    checkoutUrl = "https://www.mercadopago.com.ar/checkout/apt-fallback",
                    amountCents = 1_500_000L,
                    currency = "ARS",
                ),
            )
            val store = PatientClinicStore(arRepo, FakeBricksTelemedicineRepo(), testDispatcher)
            val vm = AppointmentsViewModel(store, arRepo, FakeBricksAuthRepo(syntheticArUser))
            advanceUntilIdle()

            vm.toggleBookingSection()
            vm.selectDoctor(vm.uiState.value.availableDoctors.first())
            advanceUntilIdle()

            vm.confirmQuickBooking()
            testScheduler.runCurrent()

            val session = vm.uiState.value.activeBricksPayment
            assertThat(session).isNotNull()
            assertThat(session!!.context).isEqualTo(BricksPaymentContext.APPOINTMENT)
            assertThat(session.amountMinor).isEqualTo(1_500_000L)
            assertThat(vm.uiState.value.checkoutUrlToLaunch).isNull()

            // Fallback opens cached Checkout Pro URL
            vm.fallbackToCheckoutProFromBricks()
            assertThat(vm.uiState.value.activeBricksPayment).isNull()
            assertThat(vm.uiState.value.checkoutUrlToLaunch)
                .isEqualTo("https://www.mercadopago.com.ar/checkout/apt-fallback")

            // Wallet credit covered -> approved immediately without Bricks
            arRepo.paymentExecution = Result.success(
                AppointmentPaymentExecution(status = "approved", paymentSource = "patient_wallet"),
            )
            val creditVm = AppointmentsViewModel(store, arRepo, FakeBricksAuthRepo(syntheticArUser))
            advanceUntilIdle()
            creditVm.toggleBookingSection()
            creditVm.selectDoctor(creditVm.uiState.value.availableDoctors.first())
            advanceUntilIdle()
            creditVm.confirmQuickBooking()
            advanceUntilIdle()
            assertThat(creditVm.uiState.value.activeBricksPayment).isNull()
            assertThat(creditVm.uiState.value.bookingSuccessMessage).isNotNull()

            // Brazil BR -> Checkout Pro direct, never Bricks
            val brRepo = FakeBricksAppointmentRepo(careCountry = "BR")
            brRepo.paymentExecution = Result.success(
                AppointmentPaymentExecution(
                    status = "pending",
                    checkoutUrl = "https://www.mercadopago.com.br/checkout/br-apt",
                    amountCents = 7900L,
                    currency = "BRL",
                ),
            )
            val brStore = PatientClinicStore(brRepo, FakeBricksTelemedicineRepo(), testDispatcher)
            val brVm = AppointmentsViewModel(brStore, brRepo, FakeBricksAuthRepo(syntheticArUser))
            advanceUntilIdle()
            brVm.toggleBookingSection()
            brVm.selectDoctor(brVm.uiState.value.availableDoctors.first())
            advanceUntilIdle()
            brVm.confirmQuickBooking()
            testScheduler.runCurrent()
            assertThat(brVm.uiState.value.activeBricksPayment).isNull()
            assertThat(brVm.uiState.value.checkoutUrlToLaunch)
                .isEqualTo("https://www.mercadopago.com.br/checkout/br-apt")

            vm.viewModelScope.cancel()
            creditVm.viewModelScope.cancel()
            brVm.viewModelScope.cancel()
        }

    @Test
    fun `consultation hub AR mounts Bricks, verifies server approval, and supports Checkout Pro fallback`() =
        runTest(testDispatcher) {
            val pendingApt = Appointment(
                id = "apt-pending-ar",
                patientId = "patient-ar-synthetic",
                doctorId = "doc-ar-1",
                startTime = java.time.OffsetDateTime.now().plusHours(2).toString(),
                endTime = java.time.OffsetDateTime.now().plusHours(2).plusMinutes(30).toString(),
                durationMinutes = 30,
                type = AppointmentType.TELEMEDICINE,
                status = AppointmentStatus.PAYMENT_PENDING,
                notes = "Control",
                meetingUrl = null,
                doctorName = "Dra. Sofia Martinez",
                doctorSpecialty = "Medicina General",
                doctorFee = 15000.0,
            )
            val repo = FakeBricksAppointmentRepo(
                careCountry = "AR",
                appointments = listOf(pendingApt),
            )
            repo.paymentExecution = Result.success(
                AppointmentPaymentExecution(
                    status = "pending",
                    checkoutUrl = "https://www.mercadopago.com.ar/checkout/hub-fallback",
                    amountCents = 1_500_000L,
                    currency = "ARS",
                ),
            )
            val store = PatientClinicStore(repo, FakeBricksTelemedicineRepo(), testDispatcher)
            val vm = ConsultationHubViewModel(store, repo)
            advanceUntilIdle()

            vm.payAppointment(pendingApt)
            testScheduler.runCurrent()

            val session = vm.uiState.value.activeBricksPayment
            assertThat(session).isNotNull()
            assertThat(session!!.context).isEqualTo(BricksPaymentContext.APPOINTMENT)
            assertThat(vm.uiState.value.checkoutUrlToLaunch).isNull()

            // Double tap ignored while Bricks is open
            val callsBefore = repo.createPaymentCalls
            vm.payAppointment(pendingApt)
            testScheduler.runCurrent()
            assertThat(repo.createPaymentCalls).isEqualTo(callsBefore)

            // Server verifies approved -> confirms appointment
            repo.bricksResult = Result.success(
                BricksSubmissionResult(status = "approved", paymentId = "mp-apt-1", reconciled = true),
            )
            repo.paymentStatusResult = Result.success("approved")
            val submitted = vm.submitBricksPayment(session.idempotencyKey, syntheticFormData)
            testScheduler.runCurrent()
            assertThat(submitted.getOrNull()?.status).isEqualTo("approved")
            assertThat(vm.uiState.value.paymentMessage).contains("Pago confirmado")

            vm.viewModelScope.cancel()
        }

    // ── PLACE 3: BILLETERA ANDROID (DashboardViewModel + ProfileViewModel) ──

    @Test
    fun `wallet topup on Dashboard and Profile mounts Bricks for ARS, keeps BRL on Checkout Pro, and preserves amount across retry and fallback`() =
        runTest(testDispatcher) {
            val arWalletRepo = FakeBricksWalletRepo(currency = "ARS", balanceCents = 100_000L)
            val dashVm = DashboardViewModel(
                appointmentRepository = FakeBricksAppointmentRepo(careCountry = "AR"),
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                healthRepository = FakeBricksHealthRepo(),
                telemedicineRepository = FakeBricksTelemedicineRepo(),
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "AR"),
                notificationRepository = FakeBricksNotificationRepo(),
                walletRepository = arWalletRepo,
            )
            advanceUntilIdle()

            dashVm.topupWallet(5000.0)
            val session = dashVm.uiState.value.activeBricksPayment
            assertThat(session).isNotNull()
            assertThat(session!!.context).isEqualTo(BricksPaymentContext.WALLET_TOPUP)
            assertThat(session.amountMinor).isEqualTo(500_000L)
            assertThat(dashVm.uiState.value.pendingTopupAmount).isEqualTo(5000.0)
            assertThat(dashVm.uiState.value.checkoutUrlToLaunch).isNull()

            // Double tap ignored while sheet is open
            dashVm.topupWallet(10000.0)
            assertThat(dashVm.uiState.value.activeBricksPayment).isEqualTo(session)
            assertThat(dashVm.uiState.value.pendingTopupAmount).isEqualTo(5000.0)

            // Bricks error preserves pendingTopupAmount; fallback uses exact same amount
            arWalletRepo.bricksResult = Result.failure(IllegalStateException("card_rejected"))
            val failed = dashVm.submitTopupBricksPayment(session.idempotencyKey, syntheticFormData)
            assertThat(failed.isFailure).isTrue()
            assertThat(dashVm.uiState.value.pendingTopupAmount).isEqualTo(5000.0)

            dashVm.fallbackToCheckoutProTopup()
            advanceUntilIdle()
            assertThat(dashVm.uiState.value.activeBricksPayment).isNull()
            assertThat(arWalletRepo.lastCheckoutProAmount).isEqualTo(5000.0)
            assertThat(dashVm.uiState.value.checkoutUrlToLaunch)
                .isEqualTo("https://www.mercadopago.com.ar/checkout/wallet-fallback")

            // ProfileViewModel ARS Bricks success refreshes authoritative server balance
            val profileWalletRepo = FakeBricksWalletRepo(currency = "ARS", balanceCents = 200_000L)
            val profileVm = ProfileViewModel(
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "AR"),
                walletRepository = profileWalletRepo,
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                renaperIdentityClient = FakeBricksRenaperClient(),
                notificationRepository = FakeBricksNotificationRepo(),
            )
            advanceUntilIdle()
            profileVm.topupWallet(5000.0)
            val profileSession = profileVm.uiState.value.activeBricksPayment
            assertThat(profileSession).isNotNull()

            profileWalletRepo.balanceCents = 700_000L
            profileWalletRepo.bricksResult = Result.success(
                BricksSubmissionResult(status = "approved", paymentId = "mp-wallet-1", amountCents = 500_000L, reconciled = true),
            )
            val topupOk = profileVm.submitTopupBricksPayment(profileSession!!.idempotencyKey, syntheticFormData)
            advanceUntilIdle()
            assertThat(topupOk.getOrNull()?.status).isEqualTo("approved")
            assertThat(profileVm.uiState.value.walletBalanceCents).isEqualTo(700_000L)

            // Brazil BRL wallet topup stays on Checkout Pro (never Bricks)
            val brWalletRepo = FakeBricksWalletRepo(currency = "BRL", balanceCents = 5000L)
            val brProfileVm = ProfileViewModel(
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "BR"),
                walletRepository = brWalletRepo,
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                renaperIdentityClient = FakeBricksRenaperClient(),
                notificationRepository = FakeBricksNotificationRepo(),
            )
            advanceUntilIdle()
            brProfileVm.topupWallet(50.0)
            advanceUntilIdle()
            assertThat(brProfileVm.uiState.value.activeBricksPayment).isNull()
            assertThat(brProfileVm.uiState.value.checkoutUrlToLaunch).startsWith("https://")
            assertThat(brWalletRepo.lastCheckoutProAmount).isEqualTo(50.0)

            dashVm.viewModelScope.cancel()
            profileVm.viewModelScope.cancel()
            brProfileVm.viewModelScope.cancel()
        }

    @Test
    fun `wallet movements and locked credit load in Dashboard and Profile and topup never promises accreditation before webhook`() =
        runTest(testDispatcher) {
            val creditMovement = WalletMovement(
                id = "mov-credit-1",
                kind = "credit_grant",
                amountCents = 2_000_000L,
                balanceAfterCents = 2_500_000L,
                currency = "ARS",
                reason = "Crédito por consulta sin atención",
                createdAt = "2026-12-29T18:30:00Z",
            )
            val walletRepo = FakeBricksWalletRepo(
                currency = "ARS",
                balanceCents = 2_500_000L,
                lockedCreditCents = 500_000L,
                movements = listOf(creditMovement),
            )
            val dashVm = DashboardViewModel(
                appointmentRepository = FakeBricksAppointmentRepo(careCountry = "AR"),
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                healthRepository = FakeBricksHealthRepo(),
                telemedicineRepository = FakeBricksTelemedicineRepo(),
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "AR"),
                notificationRepository = FakeBricksNotificationRepo(),
                walletRepository = walletRepo,
            )
            advanceUntilIdle()

            assertThat(dashVm.uiState.value.walletBalanceCents).isEqualTo(2_500_000L)
            assertThat(dashVm.uiState.value.walletLockedCreditCents).isEqualTo(500_000L)
            assertThat(dashVm.uiState.value.walletMovements).containsExactly(creditMovement)

            // Bricks topup returning approved WITHOUT webhook reconciliation must stay PENDING_WEBHOOK
            dashVm.topupWallet(5000.0)
            val session = dashVm.uiState.value.activeBricksPayment!!
            walletRepo.bricksResult = Result.success(
                BricksSubmissionResult(
                    status = "approved",
                    paymentId = "mp-unreconciled",
                    amountCents = 500_000L,
                    reconciled = false,
                    credited = false,
                ),
            )
            dashVm.submitTopupBricksPayment(session.idempotencyKey, syntheticFormData)
            advanceUntilIdle()
            assertThat(dashVm.uiState.value.walletTopupStatus).isEqualTo(WalletTopupStatus.PENDING_WEBHOOK)

            // Bricks topup returning approved WITH webhook reconciliation & credited=true -> CONFIRMED_CREDITED
            walletRepo.bricksResult = Result.success(
                BricksSubmissionResult(
                    status = "approved",
                    paymentId = "mp-reconciled",
                    amountCents = 500_000L,
                    reconciled = true,
                    credited = true,
                ),
            )
            dashVm.submitTopupBricksPayment(session.idempotencyKey, syntheticFormData)
            advanceUntilIdle()
            assertThat(dashVm.uiState.value.walletTopupStatus).isEqualTo(WalletTopupStatus.CONFIRMED_CREDITED)

            // Profile Checkout Pro topup (BRL) sets PENDING_WEBHOOK, never CONFIRMED_CREDITED
            val brWalletRepo = FakeBricksWalletRepo(
                currency = "BRL",
                balanceCents = 5000L,
                lockedCreditCents = 1000L,
                movements = listOf(
                    creditMovement.copy(id = "mov-br-1", currency = "BRL", amountCents = 5000L, balanceAfterCents = 5000L),
                ),
            )
            val profileVm = ProfileViewModel(
                profileRepository = FakeBricksProfileRepo(syntheticArUser, careCountry = "BR"),
                walletRepository = brWalletRepo,
                authRepository = FakeBricksAuthRepo(syntheticArUser),
                renaperIdentityClient = FakeBricksRenaperClient(),
                notificationRepository = FakeBricksNotificationRepo(),
            )
            advanceUntilIdle()
            assertThat(profileVm.uiState.value.walletLockedCreditCents).isEqualTo(1000L)
            assertThat(profileVm.uiState.value.walletMovements).hasSize(1)

            profileVm.topupWallet(50.0)
            advanceUntilIdle()
            assertThat(profileVm.uiState.value.walletTopupStatus).isEqualTo(WalletTopupStatus.PENDING_WEBHOOK)

            dashVm.viewModelScope.cancel()
            profileVm.viewModelScope.cancel()
        }

    // ── SYNTHETIC FAKES ─────────────────────────────────────────────────────

    private class FakeBricksAuthRepo(private val user: User) : AuthRepository {
        override fun observeSession(): Flow<User?> = flowOf(user)
        override suspend fun login(email: String, password: String, selectedRole: UserRole?) = Result.success(user)
        override suspend fun loginWithGoogle(idToken: String, selectedRole: UserRole?) = Result.success(user)
        override suspend fun register(email: String, password: String, selectedRole: UserRole) =
            Result.success(UserRegistrationResult(user, false))
        override suspend fun logout() {}
        override suspend fun getCurrentUser(): User? = user
    }

    private class FakeBricksProfileRepo(
        private val user: User,
        private val careCountry: String,
    ) : ProfileRepository {
        override suspend fun getProfile(): Result<User> = Result.success(user)
        override suspend fun getPatientProfileSnapshot(): Result<PatientProfileSnapshot?> =
            Result.success(PatientProfileSnapshot(dni = "28999888", careCountry = careCountry))
        override suspend fun getCareCountry(): Result<String?> = Result.success(careCountry)
        override suspend fun persistCareCountry(country: String): Result<String> = Result.success(country)
        override suspend fun updateProfile(firstName: String, lastName: String, phone: String?) = Result.success(user)
        override suspend fun persistLgpdConsent(userId: String, acceptedAt: String, version: String) = Result.success(Unit)
    }

    private class FakeBricksPharmacyRepo(
        private val activeRequest: PharmacyDispatchRequest,
    ) : PharmacyDispatchRepository {
        var checkoutProCalls = 0
        var checkoutExpectedAmount: Long? = null
        var bricksExpectedAmount: Long? = null
        var paymentStatusResult = Result.success(
            DispatchCheckoutResult("not_started", externalAmountCents = activeRequest.priceMinor?.toLong()),
        )
        var checkoutResult = DispatchCheckoutResult(
            status = "pending",
            checkoutUrl = "https://www.mercadopago.com.ar/checkout/pro-fallback",
            externalAmountCents = activeRequest.priceMinor?.toLong(),
        )
        var bricksResult: Result<BricksSubmissionResult> = Result.success(
            BricksSubmissionResult(status = "approved", paymentId = "mp-guardia-1", reconciled = true),
        )

        override suspend fun getDoctorDutyStatus(doctorId: String) = Result.success(DoctorDutyStatus(doctorId))
        override suspend fun setDoctorDutyStatus(doctorId: String, isOnDuty: Boolean, activeTiers: List<String>) = Result.success(Unit)
        override suspend fun sendDoctorHeartbeat(doctorId: String) = Result.success(Unit)
        override fun observeSearchingRequests(): StateFlow<List<PharmacyDispatchRequest>> = MutableStateFlow(emptyList())
        override suspend fun claimPharmacyRequest(requestId: String, doctorId: String) =
            Result.success(DispatchClaimResult(success = false, code = "unused"))
        override suspend fun updateDispatchRequestStatus(requestId: String, status: String) = Result.success(Unit)
        override suspend fun finishPharmacyRequest(doctorId: String, requestId: String) = Result.success(Unit)
        override suspend fun getActivePatientDispatchRequest() = Result.success<PharmacyDispatchRequest?>(activeRequest)
        override suspend fun createPatientDispatchRequest(
            patientDni: String,
            patientPhone: String,
            patientName: String?,
            tierRequested: String,
            symptomSummary: String?,
            patientCpf: String?,
            careCountry: String?,
            referralCode: String?,
            acceptedTeleconsultation: Boolean,
        ) = Result.success(activeRequest)
        override fun observePatientRequest(requestId: String): Flow<PharmacyDispatchRequest> = flowOf(activeRequest)
        override suspend fun startDispatchCheckout(
            requestId: String,
            expectedExternalAmountCents: Long?,
        ): Result<DispatchCheckoutResult> {
            checkoutProCalls += 1
            checkoutExpectedAmount = expectedExternalAmountCents
            return Result.success(checkoutResult)
        }
        override suspend fun submitDispatchBricksPayment(
            requestId: String,
            idempotencyKey: String,
            formData: BricksFormData,
            expectedExternalAmountCents: Long?,
        ): Result<BricksSubmissionResult> {
            bricksExpectedAmount = expectedExternalAmountCents
            return bricksResult
        }
        override suspend fun getDispatchPaymentStatus(requestId: String): Result<DispatchCheckoutResult> = paymentStatusResult
        override suspend fun getActiveOnDutyDoctors() = Result.success(emptyList<OnDutyDoctorInfo>())
        override fun observeActiveOnDutyDoctors(): Flow<List<OnDutyDoctorInfo>> = flowOf(emptyList())
    }

    private class FakeBricksAppointmentRepo(
        private val careCountry: String,
        private val appointments: List<Appointment> = emptyList(),
    ) : AppointmentRepository {
        var createPaymentCalls = 0
        var paymentExecution: Result<AppointmentPaymentExecution> =
            Result.success(AppointmentPaymentExecution(status = "approved"))
        var bricksResult: Result<BricksSubmissionResult> =
            Result.success(BricksSubmissionResult(status = "approved", reconciled = true))
        var paymentStatusResult: Result<String?> = Result.success("pending")

        override suspend fun getCareCountry(): Result<String?> = Result.success(careCountry)
        override suspend fun getUpcomingAppointments(): Result<List<Appointment>> = Result.success(appointments)
        override suspend fun getAppointmentById(id: String) = Result.failure<Appointment>(NotImplementedError())
        override suspend fun updateAppointmentNotes(id: String, notes: String) = Result.success(Unit)
        override suspend fun clearCachedAppointmentsForCurrentUser() = Result.success(Unit)
        override suspend fun getAvailableDoctors(specialty: String?) = Result.success(
            listOf(
                DoctorBookingInfo(
                    id = "doc-ar-1",
                    userId = "user-doc-ar-1",
                    name = "Dra. Sofia Martinez",
                    specialty = "Medicina General",
                    licenseNumber = "MN 12345",
                    consultationFee = 15000.0,
                ),
            ),
        )
        override suspend fun getAvailableSlots(doctorId: String, date: String) = Result.success(listOf("10:00", "11:00"))
        override suspend fun bookAppointment(
            doctorId: String,
            startTime: String,
            endTime: String,
            type: String,
            reason: String?,
            paymentRequired: Boolean,
        ) = Result.success(
            Appointment(
                id = "apt-ar-booked-1",
                patientId = "patient-ar-synthetic",
                doctorId = doctorId,
                startTime = startTime,
                endTime = endTime,
                durationMinutes = 30,
                type = AppointmentType.TELEMEDICINE,
                status = if (paymentRequired) AppointmentStatus.PAYMENT_PENDING else AppointmentStatus.SCHEDULED,
                notes = reason,
                meetingUrl = null,
            ),
        )
        override suspend fun createAppointmentPayment(appointmentId: String): Result<AppointmentPaymentExecution> {
            createPaymentCalls += 1
            return paymentExecution
        }
        override suspend fun submitAppointmentBricksPayment(
            appointmentId: String,
            idempotencyKey: String,
            formData: BricksFormData,
        ): Result<BricksSubmissionResult> = bricksResult
        override suspend fun getAppointmentPaymentStatus(appointmentId: String): Result<String?> = paymentStatusResult
    }

    private class FakeBricksWalletRepo(
        private val currency: String,
        var balanceCents: Long,
        var lockedCreditCents: Long = 0L,
        var movements: List<WalletMovement> = emptyList(),
    ) : WalletRepository {
        var lastCheckoutProAmount: Double? = null
        var bricksResult: Result<BricksSubmissionResult> = Result.success(
            BricksSubmissionResult(status = "approved", paymentId = "mp-w-1", reconciled = true, credited = true),
        )

        override suspend fun getWalletBalance(): Result<Long> = Result.success(balanceCents)
        override suspend fun getWalletBalanceDetails(): Result<WalletBalanceDetails> =
            Result.success(
                WalletBalanceDetails(
                    availableCreditCents = balanceCents,
                    currency = currency,
                    lockedCreditCents = lockedCreditCents,
                    movements = movements,
                ),
            )
        override suspend fun createTopupPreference(amount: Double): Result<String> {
            lastCheckoutProAmount = amount
            return Result.success("https://www.mercadopago.com.ar/checkout/wallet-fallback")
        }
        override suspend fun submitWalletTopupBricksPayment(
            amount: Double,
            idempotencyKey: String,
            formData: BricksFormData,
        ): Result<BricksSubmissionResult> = bricksResult
    }

    private class FakeBricksTelemedicineRepo : TelemedicineRepository {
        override suspend fun getSession(sessionId: String) = Result.failure<TelemedicineSessionInfo>(NotImplementedError())
        override suspend fun getJoinableAppointmentIds(appointments: List<Appointment>) = Result.success(emptySet<String>())
        override suspend fun updateCallStatus(callId: String, status: String) = Result.success(Unit)
    }

    private class FakeBricksHealthRepo : HealthRepository {
        override suspend fun getAnamnesisSummary() = Result.success<AnamnesisSummary?>(null)
        override suspend fun getPreventiveProfile() = Result.failure<PatientPreventiveProfile>(NotImplementedError())
        override suspend fun getOrCreateAnamnesis() = Result.failure<AnamnesisSummary>(NotImplementedError())
        override suspend fun getAnamnesisSections(anamnesisId: String) = Result.success(emptyList<AnamnesisSection>())
        override suspend fun saveSection(anamnesisId: String, section: String, data: Map<String, String>) = Result.success(Unit)
        override suspend fun completeSection(anamnesisId: String, section: String) = Result.success(Unit)
        override suspend fun submitAnamnesis(anamnesisId: String) = Result.success(Unit)
    }

    private class FakeBricksNotificationRepo : NotificationRepository {
        override suspend fun registerFcmToken(token: String) = Result.success(Unit)
        override suspend fun clearFcmToken() = Result.success(Unit)
        override fun getCachedToken(): String? = null
        override suspend fun getNotifications(limit: Int) = Result.success(emptyList<PortalNotification>())
        override fun observeNotifications(): StateFlow<List<PortalNotification>> = MutableStateFlow(emptyList())
        override fun observeUnreadCount(): StateFlow<Int> = MutableStateFlow(0)
        override suspend fun markAsRead(id: String) = Result.success(Unit)
        override suspend fun markAllAsRead() = Result.success(Unit)
        override suspend fun startRealtimeListener() {}
        override fun showLocalNotification(title: String, body: String, category: String, deepLink: String?) {}
    }

    private class FakeBricksRenaperClient : RenaperIdentityClient(
        supabaseClient = mockk<SupabaseClient>(relaxed = true),
        sharedHttp = OkHttpClient(),
        json = Json { ignoreUnknownKeys = true },
    ) {
        override suspend fun lookup(dni: String, sex: RenaperSexId): Result<RenaperIdentity> =
            Result.failure(IllegalStateException("unused"))
    }
}
