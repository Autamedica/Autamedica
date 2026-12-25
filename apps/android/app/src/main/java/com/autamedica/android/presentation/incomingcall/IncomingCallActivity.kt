package com.autamedica.android.presentation.incomingcall

import android.app.KeyguardManager
import com.autamedica.android.util.CareCountryLocale
import com.autamedica.android.data.local.SecurePreferences
import android.content.Intent
import android.graphics.Bitmap
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.MainActivity
import com.autamedica.android.R
import com.autamedica.android.domain.model.NotificationType
import com.autamedica.android.domain.repository.TelemedicineRepository
import com.autamedica.android.navigation.NotificationRouteResolver
import com.autamedica.android.presentation.theme.AutamedicaTheme
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.LocalReducedMotion
import com.autamedica.android.service.IncomingCallNotificationManager
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import timber.log.Timber
import javax.inject.Inject

private val CallSurface = AutamedicaTokens.Colors.Background
private val CallHighlight = AutamedicaTokens.Colors.RxVivid
private val CallAvatarFill = AutamedicaTokens.Colors.RxSurface
private val CallAvatarInitials = AutamedicaTokens.Colors.RxText
private val BrandTileSurface = AutamedicaTokens.Colors.Surface
private val BrandTileBorder = AutamedicaTokens.Colors.Border
private val CallInk = AutamedicaTokens.Colors.TextPrimary
private val PillText = AutamedicaTokens.Colors.TextSecondary
private val MutedText = AutamedicaTokens.Colors.TextMuted
private val SuccessDot = AutamedicaTokens.Colors.Success

@AndroidEntryPoint
class IncomingCallActivity : ComponentActivity() {

    @Inject
    lateinit var telemedicineRepository: TelemedicineRepository

    @Inject
    lateinit var preferences: SecurePreferences

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
            )
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val keyguardManager = getSystemService(KeyguardManager::class.java)
            keyguardManager?.requestDismissKeyguard(this, null)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD)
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
        val country = preferences.notificationCountry()
        setContent {
            CareCountryLocale.Provide(country) {
                AutamedicaTheme {
                    val fallback = androidx.compose.ui.res.stringResource(R.string.notification_incoming_call_title)
                    IncomingCallContent(
                        callerName = intent.getStringExtra(IncomingCallNotificationManager.EXTRA_CALLER_NAME)
                            .orEmpty().ifBlank { fallback },
                        avatarUrl = intent.getStringExtra(IncomingCallNotificationManager.EXTRA_CALLER_AVATAR_URL).orEmpty(),
                        onAnswer = { answer() },
                        onDecline = { decline() },
                    )
                }
            }
        }
    }

    private fun answer() {
        val rawNotificationType = intent.getStringExtra(NotificationRouteResolver.EXTRA_NOTIFICATION_TYPE).orEmpty()
        val appointmentId = intent.getStringExtra(IncomingCallNotificationManager.EXTRA_APPOINTMENT_ID).orEmpty()
        val callId = intent.getStringExtra(IncomingCallNotificationManager.EXTRA_CALL_ID).orEmpty()
        val roomId = intent.getStringExtra(IncomingCallNotificationManager.EXTRA_ROOM_ID).orEmpty()
        val notificationId = intent.getIntExtra(IncomingCallNotificationManager.EXTRA_NOTIFICATION_ID, -1)

        IncomingCallNotificationManager.stopRingtone()
        IncomingCallNotificationManager.dismissCall(this, notificationId)

        val isDispatchCall = rawNotificationType == NotificationType.PHARMACY_DISPATCH_INCOMING.name ||
            rawNotificationType.equals("pharmacy_dispatch_incoming", ignoreCase = true)

        val resolvedId = callId.ifBlank { appointmentId }
        if (resolvedId.isNotBlank() && !isDispatchCall) {
            CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
                try {
                    telemedicineRepository.updateCallStatus(resolvedId, "accepted")
                } catch (e: Exception) {
                    Timber.e(e, "[IncomingCall] Failed updating call status to accepted for $resolvedId")
                }
            }
        }

        // Navigate to the VideoCall screen via MainActivity
        // For on-demand pharmacy dispatch or direct room calls: appointmentId = '', roomId = roomId, isIncomingCall = true
        val resolvedAppointmentId = if (isDispatchCall) "" else appointmentId
        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            action = IncomingCallNotificationManager.ACTION_ANSWER_CALL
            putExtra(NotificationRouteResolver.EXTRA_APPOINTMENT_ID, resolvedAppointmentId)
            putExtra(NotificationRouteResolver.EXTRA_ROOM_ID, roomId)
            putExtra(
                NotificationRouteResolver.EXTRA_NOTIFICATION_TYPE,
                if (isDispatchCall) NotificationType.PHARMACY_DISPATCH_INCOMING.name else "CALL_STARTED"
            )
            putExtra(IncomingCallNotificationManager.EXTRA_CALL_ID, callId)
            putExtra(IncomingCallNotificationManager.EXTRA_IS_INCOMING_CALL, true)
        }
        startActivity(launchIntent)
        finish()
    }

    private fun decline() {
        val appointmentId = intent.getStringExtra(IncomingCallNotificationManager.EXTRA_APPOINTMENT_ID).orEmpty()
        val callId = intent.getStringExtra(IncomingCallNotificationManager.EXTRA_CALL_ID).orEmpty()
        val notificationId = intent.getIntExtra(IncomingCallNotificationManager.EXTRA_NOTIFICATION_ID, -1)
        val resolvedId = callId.ifBlank { appointmentId }

        IncomingCallNotificationManager.stopRingtone()
        IncomingCallNotificationManager.dismissCall(this, notificationId)

        if (resolvedId.isNotBlank()) {
            CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
                try {
                    telemedicineRepository.updateCallStatus(resolvedId, "declined")
                } catch (e: Exception) {
                    Timber.e(e, "[IncomingCall] Failed updating call status to declined for $resolvedId")
                }
            }
        }
        finish()
    }
}

