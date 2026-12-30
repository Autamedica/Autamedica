package com.autamedica.android

import android.app.PictureInPictureParams
import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Rational
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import kotlinx.coroutines.CancellationException
import com.autamedica.android.data.repository.IssuancePasskey
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.LaunchedEffect
import androidx.activity.viewModels
import androidx.compose.runtime.key
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.presentation.main.PatientMarketViewModel
import com.autamedica.android.presentation.main.PatientSession
import com.autamedica.android.presentation.common.PatientMarketContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import androidx.navigation.compose.rememberNavController
import com.autamedica.android.data.attribution.PartnerAttributionTracker
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.NotificationRepository
import com.autamedica.android.domain.repository.PharmacyDispatchRepository
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.domain.model.VideoCallStateHolder
import com.autamedica.android.navigation.AppNavHost
import com.autamedica.android.navigation.NotificationRouteResolver
import com.autamedica.android.navigation.Route
import com.autamedica.android.presentation.theme.AutamedicaTheme
import com.autamedica.android.util.CareCountryLocale
import com.autamedica.android.logging.SecureLog
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    private companion object {
        const val DOCTOR_PRESENCE_INTERVAL_MS = 30_000L
    }


    @Inject
    lateinit var issuancePasskey: IssuancePasskey

    @Inject
    lateinit var videoCallStateHolder: VideoCallStateHolder

    @Inject
    lateinit var authRepository: AuthRepository

    @Inject
    lateinit var partnerAttributionTracker: PartnerAttributionTracker

    @Inject
    lateinit var pharmacyDispatchRepository: PharmacyDispatchRepository

    @Inject
    lateinit var notificationRepository: NotificationRepository

    var isInPipMode by mutableStateOf(false)
        private set
    private var incomingIntent by mutableStateOf<Intent?>(null)
    private var pendingPostLoginRoute by mutableStateOf<Route?>(null)

    private val marketSession by viewModels<PatientMarketViewModel>()

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
        handleIncomingCallIntent(intent)
        partnerAttributionTracker.captureInstallReferrer()
        lifecycleScope.launch {
            authRepository.observeSession().collect { user ->
                if (user != null) partnerAttributionTracker.submitPending()
            }
        }
        // Online presence is an app-foreground signal, not a pharmacy duty signal.
        // The server derives doctor identity from auth.uid() and expires this row after 90s.
        // Also refresh the FCM token on foreground for every authenticated user so rotated
        // or server-cleared tokens recover automatically.
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                authRepository.observeSession().collectLatest { user ->
                    if (user != null) {
                        launch {
                            notificationRepository.refreshFcmToken(force = false)
                        }
                    }
                    if (user?.role != UserRole.DOCTOR) return@collectLatest
                    while (currentCoroutineContext().isActive) {
                        pharmacyDispatchRepository.sendDoctorPresenceHeartbeat()
                            .onFailure { error ->
                                SecureLog.warn("[DoctorPresence] Foreground heartbeat failed: ${error.message}")
                            }
                        delay(DOCTOR_PRESENCE_INTERVAL_MS)
                    }
                }
            }
        }
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(
                android.graphics.Color.TRANSPARENT,
                android.graphics.Color.TRANSPARENT,
            ),
            navigationBarStyle = SystemBarStyle.light(
                android.graphics.Color.TRANSPARENT,
                android.graphics.Color.TRANSPARENT,
            ),
        )
        incomingIntent = intent
        setContent {
            val session by marketSession.state.collectAsStateWithLifecycle()
            val activeIntent = incomingIntent

            LaunchedEffect(activeIntent) {
                if (activeIntent != null) {
                    val route = NotificationRouteResolver.resolve(activeIntent)
                    if (route != null) {
                        pendingPostLoginRoute = route
                    }
                    incomingIntent = null
                }
            }

            AutamedicaTheme {
                when (val current = session) {
                    PatientSession.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                    PatientSession.LookupFailed -> androidx.compose.foundation.layout.Box(
                        Modifier.fillMaxSize(), contentAlignment = Alignment.Center,
                    ) {
                        androidx.compose.material3.Button(onClick = marketSession::reload) {
                            androidx.compose.material3.Text(androidx.compose.ui.res.stringResource(R.string.common_retry_connection))
                        }
                    }
                    is PatientSession.Ready -> key(current.patient, current.market, current.route, current.revision) {
                        CareCountryLocale.Provide(current.market?.name) {
                            val navController = rememberNavController()
                            PatientMarketContent(
                                session = current,
                                select = { country ->
                                    if (current.market != null && current.market.name != country &&
                                        navController.currentBackStackEntry != null
                                    ) {
                                        navController.popBackStack(navController.graph.id, inclusive = true)
                                    }
                                    marketSession.select(country)
                                },
                                dismissError = marketSession::dismissError,
                                cancelPendingDispatchAndRetry = marketSession::cancelPendingDispatchAndRetry,
                                dismissSwitchNotice = marketSession::dismissSwitchNotice,
                            ) {
                                AppNavHost(
                                    startDestination = current.route,
                                    postLoginRoute = pendingPostLoginRoute,
                                    onPostLoginRouteConsumed = { pendingPostLoginRoute = null },
                                    isInPipMode = isInPipMode,
                                    navController = navController,
                                    onSessionChanged = marketSession::reload,
                                )
                            }
                        }
                    }
                }
                val pending by issuancePasskey.prompt.collectAsStateWithLifecycle()
                pending?.let { prompt ->
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Surface(color = Color.White, contentColor = Color(0xFF0EA5E9)) {
                            Text(stringResource(R.string.issuer_passkey_confirm), Modifier.padding(20.dp))
                        }
                    }
                    LaunchedEffect(prompt) {
                        var assertion: String? = null
                        try {
                            val request = GetCredentialRequest.Builder()
                                .addCredentialOption(GetPublicKeyCredentialOption(prompt.options))
                                .build()
                            val result = CredentialManager.create(this@MainActivity)
                                .getCredential(context = this@MainActivity, request = request)
                            val key = result.credential as? PublicKeyCredential
                            assertion = key?.authenticationResponseJson
                        } catch (e: CancellationException) {
                            throw e
                        } catch (_: Exception) {
                            // The repository reports a localized failure without provider details.
                            assertion = null
                        } finally {
                            prompt.response.complete(assertion)
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingCallIntent(intent)
        incomingIntent = intent
    }

    private fun handleIncomingCallIntent(intent: Intent?) {
        if (intent == null) return
        val isDispatchOffer = intent.getBooleanExtra(
            com.autamedica.android.service.IncomingCallNotificationManager.EXTRA_IS_DISPATCH_OFFER,
            false,
        )
        if (isDispatchOffer) {
            val isClinicianInteraction = intent.getBooleanExtra(
                com.autamedica.android.service.IncomingCallNotificationManager.EXTRA_DISPATCH_USER_ACTION,
                false,
            )
            if (isClinicianInteraction) {
                com.autamedica.android.service.IncomingCallNotificationManager.dismissDispatchAlert(this)
            }
            // A full-screen intent can be launched by Android without a tap.
            // Keep ringing on automatic presentation; stop only on an explicit action.
            return
        }

        val isCall = intent.getBooleanExtra(com.autamedica.android.service.IncomingCallNotificationManager.EXTRA_IS_INCOMING_CALL, false) ||
            intent.action == com.autamedica.android.service.IncomingCallNotificationManager.ACTION_ANSWER_CALL
        if (isCall) {
            val notifId = intent.getIntExtra(com.autamedica.android.service.IncomingCallNotificationManager.EXTRA_NOTIFICATION_ID, -1)
            com.autamedica.android.service.IncomingCallNotificationManager.dismissCall(this, notifId)
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (videoCallStateHolder.isInVideoCall.value) {
            enterPipMode()
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: Configuration,
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        isInPipMode = isInPictureInPictureMode
    }

    private fun enterPipMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(9, 16))
                .build()
            enterPictureInPictureMode(params)
        }
    }
}
