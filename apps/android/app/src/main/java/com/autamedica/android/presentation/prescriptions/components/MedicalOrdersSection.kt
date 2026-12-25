package com.autamedica.android.presentation.prescriptions.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Biotech
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.prescriptions.MedicalOrderMoment
import com.autamedica.android.presentation.prescriptions.MedicalOrderMomentKind
import com.autamedica.android.presentation.prescriptions.PatientDocumentMomentPolicy
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

private val OrderSkyPrimary: Color = AuAccent // #0EA5E9
private val OrderOnSkyPrimary: Color = AutamedicaTokens.Colors.TextPrimary

@Composable
fun MedicalOrdersContentView(
    orders: List<MedicalOrder>,
    isLoading: Boolean,
    error: String?,
    onSelectOrder: (MedicalOrder) -> Unit,
    onOpenPdf: (MedicalOrder) -> Unit,
    onRequestConsultation: () -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val sortedOrders = remember(orders) { PatientDocumentMomentPolicy.sortOrders(orders) }
    val (usableOrders, historyOrders) = remember(sortedOrders) {
        sortedOrders.partition { PatientDocumentMomentPolicy.resolveOrder(it).isUsable }
    }
    var expandedOrderId by remember { mutableStateOf<String?>(null) }

    when {
        isLoading && orders.isEmpty() -> {
            Box(
                modifier = modifier.semantics { liveRegion = LiveRegionMode.Polite },
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    CircularProgressIndicator(
                        color = OrderSkyPrimary,
                        strokeWidth = 3.dp,
                    )
                    Text(
                        text = stringResource(R.string.prescriptions_loading),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                    )
                }
            }
        }

        error != null && orders.isEmpty() -> {
            Box(
                modifier = modifier
                    .padding(AutamedicaTokens.Spacing.Lg)
                    .semantics { liveRegion = LiveRegionMode.Assertive },
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {
                    VividFunctionIconBadge(
                        icon = Icons.Outlined.Biotech,
                        containerColor = AutamedicaTokens.Colors.Danger,
                        size = 56.dp,
                        iconSize = 26.dp,
                        cornerRadius = AutamedicaTokens.Radius.Lg,
                    )
                    Text(
                        text = stringResource(R.string.docs_orders_error_title),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(
                        text = error,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        textAlign = TextAlign.Center,
                    )
                    Button(
                        onClick = onRetry,
                        shape = AutamedicaTokens.Shapes.Pill,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = OrderSkyPrimary,
                            contentColor = OrderOnSkyPrimary,
                        ),
                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Text(
                            text = stringResource(R.string.prescriptions_retry),
                            style = AutamedicaTokens.Typography.BodyStrong,
                        )
                    }
                }
            }
        }

        sortedOrders.isEmpty() -> {
            Box(
                modifier = modifier.padding(AutamedicaTokens.Spacing.Lg),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    VividFunctionIconBadge(
                        icon = Icons.Outlined.Biotech,
                        containerColor = OrderSkyPrimary,
                        size = 56.dp,
                        iconSize = 26.dp,
                        cornerRadius = AutamedicaTokens.Radius.Lg,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xxs))
                    Text(
                        text = stringResource(R.string.docs_orders_empty_title),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(
                        text = stringResource(R.string.docs_orders_empty_subtitle),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                    Button(
                        onClick = onRequestConsultation,
                        shape = AutamedicaTokens.Shapes.Pill,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = OrderSkyPrimary,
                            contentColor = OrderOnSkyPrimary,
                        ),
                        modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Text(
                            text = stringResource(R.string.docs_orders_empty_cta),
                            style = AutamedicaTokens.Typography.BodyStrong,
                        )
                    }
                }
            }
        }

        else -> {
            LazyColumn(
                modifier = modifier,
                contentPadding = PaddingValues(
                    start = AutamedicaTokens.Spacing.Md,
                    end = AutamedicaTokens.Spacing.Md,
                    top = AutamedicaTokens.Spacing.Xs,
                    bottom = AutamedicaTokens.Spacing.Lg,
                ),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                if (usableOrders.isNotEmpty()) {
                    item(key = "orders_section_active") {
                        Text(
                            text = stringResource(R.string.prescriptions_section_active, usableOrders.size),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.RxText,
                            modifier = Modifier
                                .padding(top = AutamedicaTokens.Spacing.Xxs)
                                .semantics { heading() },
                        )
                    }
                    items(usableOrders, key = { it.id }) { order ->
                        MedicalOrderCard(
                            order = order,
                            expanded = expandedOrderId == order.id,
                            onToggleExpand = {
                                expandedOrderId = PatientDocumentMomentPolicy.toggleExpandedId(
                                    expandedOrderId,
                                    order.id,
                                )
                            },
                            onOpenDetailSheet = { onSelectOrder(order) },
                            onOpenPdf = onOpenPdf,
                            onRequestConsultation = onRequestConsultation,
                        )
                    }
                }

                if (historyOrders.isNotEmpty()) {
                    item(key = "orders_section_history") {
                        Text(
                            text = stringResource(R.string.prescriptions_section_history, historyOrders.size),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier
                                .padding(top = AutamedicaTokens.Spacing.Xs)
                                .semantics { heading() },
                        )
                    }
                    items(historyOrders, key = { it.id }) { order ->
                        MedicalOrderCard(
                            order = order,
                            expanded = expandedOrderId == order.id,
                            onToggleExpand = {
                                expandedOrderId = PatientDocumentMomentPolicy.toggleExpandedId(
                                    expandedOrderId,
                                    order.id,
                                )
                            },
                            onOpenDetailSheet = { onSelectOrder(order) },
                            onOpenPdf = onOpenPdf,
                            onRequestConsultation = onRequestConsultation,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun MedicalOrderCard(
    order: MedicalOrder,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onOpenDetailSheet: () -> Unit,
    onOpenPdf: (MedicalOrder) -> Unit,
    onRequestConsultation: () -> Unit,
) {
    val moment = remember(order) { PatientDocumentMomentPolicy.resolveOrder(order) }
    val practicesSummary = order.practices
        .mapNotNull { it.name.takeIf(String::isNotBlank) }
        .joinToString(" · ")
    val formattedDate = formatOrderDate(order.createdAt)
    val stateLabel = if (moment.isUsable) {
        stringResource(R.string.prescriptions_state_usable)
    } else {
        stringResource(R.string.prescriptions_state_not_usable)
    }
    val expandStateLabel = if (expanded) {
        stringResource(R.string.prescriptions_state_expanded)
    } else {
        stringResource(R.string.prescriptions_state_collapsed)
    }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics { stateDescription = stateLabel },
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = if (moment.isUsable) AutamedicaTokens.Colors.Surface else AutamedicaTokens.Colors.SurfaceSubtle,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            if (moment.isUsable) AutamedicaTokens.Colors.RxBorder else AutamedicaTokens.Colors.Border,
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .clickable(onClick = onToggleExpand)
                    .padding(vertical = 2.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = order.studyType.localizedTitle(),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = if (moment.isUsable) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                MedicalOrderStatusBadge(moment = moment)
            }

            if (formattedDate.isNotBlank()) {
                Surface(
                    shape = AutamedicaTokens.Shapes.Tag,
                    color = if (moment.isUsable) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.SurfaceMuted,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = if (moment.isUsable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = stringResource(R.string.prescriptions_order_date_issued, formattedDate),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.SemiBold,
                            color = if (moment.isUsable) AutamedicaTokens.Colors.RxText else AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                }
            }

            if (practicesSummary.isNotBlank()) {
                Text(
                    text = practicesSummary,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = if (expanded) Int.MAX_VALUE else 2,
                    overflow = TextOverflow.Ellipsis,
                )
            } else if (!order.diagnosis.isNullOrBlank()) {
                Text(
                    text = order.diagnosis,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = if (expanded) Int.MAX_VALUE else 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Text(
                text = order.doctorName ?: stringResource(R.string.prescriptions_default_doctor),
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                    .clip(AutamedicaTokens.Shapes.Tag)
                    .clickable(onClick = onToggleExpand)
                    .semantics { stateDescription = expandStateLabel }
                    .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (expanded) {
                        stringResource(R.string.prescriptions_toggle_hide_detail)
                    } else {
                        stringResource(R.string.prescriptions_toggle_show_detail)
                    },
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = AutamedicaTokens.Colors.RxText,
                )
                Icon(
                    imageVector = if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.RxText,
                    modifier = Modifier.size(20.dp),
                )
            }

            AnimatedVisibility(visible = expanded) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                    modifier = Modifier.padding(bottom = AutamedicaTokens.Spacing.Xxs),
                ) {
                    HorizontalDivider(color = AutamedicaTokens.Colors.Border)
                    if (order.practices.isNotEmpty()) {
                        Text(
                            text = stringResource(R.string.docs_order_practices_label),
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = FontWeight.Bold,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                        order.practices.forEach { practice ->
                            val codePart = practice.code?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""
                            Text(
                                text = "• ${practice.name}$codePart",
                                style = AutamedicaTokens.Typography.Body,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                    }
                    order.diagnosis?.takeIf { it.isNotBlank() }?.let { diag ->
                        Text(
                            text = stringResource(R.string.prescriptions_diagnosis_format, diag),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                    order.notes?.takeIf { it.isNotBlank() }?.let { notes ->
                        Text(
                            text = stringResource(R.string.prescriptions_notes_format, notes),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextSecondary,
                        )
                    }
                    order.doctorLicense?.takeIf { it.isNotBlank() }?.let { license ->
                        Text(
                            text = stringResource(R.string.prescriptions_license_format, license),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                    if (moment.canDownloadPdf) {
                        OutlinedButton(
                            onClick = { onOpenPdf(order) },
                            shape = AutamedicaTokens.Shapes.Pill,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.BorderInteractive,
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.PictureAsPdf,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextPrimary,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = stringResource(R.string.prescriptions_action_open_pdf),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                color = AutamedicaTokens.Colors.TextPrimary,
                            )
                        }
                    }
                }
            }

            if (moment.isUsable) {
                Button(
                    onClick = onOpenDetailSheet,
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = OrderSkyPrimary,
                        contentColor = OrderOnSkyPrimary,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.QrCode,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.prescriptions_order_action_use),
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            } else {
                OrderNotUsableBanner(moment = moment)
                if (moment.canRequestNewConsultation) {
                    OutlinedButton(
                        onClick = onRequestConsultation,
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CalendarMonth,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextPrimary,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.prescriptions_action_request_new),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun OrderNotUsableBanner(moment: MedicalOrderMoment) {
    val (bg, border, content, icon, messageRes) = when (moment.kind) {
        MedicalOrderMomentKind.CANCELLED, MedicalOrderMomentKind.EXPIRED -> OrderBannerStyle(
            bg = AutamedicaTokens.Colors.DangerSurface,
            border = AutamedicaTokens.Colors.DangerBorder,
            content = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            messageRes = R.string.prescriptions_order_not_usable_cancelled,
        )
        else -> OrderBannerStyle(
            bg = AutamedicaTokens.Colors.WarningSurface,
            border = AutamedicaTokens.Colors.WarningBorder,
            content = AutamedicaTokens.Colors.WarningContent,
            icon = Icons.Outlined.Schedule,
            messageRes = R.string.prescriptions_order_not_usable_pending,
        )
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Tag,
        color = bg,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Sm),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = content,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = stringResource(messageRes),
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.SemiBold,
                color = content,
            )
        }
    }
}

private data class OrderBannerStyle(
    val bg: Color,
    val border: Color,
    val content: Color,
    val icon: ImageVector,
    val messageRes: Int,
)

@Composable
private fun MedicalOrderStatusBadge(moment: MedicalOrderMoment) {
    val (bg, border, fg, icon, labelRes) = when (moment.kind) {
        MedicalOrderMomentKind.ISSUED_ACTIVE -> OrderBannerStyle(
            bg = AutamedicaTokens.Colors.SuccessSurface,
            border = AutamedicaTokens.Colors.SuccessBorder,
            content = AutamedicaTokens.Colors.SuccessText,
            icon = Icons.Rounded.CheckCircle,
            messageRes = R.string.docs_order_status_issued,
        )
        MedicalOrderMomentKind.CANCELLED -> OrderBannerStyle(
            bg = AutamedicaTokens.Colors.DangerSurface,
            border = AutamedicaTokens.Colors.DangerBorder,
            content = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            messageRes = R.string.docs_order_status_cancelled,
        )
        MedicalOrderMomentKind.EXPIRED -> OrderBannerStyle(
            bg = AutamedicaTokens.Colors.DangerSurface,
            border = AutamedicaTokens.Colors.DangerBorder,
            content = AutamedicaTokens.Colors.DangerText,
            icon = Icons.Outlined.Block,
            messageRes = R.string.prescriptions_order_status_expired,
        )
        MedicalOrderMomentKind.PENDING -> OrderBannerStyle(
            bg = AutamedicaTokens.Colors.WarningSurface,
            border = AutamedicaTokens.Colors.WarningBorder,
            content = AutamedicaTokens.Colors.WarningContent,
            icon = Icons.Outlined.Schedule,
            messageRes = R.string.docs_order_status_pending,
        )
    }

    val label = stringResource(labelRes)
    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = bg,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, border),
        modifier = Modifier.semantics { stateDescription = label },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = fg,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = label,
                style = AutamedicaTokens.Typography.Caption,
                fontWeight = FontWeight.Bold,
                color = fg,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MedicalOrderDetailBottomSheet(
    order: MedicalOrder,
    onDismiss: () -> Unit,
    onOpenPdf: (MedicalOrder) -> Unit,
    onCopyCuir: (cuir: String) -> Unit,
    onRequestConsultation: () -> Unit = {},
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val moment = remember(order) { PatientDocumentMomentPolicy.resolveOrder(order) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = AutamedicaTokens.Colors.Surface,
        shape = RoundedCornerShape(
            topStart = AutamedicaTokens.Radius.Sheet,
            topEnd = AutamedicaTokens.Radius.Sheet,
        ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = AutamedicaTokens.Spacing.Lg)
                .padding(bottom = AutamedicaTokens.Spacing.Lg),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = order.studyType.localizedTitle(),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    modifier = Modifier
                        .weight(1f)
                        .semantics { heading() },
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                MedicalOrderStatusBadge(moment = moment)
            }

            if (!moment.isUsable) {
                OrderNotUsableBanner(moment = moment)
            }

            if (order.practices.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Text(
                        text = stringResource(R.string.docs_order_practices_label),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.semantics { heading() },
                    )
                    order.practices.forEach { practice ->
                        val codePart = practice.code?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""
                        Text(
                            text = "• ${practice.name}$codePart",
                            style = AutamedicaTokens.Typography.Body,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                }
            }

            order.diagnosis?.takeIf { it.isNotBlank() }?.let { diag ->
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = stringResource(R.string.docs_order_diagnosis_label),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = diag,
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                }
            }

            order.notes?.takeIf { it.isNotBlank() }?.let { notes ->
                Text(
                    text = notes,
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }

            HorizontalDivider(color = AutamedicaTokens.Colors.Border)

            Text(
                text = "${order.doctorName ?: stringResource(R.string.prescriptions_default_doctor)}${order.doctorLicense?.let { " · $it" } ?: ""} · ${formatOrderDate(order.createdAt)}",
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextSecondary,
            )

            if (moment.canCopyCode) {
                order.cuir?.takeIf { it.isNotBlank() }?.let { cuir ->
                    Surface(
                        shape = AutamedicaTokens.Shapes.Card,
                        color = AutamedicaTokens.Colors.SurfaceSubtle,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderHairline,
                            AutamedicaTokens.Colors.Border,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = stringResource(R.string.prescriptions_order_code_label),
                                    style = AutamedicaTokens.Typography.Caption,
                                    color = AutamedicaTokens.Colors.TextMuted,
                                )
                                Text(
                                    text = cuir,
                                    style = AutamedicaTokens.Typography.BodyStrong,
                                    fontFamily = FontFamily.Monospace,
                                    color = AutamedicaTokens.Colors.TextPrimary,
                                )
                            }
                            IconButton(
                                onClick = { onCopyCuir(cuir) },
                                modifier = Modifier.minimumInteractiveComponentSize(),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.ContentCopy,
                                    contentDescription = stringResource(R.string.prescriptions_copy),
                                    tint = AutamedicaTokens.Colors.RxText,
                                    modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                                )
                            }
                        }
                    }
                }
            }

            if (moment.canPresentQr) {
                order.qrCodeContent?.takeIf { it.isNotBlank() }?.let { qr ->
                    Box(
                        modifier = Modifier.fillMaxWidth(),
                        contentAlignment = Alignment.Center,
                    ) {
                        QrCodeView(content = qr, size = 160.dp)
                    }
                }
            }

            if (moment.canDownloadPdf) {
                Button(
                    onClick = { onOpenPdf(order) },
                    shape = AutamedicaTokens.Shapes.Pill,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = OrderSkyPrimary,
                        contentColor = OrderOnSkyPrimary,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.PictureAsPdf,
                        contentDescription = null,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.docs_order_download_pdf),
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            } else if (moment.canRequestNewConsultation) {
                OutlinedButton(
                    onClick = {
                        onDismiss()
                        onRequestConsultation()
                    },
                    shape = AutamedicaTokens.Shapes.Pill,
                    border = BorderStroke(
                        AutamedicaTokens.Sizing.BorderHairline,
                        AutamedicaTokens.Colors.BorderInteractive,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CalendarMonth,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                    Text(
                        text = stringResource(R.string.prescriptions_action_request_new),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                }
            }
        }
    }
}

@Composable
private fun StudyType.localizedTitle(): String = when (this) {
    StudyType.LABORATORY -> stringResource(R.string.docs_study_type_lab)
    StudyType.IMAGING -> stringResource(R.string.docs_study_type_imaging)
    StudyType.CARDIOLOGY -> stringResource(R.string.docs_study_type_cardiology)
    StudyType.OTHER -> stringResource(R.string.docs_study_type_other)
}

@Composable
private fun formatOrderDate(dateStr: String?): String {
    val locale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0]
    if (dateStr.isNullOrBlank()) return ""
    return runCatching {
        val localDate = try {
            Instant.parse(dateStr).atZone(ZoneId.systemDefault()).toLocalDate()
        } catch (_: Exception) {
            try {
                OffsetDateTime.parse(dateStr).toLocalDate()
            } catch (_: Exception) {
                LocalDate.parse(dateStr.take(10))
            }
        }
        localDate.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))
    }.getOrDefault(dateStr.take(10))
}