@Composable
private fun IncomingCallContent(
    callerName: String,
    avatarUrl: String,
    onAnswer: () -> Unit,
    onDecline: () -> Unit,
) {
    var avatarBitmap by remember { mutableStateOf<Bitmap?>(null) }

    LaunchedEffect(avatarUrl) {
        if (avatarUrl.isNotBlank()) {
            avatarBitmap = IncomingCallNotificationManager.loadCircularAvatarCompat(avatarUrl)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(CallSurface),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Xxl),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            AutamedicaBrandLockup()

            Spacer(Modifier.height(AutamedicaTokens.Spacing.Xxl))

            CallerAvatar(
                avatarBitmap = avatarBitmap,
                callerName = callerName,
            )

            Spacer(Modifier.height(AutamedicaTokens.Spacing.Xl))

            Text(
                text = callerName,
                color = CallInk,
                fontSize = 28.sp, // Excepción #1255: glifo de display (avatar/emoji/contador), fuera de la escala de texto Figma
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
            )

            Spacer(Modifier.height(AutamedicaTokens.Spacing.Xs))

            Text(
                text = androidx.compose.ui.res.stringResource(R.string.incoming_call_subtitle_consultation),
                color = MutedText,
                fontSize = AutamedicaTokens.Typography.Section.fontSize,
            )

            Spacer(Modifier.height(AutamedicaTokens.Spacing.Lg))

            SecureCallPill()

            Spacer(Modifier.weight(1f))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                Button(
                    onClick = onDecline,
                    modifier = Modifier
                        .weight(1f)
                        .height(64.dp),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                    colors = ButtonDefaults.buttonColors(containerColor = AutamedicaTokens.Colors.Danger),
                ) {
                    Text(
                        text = androidx.compose.ui.res.stringResource(com.autamedica.android.R.string.ui_incoming_call_decline),
                        color = AutamedicaTokens.Colors.OnSuccess,
                        fontSize = AutamedicaTokens.Typography.Section.fontSize,
                        fontWeight = FontWeight.Bold,
                    )
                }

                Button(
                    onClick = onAnswer,
                    modifier = Modifier
                        .weight(1f)
                        .height(64.dp),
                    shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                    colors = ButtonDefaults.buttonColors(containerColor = AutamedicaTokens.Colors.Success),
                ) {
                    Text(
                        text = androidx.compose.ui.res.stringResource(com.autamedica.android.R.string.ui_incoming_call_answer),
                        color = AutamedicaTokens.Colors.OnSuccess,
                        fontSize = AutamedicaTokens.Typography.Section.fontSize,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun AutamedicaBrandLockup() {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Surface(
            modifier = Modifier.size(64.dp),
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
            color = BrandTileSurface,
            border = BorderStroke(1.dp, BrandTileBorder),
            shadowElevation = 12.dp,
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier.fillMaxSize(),
            ) {
                Image(
                    painter = painterResource(id = R.drawable.logo_autamedica),
                    contentDescription = "AutaMedica",
                    modifier = Modifier
                        .size(52.dp)
                        .clip(RoundedCornerShape(AutamedicaTokens.Radius.Md)),
                    contentScale = ContentScale.Fit,
                )
            }
        }

        Spacer(Modifier.height(AutamedicaTokens.Spacing.Sm))

        Text(
            text = "AutaMedica",
            color = CallInk,
            fontSize = AutamedicaTokens.Typography.Title.fontSize,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.3.sp,
        )

        Spacer(Modifier.height(AutamedicaTokens.Spacing.Xxs))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(SuccessDot),
            )
            Text(
                text = androidx.compose.ui.res.stringResource(R.string.incoming_call_badge_incoming),
                color = PillText,
                fontSize = AutamedicaTokens.Typography.Body.fontSize,
                fontWeight = FontWeight.Medium,
            )
        }
    }
}

