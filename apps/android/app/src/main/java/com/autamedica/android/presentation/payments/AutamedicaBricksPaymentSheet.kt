package com.autamedica.android.presentation.payments

import android.annotation.SuppressLint
import android.graphics.Color as AndroidColor
import android.net.http.SslError
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.MedicalServices
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.autamedica.android.BuildConfig
import com.autamedica.android.R
import com.autamedica.android.domain.model.BricksFormData
import com.autamedica.android.domain.model.BricksSubmissionResult
import com.autamedica.android.presentation.common.AuSpinner
import com.autamedica.android.presentation.theme.AuExpandableContent
import com.autamedica.android.presentation.theme.AuStateTransition
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Immutable
internal data class BricksContextVisualTokens(
    val icon: ImageVector,
    val badgeSurface: Color,
    val badgeBorder: Color,
    val badgeIconTint: Color,
    val accentText: Color,
    val amountSurface: Color,
    val amountBorder: Color,
)

/**
 * Distinct Figma semantic colors per payment surface (file 6DprZ1ick6ODeG9iwEVFxp):
 * - Guardia -> Sky Celeste ([AutamedicaTokens.Colors.RxVivid] / [AutamedicaTokens.Colors.RxSurface])
 * - Turno -> Vivid Violet ([AutamedicaTokens.Colors.OrdersVivid] / [AutamedicaTokens.Colors.OrdersSurface])
 * - Billetera -> Vivid Green ([AutamedicaTokens.Colors.CertificateVivid] / [AutamedicaTokens.Colors.CertificateTint])
 *
 * Strictly zero cyan, zero navy, zero amber.
 */
internal fun resolveBricksContextVisuals(context: BricksPaymentContext): BricksContextVisualTokens =
    when (context) {
        BricksPaymentContext.GUARDIA -> BricksContextVisualTokens(
            icon = Icons.Rounded.MedicalServices,
            badgeSurface = AutamedicaTokens.Colors.RxSurface,
            badgeBorder = AutamedicaTokens.Colors.RxBorder,
            badgeIconTint = AutamedicaTokens.Colors.SkyAction,
            accentText = AutamedicaTokens.Colors.RxText,
            amountSurface = AutamedicaTokens.Colors.RxSurface,
            amountBorder = AutamedicaTokens.Colors.RxBorder,
        )
        BricksPaymentContext.APPOINTMENT -> BricksContextVisualTokens(
            icon = Icons.Rounded.CalendarMonth,
            badgeSurface = AutamedicaTokens.Colors.OrdersSurface,
            badgeBorder = AutamedicaTokens.Colors.OrdersBorder,
            badgeIconTint = AutamedicaTokens.Colors.OrdersVivid,
            accentText = AutamedicaTokens.Colors.OrdersText,
            amountSurface = AutamedicaTokens.Colors.OrdersSurface,
            amountBorder = AutamedicaTokens.Colors.OrdersBorder,
        )
        BricksPaymentContext.WALLET_TOPUP -> BricksContextVisualTokens(
            icon = Icons.Outlined.AccountBalanceWallet,
            badgeSurface = AutamedicaTokens.Colors.CertificateTint,
            badgeBorder = AutamedicaTokens.Colors.SuccessBorder,
            badgeIconTint = AutamedicaTokens.Colors.CertificateVivid,
            accentText = AutamedicaTokens.Colors.CertificateText,
            amountSurface = AutamedicaTokens.Colors.CertificateTint,
            amountBorder = AutamedicaTokens.Colors.SuccessBorder,
        )
    }

private fun configureBricksCookieManager(webView: WebView) {
    val cookieManager = CookieManager.getInstance()
    cookieManager.setAcceptCookie(true)
    cookieManager.setAcceptThirdPartyCookies(webView, true)
    cookieManager.flush()
}

private fun detachBricksBridgeListener(webView: WebView) {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
        runCatching {
            WebViewCompat.removeWebMessageListener(webView, BricksPaymentPolicy.BRIDGE_NAME)
        }
    }
}

private fun resolveBrickSubmitInPage(
    webView: WebView?,
    submitId: Int,
    succeeded: Boolean,
    errorCode: String? = null,
) {
    val target = webView ?: return
    val escapedCode = (errorCode ?: "")
        .replace("\\", "")
        .replace("'", "")
        .take(80)
    val script = "window.__autamedicaBricksResolve && window.__autamedicaBricksResolve($submitId, $succeeded, '$escapedCode');"
    target.post {
        runCatching { target.evaluateJavascript(script, null) }
    }
}