@Composable
private fun CallerAvatar(
    avatarBitmap: Bitmap?,
    callerName: String,
) {
    val reducedMotion = LocalReducedMotion.current
    val pulseAlpha = if (reducedMotion) {
        0.25f
    } else {
        val transition = rememberInfiniteTransition(label = "caller_pulse")
        val animated by transition.animateFloat(
            initialValue = 0.35f,
            targetValue = 0f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1600),
                repeatMode = RepeatMode.Restart,
            ),
            label = "caller_pulse_alpha",
        )
        animated
    }

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier.size(124.dp),
    ) {
        Box(
            modifier = Modifier
                .size(116.dp)
                .border(2.dp, CallHighlight.copy(alpha = pulseAlpha * 0.8f), CircleShape),
        )

        Box(
            modifier = Modifier
                .size(96.dp)
                .clip(CircleShape)
                .background(CallAvatarFill)
                .border(2.dp, CallHighlight.copy(alpha = 0.9f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            val bitmap = avatarBitmap
            if (bitmap != null) {
                Image(
                    bitmap = bitmap.asImageBitmap(),
                    contentDescription = callerName,
                    modifier = Modifier
                        .fillMaxSize()
                        .clip(CircleShape),
                    contentScale = ContentScale.Crop,
                )
            } else {
                val initials = callerName
                    .replace("Dr.", "", ignoreCase = true)
                    .replace("Dra.", "", ignoreCase = true)
                    .trim()
                    .split("\\s+".toRegex())
                    .filter { it.isNotBlank() }
                    .take(2)
                    .map { it.first().uppercaseChar() }
                    .joinToString("")
                    .ifBlank { "DR" }

                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(CallAvatarFill),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = initials,
                        color = CallAvatarInitials,
                        style = AutamedicaTokens.Typography.Title,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun SecureCallPill() {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        modifier = Modifier
            .clip(RoundedCornerShape(AutamedicaTokens.Radius.Pill))
            .background(AutamedicaTokens.Colors.SurfaceSubtle)
            .border(1.dp, AutamedicaTokens.Colors.Border, RoundedCornerShape(AutamedicaTokens.Radius.Pill))
            .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Xs),
    ) {
        Icon(
            imageVector = Icons.Rounded.Lock,
            contentDescription = null,
            modifier = Modifier.size(14.dp),
            tint = CallHighlight,
        )
        Text(
            text = androidx.compose.ui.res.stringResource(R.string.incoming_call_secure_encrypted),
            color = MutedText,
            fontSize = AutamedicaTokens.Typography.Caption.fontSize,
            fontWeight = FontWeight.Medium,
        )
    }
}