/**
 * Reusable embedded Mercado Pago Checkout Bricks container for Android across
 * Guardia, Turnos, and Billetera (Argentina / ARS).
 *
 * Design & security contracts:
 * - Pure white AutaMedica Figma surface with distinct semantic colors per surface & state.
 * - Motion via [AuStateTransition] and [AuExpandableContent] honoring `LocalReducedMotion`.
 * - Mercado Pago Payment Brick form itself is never redesigned inside.
 * - Zero auth tokens or PHI enter the WebView URL; tokenized `formData` returns via
 *   trusted-origin `WebMessageListener` and is submitted natively with an idempotency key.
 * - Always offers a 1-tap Checkout Pro fallback + retry without losing caller state.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun AutamedicaBricksPaymentSheet(
    session: BricksPaymentSession,
    onSubmitTokenizedPayment: suspend (idempotencyKey: String, formData: BricksFormData) -> Result<BricksSubmissionResult>,
    onFallbackCheckoutPro: () -> Unit,
    onDismiss: () -> Unit,
    baseOrigin: String = BuildConfig.WEB_API_URL,
) {
    val contextVisuals = remember(session.context) { resolveBricksContextVisuals(session.context) }
    val locale = LocalConfiguration.current.locales[0] ?: java.util.Locale("es", "AR")
    val formattedAmount = remember(session.amountMinor, locale) {
        BricksPaymentPolicy.formatArsAmount(session.amountMinor, locale)
    }
    val trustedOrigin = remember(baseOrigin) { BricksPaymentPolicy.normalizeOrigin(baseOrigin) }
    val hostedBrickUrl = remember(trustedOrigin, session.amountMinor, locale) {
        val brickLocale = if (locale.language.equals("pt", ignoreCase = true)) "pt-BR" else "es-AR"
        BricksPaymentPolicy.buildHostedBrickUrl(
            baseOrigin = trustedOrigin,
            amountMinor = session.amountMinor,
            locale = brickLocale,
        )
    }

    val coroutineScope = rememberCoroutineScope()
    val webViewRef = remember { mutableStateOf<WebView?>(null) }
    val submitGuard = remember(session.referenceId) { BricksSubmitGuard() }

    var phase by remember(session.referenceId) { mutableStateOf(BricksContainerPhase.LOADING_BRICK) }
    var activeIdempotencyKey by remember(session.referenceId) { mutableStateOf(session.idempotencyKey) }
    var webViewInstanceKey by remember(session.referenceId) { mutableIntStateOf(0) }
    var diagnosticCode by remember(session.referenceId) { mutableStateOf<String?>(null) }
    var detailMessage by remember(session.referenceId) { mutableStateOf<String?>(null) }
    // Guardia reports the actual reservation outcome from payment/status.
    val inferRelease = session.context != BricksPaymentContext.GUARDIA && session.isMixedWalletPayment
    var walletReleasedOnError by remember(session.referenceId) { mutableStateOf(false) }
    var isFallingBack by remember(session.referenceId) { mutableStateOf(false) }

    val formattedTotalAmount = remember(session.totalAmountMinor, locale) {
        BricksPaymentPolicy.formatArsAmount(session.totalAmountMinor, locale)
    }
    val formattedWalletApplied = remember(session.walletAppliedMinor, locale) {
        BricksPaymentPolicy.formatArsAmount(session.walletAppliedMinor, locale)
    }

    fun reloadBrickForRetry() {
        if (phase == BricksContainerPhase.PROCESSING) return
        submitGuard.resetForRetry()
        activeIdempotencyKey = BricksPaymentPolicy.generateIdempotencyKey(session.context, session.referenceId)
        diagnosticCode = null
        detailMessage = null
        walletReleasedOnError = false
        phase = BricksContainerPhase.LOADING_BRICK
        webViewInstanceKey += 1
    }

    fun triggerCheckoutProFallback() {
        if (isFallingBack || phase == BricksContainerPhase.PROCESSING) return
        isFallingBack = true
        onFallbackCheckoutPro()
    }

    // Fail-safe mount timeout so the patient is never stuck on an infinite loading spinner.
    LaunchedEffect(phase, webViewInstanceKey) {
        if (phase == BricksContainerPhase.LOADING_BRICK) {
            delay(BricksPaymentPolicy.MOUNT_TIMEOUT_MS)
            if (phase == BricksContainerPhase.LOADING_BRICK) {
                diagnosticCode = "brick_mount_timeout"
                phase = BricksContainerPhase.FALLBACK_RECOMMENDED
            }
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            webViewRef.value?.let { webView ->
                detachBricksBridgeListener(webView)
                webView.stopLoading()
                webView.loadUrl("about:blank")
                webView.clearHistory()
                webView.removeAllViews()
                webView.destroy()
            }
            webViewRef.value = null
        }
    }

    Dialog(
        onDismissRequest = {
            if (phase != BricksContainerPhase.PROCESSING) {
                onDismiss()
            }
        },
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            dismissOnBackPress = false,
            dismissOnClickOutside = false,
        ),
    ) {
        BackHandler(enabled = true) {
            if (phase != BricksContainerPhase.PROCESSING) {
                onDismiss()
            }
        }

        Surface(
            color = AutamedicaTokens.Colors.Background,
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .imePadding(),
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // 1. Canonical Figma Header with distinct surface icon & amount badge
                BricksSheetHeader(
                    session = session,
                    visuals = contextVisuals,
                    formattedAmount = formattedAmount,
                    closeEnabled = phase != BricksContainerPhase.PROCESSING,
                    onClose = onDismiss,
                )

                HorizontalDivider(
                    thickness = AutamedicaTokens.Sizing.BorderHairline,
                    color = AutamedicaTokens.Colors.Border,
                )

                // 1b. Authoritative mixed-wallet breakdown when wallet credit reduces the MP charge
                AuExpandableContent(
                    visible = session.isMixedWalletPayment &&
                        (phase == BricksContainerPhase.READY || phase == BricksContainerPhase.LOADING_BRICK),
                    label = "BricksMixedWalletBreakdown",
                ) {
                    Surface(
                        color = AutamedicaTokens.Colors.RxSurface,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.RxBorder,
                        ),
                        shape = AutamedicaTokens.Shapes.Card,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(
                                start = AutamedicaTokens.Spacing.Md,
                                end = AutamedicaTokens.Spacing.Md,
                                top = AutamedicaTokens.Spacing.Sm,
                            ),
                    ) {
                        Column(
                            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                            modifier = Modifier.padding(
                                horizontal = AutamedicaTokens.Spacing.Sm,
                                vertical = AutamedicaTokens.Spacing.Xs,
                            ),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = stringResource(R.string.bricks_payment_mixed_total_label),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextSecondary,
                                )
                                Text(
                                    text = formattedTotalAmount,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Medium,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = stringResource(R.string.bricks_payment_mixed_wallet_applied_label),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.RxText,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    text = "- $formattedWalletApplied",
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = AutamedicaTokens.Colors.RxText,
                                )
                            }
                            HorizontalDivider(
                                thickness = AutamedicaTokens.Sizing.BorderHairline,
                                color = AutamedicaTokens.Colors.RxBorder,
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = stringResource(R.string.bricks_payment_mixed_difference_label),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                                Text(
                                    text = formattedAmount,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.SkyAction,
                                )
                            }
                            Text(
                                text = stringResource(R.string.bricks_payment_mixed_webhook_note),
                                style = AutamedicaTokens.Typography.Badge,
                                fontWeight = FontWeight.Normal,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }
                    }
                }

                // 2. Security / status strip (animated with AuExpandableContent respecting reduced motion)
                AuExpandableContent(
                    visible = phase == BricksContainerPhase.READY || phase == BricksContainerPhase.LOADING_BRICK,
                    label = "BricksSecurityStrip",
                ) {
                    Surface(
                        color = AutamedicaTokens.Colors.SuccessSurface,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.SuccessBorder,
                        ),
                        shape = AutamedicaTokens.Shapes.Card,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(
                                horizontal = AutamedicaTokens.Spacing.Md,
                                vertical = AutamedicaTokens.Spacing.Sm,
                            ),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                            modifier = Modifier.padding(
                                horizontal = AutamedicaTokens.Spacing.Sm,
                                vertical = AutamedicaTokens.Spacing.Xs,
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Lock,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.SuccessText,
                                modifier = Modifier.size(18.dp),
                            )
                            Text(
                                text = stringResource(R.string.bricks_payment_security_note),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.SuccessText,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                }

                // 3. Main body: WebView stays mounted while READY/LOADING/PROCESSING so MP tokenization never resets
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                ) {
                    val keepWebViewVisible = phase == BricksContainerPhase.LOADING_BRICK ||
                        phase == BricksContainerPhase.READY ||
                        phase == BricksContainerPhase.PROCESSING

                    if (keepWebViewVisible) {
                        key(webViewInstanceKey) {
                            AndroidView(
                                modifier = Modifier.fillMaxSize(),
                                factory = { viewContext ->
                                    WebView(viewContext).apply {
                                        webViewRef.value = this
                                        layoutParams = ViewGroup.LayoutParams(
                                            ViewGroup.LayoutParams.MATCH_PARENT,
                                            ViewGroup.LayoutParams.MATCH_PARENT,
                                        )
                                        setBackgroundColor(AndroidColor.WHITE)
                                        isFocusable = true
                                        isFocusableInTouchMode = true
                                        settings.javaScriptEnabled = true
                                        settings.domStorageEnabled = true
                                        settings.useWideViewPort = true
                                        settings.loadWithOverviewMode = true
                                        settings.allowFileAccess = false
                                        settings.allowContentAccess = false
                                        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                                        configureBricksCookieManager(this)

                                        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                                            WebViewCompat.addWebMessageListener(
                                                this,
                                                BricksPaymentPolicy.BRIDGE_NAME,
                                                setOf(trustedOrigin),
                                            ) { _, message, sourceOrigin, isMainFrame, _ ->
                                                if (
                                                    !BricksPaymentPolicy.isAuthorizedBridgeOrigin(
                                                        sourceOrigin = sourceOrigin.toString(),
                                                        isMainFrame = isMainFrame,
                                                        trustedOrigin = trustedOrigin,
                                                    )
                                                ) {
                                                    return@addWebMessageListener
                                                }
                                                val payloadJson = message.data ?: return@addWebMessageListener
                                                post {
                                                    when (val event = BricksPaymentPolicy.parseBridgeMessage(payloadJson)) {
                                                        BricksBridgeEvent.Ready -> {
                                                            if (phase == BricksContainerPhase.LOADING_BRICK) {
                                                                diagnosticCode = null
                                                                detailMessage = null
                                                                phase = BricksContainerPhase.READY
                                                            }
                                                        }
                                                        is BricksBridgeEvent.Unavailable -> {
                                                            diagnosticCode = event.code
                                                            phase = BricksContainerPhase.FALLBACK_RECOMMENDED
                                                        }
                                                        is BricksBridgeEvent.Error -> {
                                                            diagnosticCode = event.code
                                                            phase = BricksContainerPhase.FALLBACK_RECOMMENDED
                                                        }
                                                        is BricksBridgeEvent.Submit -> {
                                                            if (!submitGuard.tryBegin(event.submitId)) {
                                                                resolveBrickSubmitInPage(
                                                                    webView = webViewRef.value,
                                                                    submitId = event.submitId,
                                                                    succeeded = false,
                                                                    errorCode = "duplicate_submit",
                                                                )
                                                                return@post
                                                            }
                                                            phase = BricksContainerPhase.PROCESSING
                                                            diagnosticCode = null
                                                            detailMessage = null
                                                            coroutineScope.launch {
                                                                val result = onSubmitTokenizedPayment(
                                                                    activeIdempotencyKey,
                                                                    event.formData,
                                                                )
                                                                submitGuard.finish()
                                                                result.fold(
                                                                    onSuccess = { submission ->
                                                                        val nextPhase = BricksPaymentPolicy.resolveSubmissionPhase(
                                                                            session = session,
                                                                            submission = submission,
                                                                        )
                                                                        when (nextPhase) {
                                                                            BricksContainerPhase.APPROVED -> {
                                                                                resolveBrickSubmitInPage(webViewRef.value, event.submitId, true)
                                                                                phase = BricksContainerPhase.APPROVED
                                                                            }
                                                                            BricksContainerPhase.PENDING_CONFIRMATION -> {
                                                                                resolveBrickSubmitInPage(webViewRef.value, event.submitId, true)
                                                                                phase = BricksContainerPhase.PENDING_CONFIRMATION
                                                                            }
                                                                            else -> {
                                                                                val code = BricksPaymentPolicy.sanitizeCode(
                                                                                    submission.status.lowercase(java.util.Locale.ROOT),
                                                                                    "payment_rejected",
                                                                                )
                                                                                resolveBrickSubmitInPage(webViewRef.value, event.submitId, false, code)
                                                                                diagnosticCode = code
                                                                                detailMessage = null
                                                                                walletReleasedOnError = submission.walletReleased || inferRelease
                                                                                phase = BricksContainerPhase.ERROR
                                                                            }
                                                                        }
                                                                    },
                                                                    onFailure = { err ->
                                                                        val offline = BricksPaymentPolicy.isOfflineError(err)
                                                                        val code = if (offline) {
                                                                            "offline_network"
                                                                        } else {
                                                                            BricksPaymentPolicy.sanitizeCode(
                                                                                err.message,
                                                                                "bricks_payment_failed",
                                                                            )
                                                                        }
                                                                        resolveBrickSubmitInPage(webViewRef.value, event.submitId, false, code)
                                                                        diagnosticCode = code
                                                                        detailMessage = err.message
                                                                        walletReleasedOnError = inferRelease
                                                                        phase = if (offline) {
                                                                            BricksContainerPhase.OFFLINE
                                                                        } else {
                                                                            BricksContainerPhase.ERROR
                                                                        }
                                                                    },
                                                                )
                                                            }
                                                        }
                                                        null -> Unit
                                                    }
                                                }
                                            }
                                        } else {
                                            diagnosticCode = "webview_bridge_unsupported"
                                            phase = BricksContainerPhase.FALLBACK_RECOMMENDED
                                        }

                                        webViewClient = object : WebViewClient() {
                                            override fun shouldOverrideUrlLoading(
                                                view: WebView,
                                                request: WebResourceRequest,
                                            ): Boolean {
                                                val action = BricksPaymentPolicy.classifyNavigation(
                                                    rawUrl = request.url.toString(),
                                                    trustedOrigin = trustedOrigin,
                                                )
                                                return action != BricksWebViewNavigationAction.ALLOW_IN_WEBVIEW
                                            }

                                            override fun onReceivedHttpError(
                                                view: WebView,
                                                request: WebResourceRequest,
                                                errorResponse: WebResourceResponse,
                                            ) {
                                                if (request.isForMainFrame && errorResponse.statusCode >= 400) {
                                                    diagnosticCode = "bricks_http_${errorResponse.statusCode}"
                                                    phase = BricksContainerPhase.FALLBACK_RECOMMENDED
                                                }
                                            }

                                            override fun onReceivedError(
                                                view: WebView,
                                                request: WebResourceRequest,
                                                error: WebResourceError,
                                            ) {
                                                if (!request.isForMainFrame) return
                                                val code = error.errorCode
                                                val isOffline = code == ERROR_HOST_LOOKUP ||
                                                    code == ERROR_CONNECT ||
                                                    code == ERROR_TIMEOUT
                                                diagnosticCode = if (isOffline) "offline_network" else "webview_net_$code"
                                                phase = if (isOffline) {
                                                    BricksContainerPhase.OFFLINE
                                                } else {
                                                    BricksContainerPhase.FALLBACK_RECOMMENDED
                                                }
                                            }

                                            override fun onReceivedSslError(
                                                view: WebView,
                                                handler: SslErrorHandler,
                                                error: SslError,
                                            ) {
                                                handler.cancel()
                                                diagnosticCode = "ssl_handshake_rejected"
                                                phase = BricksContainerPhase.ERROR
                                            }

                                            override fun onRenderProcessGone(
                                                view: WebView,
                                                detail: RenderProcessGoneDetail,
                                            ): Boolean {
                                                (view.parent as? ViewGroup)?.removeView(view)
                                                detachBricksBridgeListener(view)
                                                view.destroy()
                                                if (webViewRef.value === view) {
                                                    webViewRef.value = null
                                                }
                                                diagnosticCode = if (detail.didCrash()) {
                                                    "webview_renderer_crashed"
                                                } else {
                                                    "webview_renderer_killed"
                                                }
                                                phase = BricksContainerPhase.FALLBACK_RECOMMENDED
                                                return true
                                            }
                                        }

                                        loadUrl(hostedBrickUrl)
                                    }
                                },
                                update = {},
                            )
                        }
                    }

                    // 4. AutaMedica Motion state overlay for non-READY phases
                    AuStateTransition(
                        targetState = phase,
                        label = "BricksContainerPhaseTransition",
                        modifier = Modifier.fillMaxSize(),
                    ) { activePhase ->
                        when (activePhase) {
                            BricksContainerPhase.READY -> {
                                Spacer(modifier = Modifier.size(0.dp))
                            }
                            BricksContainerPhase.LOADING_BRICK -> {
                                BricksProgressOverlay(
                                    title = stringResource(R.string.bricks_payment_loading_title),
                                    subtitle = stringResource(R.string.bricks_payment_loading_subtitle),
                                    spinnerColor = contextVisuals.badgeIconTint,
                                )
                            }
                            BricksContainerPhase.PROCESSING -> {
                                BricksProgressOverlay(
                                    title = stringResource(R.string.bricks_payment_processing_title),
                                    subtitle = stringResource(R.string.bricks_payment_processing_subtitle),
                                    spinnerColor = AutamedicaTokens.Colors.SkyAction,
                                )
                            }
                            BricksContainerPhase.APPROVED -> {
                                val approvedTitle = if (session.context == BricksPaymentContext.WALLET_TOPUP) {
                                    stringResource(R.string.bricks_payment_topup_approved_title)
                                } else {
                                    stringResource(R.string.bricks_payment_approved_title)
                                }
                                val approvedBody = if (session.context == BricksPaymentContext.WALLET_TOPUP) {
                                    stringResource(R.string.bricks_payment_topup_approved_body)
                                } else {
                                    stringResource(R.string.bricks_payment_approved_body)
                                }
                                BricksOutcomeCard(
                                    icon = Icons.Rounded.CheckCircle,
                                    iconTint = AutamedicaTokens.Colors.Success,
                                    surfaceColor = AutamedicaTokens.Colors.SuccessSurface,
                                    borderColor = AutamedicaTokens.Colors.SuccessBorder,
                                    titleColor = AutamedicaTokens.Colors.SuccessText,
                                    title = approvedTitle,
                                    body = approvedBody,
                                    diagnosticCode = null,
                                    primaryLabel = stringResource(R.string.bricks_payment_continue_cta),
                                    primaryIcon = Icons.Rounded.CheckCircle,
                                    primaryColor = AutamedicaTokens.Colors.Success,
                                    onPrimaryClick = onDismiss,
                                    secondaryLabel = null,
                                    onSecondaryClick = null,
                                )
                            }
                            BricksContainerPhase.PENDING_CONFIRMATION -> {
                                val pendingTitle = when {
                                    session.context == BricksPaymentContext.WALLET_TOPUP ->
                                        stringResource(R.string.bricks_payment_topup_pending_title)
                                    session.isMixedWalletPayment ->
                                        stringResource(R.string.bricks_payment_mixed_pending_title)
                                    else -> stringResource(R.string.bricks_payment_pending_title)
                                }
                                val pendingBody = when {
                                    session.context == BricksPaymentContext.WALLET_TOPUP ->
                                        stringResource(R.string.bricks_payment_topup_pending_body)
                                    session.isMixedWalletPayment ->
                                        stringResource(R.string.bricks_payment_mixed_pending_body)
                                    else -> stringResource(R.string.bricks_payment_pending_body)
                                }
                                BricksOutcomeCard(
                                    icon = Icons.Rounded.Schedule,
                                    iconTint = AutamedicaTokens.Colors.WarningContent,
                                    surfaceColor = AutamedicaTokens.Colors.WarningSurface,
                                    borderColor = AutamedicaTokens.Colors.WarningBorder,
                                    titleColor = AutamedicaTokens.Colors.WarningContent,
                                    title = pendingTitle,
                                    body = pendingBody,
                                    diagnosticCode = null,
                                    primaryLabel = stringResource(R.string.bricks_payment_continue_cta),
                                    primaryIcon = Icons.Rounded.Schedule,
                                    primaryColor = AutamedicaTokens.Colors.SkyAction,
                                    onPrimaryClick = onDismiss,
                                    secondaryLabel = null,
                                    onSecondaryClick = null,
                                )
                            }
                            BricksContainerPhase.OFFLINE -> {
                                BricksOutcomeCard(
                                    icon = Icons.Rounded.ErrorOutline,
                                    iconTint = AutamedicaTokens.Colors.Danger,
                                    surfaceColor = AutamedicaTokens.Colors.DangerSurface,
                                    borderColor = AutamedicaTokens.Colors.DangerBorder,
                                    titleColor = AutamedicaTokens.Colors.DangerText,
                                    title = stringResource(R.string.bricks_payment_offline_title),
                                    body = stringResource(R.string.bricks_payment_offline_body),
                                    diagnosticCode = diagnosticCode,
                                    primaryLabel = stringResource(R.string.bricks_payment_retry_cta),
                                    primaryIcon = Icons.Rounded.Refresh,
                                    primaryColor = AutamedicaTokens.Colors.SkyAction,
                                    onPrimaryClick = ::reloadBrickForRetry,
                                    secondaryLabel = stringResource(R.string.bricks_payment_fallback_cta),
                                    onSecondaryClick = ::triggerCheckoutProFallback,
                                )
                            }
                            BricksContainerPhase.ERROR -> {
                                val currentDetail = detailMessage
                                val errorBody = when {
                                    walletReleasedOnError -> stringResource(R.string.bricks_payment_wallet_released_body)
                                    !currentDetail.isNullOrBlank() && !currentDetail.contains("{") -> currentDetail
                                    else -> stringResource(R.string.bricks_payment_error_body)
                                }
                                BricksOutcomeCard(
                                    icon = Icons.Rounded.ErrorOutline,
                                    iconTint = AutamedicaTokens.Colors.Danger,
                                    surfaceColor = AutamedicaTokens.Colors.DangerSurface,
                                    borderColor = AutamedicaTokens.Colors.DangerBorder,
                                    titleColor = AutamedicaTokens.Colors.DangerText,
                                    title = stringResource(R.string.bricks_payment_error_title),
                                    body = errorBody,
                                    diagnosticCode = diagnosticCode,
                                    primaryLabel = stringResource(R.string.bricks_payment_retry_cta),
                                    primaryIcon = Icons.Rounded.Refresh,
                                    primaryColor = AutamedicaTokens.Colors.SkyAction,
                                    onPrimaryClick = ::reloadBrickForRetry,
                                    secondaryLabel = stringResource(R.string.bricks_payment_fallback_cta),
                                    onSecondaryClick = ::triggerCheckoutProFallback,
                                )
                            }
                            BricksContainerPhase.FALLBACK_RECOMMENDED -> {
                                BricksOutcomeCard(
                                    icon = Icons.Rounded.Info,
                                    iconTint = AutamedicaTokens.Colors.WarningContent,
                                    surfaceColor = AutamedicaTokens.Colors.WarningSurface,
                                    borderColor = AutamedicaTokens.Colors.WarningBorder,
                                    titleColor = AutamedicaTokens.Colors.WarningContent,
                                    title = stringResource(R.string.bricks_payment_fallback_title),
                                    body = stringResource(R.string.bricks_payment_fallback_body),
                                    diagnosticCode = diagnosticCode,
                                    primaryLabel = stringResource(R.string.bricks_payment_fallback_cta),
                                    primaryIcon = Icons.Outlined.OpenInNew,
                                    primaryColor = AutamedicaTokens.Colors.SkyAction,
                                    onPrimaryClick = ::triggerCheckoutProFallback,
                                    secondaryLabel = stringResource(R.string.bricks_payment_retry_cta),
                                    onSecondaryClick = ::reloadBrickForRetry,
                                )
                            }
                        }
                    }
                }

                // 5. Persistent unobtrusive Checkout Pro escape hatch while Brick is loading or ready
                AuExpandableContent(
                    visible = phase == BricksContainerPhase.READY || phase == BricksContainerPhase.LOADING_BRICK,
                    label = "BricksFooterFallback",
                ) {
                    Column {
                        HorizontalDivider(
                            thickness = AutamedicaTokens.Sizing.BorderHairline,
                            color = AutamedicaTokens.Colors.Border,
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(AutamedicaTokens.Colors.SurfaceSubtle)
                                .padding(
                                    horizontal = AutamedicaTokens.Spacing.Md,
                                    vertical = AutamedicaTokens.Spacing.Xs,
                                ),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = stringResource(R.string.bricks_payment_fallback_prompt),
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(
                                onClick = ::triggerCheckoutProFallback,
                                enabled = !isFallingBack,
                                modifier = Modifier
                                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                                    .minimumInteractiveComponentSize(),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.OpenInNew,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.SkyAction,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                                Text(
                                    text = stringResource(R.string.bricks_payment_fallback_short_cta),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = AutamedicaTokens.Colors.SkyAction,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun BricksSheetHeader(
    session: BricksPaymentSession,
    visuals: BricksContextVisualTokens,
    formattedAmount: String,
    closeEnabled: Boolean,
    onClose: () -> Unit,
) {
    val contextTitleRes = when (session.context) {
        BricksPaymentContext.GUARDIA -> R.string.bricks_payment_context_guardia
        BricksPaymentContext.APPOINTMENT -> R.string.bricks_payment_context_appointment
        BricksPaymentContext.WALLET_TOPUP -> R.string.bricks_payment_context_wallet
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(AutamedicaTokens.Colors.Background)
            .padding(
                horizontal = AutamedicaTokens.Spacing.Md,
                vertical = AutamedicaTokens.Spacing.Sm,
            ),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Surface(
            shape = AutamedicaTokens.Shapes.Card,
            color = visuals.badgeSurface,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, visuals.badgeBorder),
            modifier = Modifier.size(44.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = visuals.icon,
                    contentDescription = null,
                    tint = visuals.badgeIconTint,
                    modifier = Modifier.size(22.dp),
                )
            }
        }

        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = stringResource(contextTitleRes),
                style = AutamedicaTokens.Typography.BodyStrong,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.semantics { heading() },
            )
            if (session.summaryLabel.isNotBlank()) {
                Text(
                    text = session.summaryLabel,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }
        }

        Surface(
            shape = AutamedicaTokens.Shapes.Pill,
            color = visuals.amountSurface,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, visuals.amountBorder),
        ) {
            Text(
                text = formattedAmount,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.Bold,
                color = visuals.accentText,
                modifier = Modifier.padding(
                    horizontal = AutamedicaTokens.Spacing.Sm,
                    vertical = AutamedicaTokens.Spacing.Xxs,
                ),
            )
        }

        IconButton(
            onClick = onClose,
            enabled = closeEnabled,
            modifier = Modifier
                .size(AutamedicaTokens.Sizing.MinTouchTarget)
                .minimumInteractiveComponentSize(),
        ) {
            Icon(
                imageVector = Icons.Rounded.Close,
                contentDescription = stringResource(R.string.bricks_payment_close),
                tint = if (closeEnabled) {
                    AutamedicaTokens.Colors.TextPrimary
                } else {
                    AutamedicaTokens.Colors.DisabledContent
                },
            )
        }
    }
}

@Composable
private fun BricksProgressOverlay(
    title: String,
    subtitle: String,
    spinnerColor: Color,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background.copy(alpha = 0.96f))
            .padding(AutamedicaTokens.Spacing.Lg)
            .semantics { liveRegion = LiveRegionMode.Polite },
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            AuSpinner(
                color = spinnerColor,
                strokeWidth = 3.dp,
                size = 36.dp,
            )
            Text(
                text = title,
                style = AutamedicaTokens.Typography.Section,
                fontWeight = FontWeight.SemiBold,
                color = AutamedicaTokens.Colors.TextPrimary,
                textAlign = TextAlign.Center,
            )
            Text(
                text = subtitle,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
                textAlign = TextAlign.Center,
            )
        }
    }
}

@Composable
private fun BricksOutcomeCard(
    icon: ImageVector,
    iconTint: Color,
    surfaceColor: Color,
    borderColor: Color,
    titleColor: Color,
    title: String,
    body: String,
    diagnosticCode: String?,
    primaryLabel: String,
    primaryIcon: ImageVector,
    primaryColor: Color,
    onPrimaryClick: () -> Unit,
    secondaryLabel: String?,
    onSecondaryClick: (() -> Unit)?,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background)
            .padding(AutamedicaTokens.Spacing.Lg)
            .semantics { liveRegion = LiveRegionMode.Assertive },
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            color = surfaceColor,
            shape = AutamedicaTokens.Shapes.Dialog,
            border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, borderColor),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = iconTint,
                    modifier = Modifier.size(36.dp),
                )
                Text(
                    text = title,
                    style = AutamedicaTokens.Typography.Section,
                    fontWeight = FontWeight.Bold,
                    color = titleColor,
                    textAlign = TextAlign.Center,
                )
                Text(
                    text = body,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    textAlign = TextAlign.Center,
                )
                if (!diagnosticCode.isNullOrBlank()) {
                    Text(
                        text = stringResource(R.string.bricks_payment_diagnostic_code, diagnosticCode),
                        style = AutamedicaTokens.Typography.Caption,
                        fontFamily = FontFamily.Monospace,
                        color = AutamedicaTokens.Colors.TextMuted,
                        textAlign = TextAlign.Center,
                    )
                }
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                Button(
                    onClick = onPrimaryClick,
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = primaryColor,
                        contentColor = Color.White,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight)
                        .minimumInteractiveComponentSize(),
                ) {
                    Icon(
                        imageVector = primaryIcon,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = primaryLabel,
                        style = AutamedicaTokens.Typography.LabelButton,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                if (secondaryLabel != null && onSecondaryClick != null) {
                    OutlinedButton(
                        onClick = onSecondaryClick,
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderInteractive,
                            AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight)
                            .minimumInteractiveComponentSize(),
                    ) {
                        Text(
                            text = secondaryLabel,
                            style = AutamedicaTokens.Typography.LabelButton,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
            }
        }
    }
}
