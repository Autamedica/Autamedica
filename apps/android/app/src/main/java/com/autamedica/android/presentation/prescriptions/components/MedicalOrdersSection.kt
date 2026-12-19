package com.autamedica.android.presentation.prescriptions.components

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
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.QrCode
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.domain.model.MedicalOrder
import com.autamedica.android.domain.model.StudyType
import com.autamedica.android.presentation.doctors.common.VividFunctionIconBadge
import com.autamedica.android.presentation.prescriptions.isConfirmedOrder
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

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
    when {
        isLoading && orders.isEmpty() -> {
            Box(modifier = modifier, contentAlignment = Alignment.Center) {
                CircularProgressIndicator(
                    color = AutamedicaTokens.Colors.OrdersVivid,
                    strokeWidth = 2.5.dp,
                )
            }
        }

        error != null && orders.isEmpty() -> {
            Box(
                modifier = modifier.padding(AutamedicaTokens.Spacing.Lg),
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
                    )
                    Button(
                        onClick = onRetry,
                        shape = AutamedicaTokens.Shapes.Pill,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutamedicaTokens.Colors.BrandCeleste,
                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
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

        orders.isEmpty() -> {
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
                        containerColor = AutamedicaTokens.Colors.OrdersVivid,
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
                            containerColor = AutamedicaTokens.Colors.BrandCeleste,
                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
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
                    horizontal = AutamedicaTokens.Spacing.Md,
                    vertical = AutamedicaTokens.Spacing.Xs,
                ),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                items(orders, key = { it.id }) { order ->
                    MedicalOrderCard(
                        order = order,
                        onClick = { onSelectOrder(order) },
                        onOpenPdf = onOpenPdf,
                    )
                }
            }
        }
    }
}

@Composable
private fun MedicalOrderCard(
    order: MedicalOrder,
    onClick: () -> Unit,
    onOpenPdf: (MedicalOrder) -> Unit,
) {
    val canDownloadPdf = order.isConfirmedOrder()
    val practicesSummary = order.practices
        .mapNotNull { it.name.takeIf(String::isNotBlank) }
        .joinToString(" · ")
    val formattedDate = formatOrderDate(order.createdAt)
    val codeLabel = stringResource(R.string.prescriptions_order_code_label)

    Surface(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.OrdersBorder,
        ),
    ) {
        Column(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = order.studyType.localizedTitle(),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                MedicalOrderStatusBadge(order = order)
            }

            if (practicesSummary.isNotBlank()) {
                Text(
                    text = practicesSummary,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            } else if (!order.diagnosis.isNullOrBlank()) {
                Text(
                    text = order.diagnosis,
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Text(
                text = "${order.doctorName ?: stringResource(R.string.prescriptions_default_doctor)} · $formattedDate",
                style = AutamedicaTokens.Typography.Caption,
                color = AutamedicaTokens.Colors.TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )

            Surface(
                shape = AutamedicaTokens.Shapes.Tag,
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
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.QrCode,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.OrdersVivid,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = order.cuir?.takeIf { it.isNotBlank() }?.let { "$codeLabel · ${it.takeLast(8)}" }
                                ?: stringResource(R.string.docs_order_view_detail),
                            style = AutamedicaTokens.Typography.Caption,
                            fontFamily = if (!order.cuir.isNullOrBlank()) FontFamily.Monospace else FontFamily.Default,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    if (canDownloadPdf) {
                        Surface(
                            shape = AutamedicaTokens.Shapes.Tag,
                            color = AutamedicaTokens.Colors.OrdersSurface,
                            border = BorderStroke(
                                AutamedicaTokens.Sizing.BorderHairline,
                                AutamedicaTokens.Colors.OrdersBorder,
                            ),
                            modifier = Modifier
                                .clip(AutamedicaTokens.Shapes.Tag)
                                .clickable { onOpenPdf(order) },
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.PictureAsPdf,
                                    contentDescription = stringResource(R.string.prescriptions_download_pdf_cd),
                                    tint = AutamedicaTokens.Colors.OrdersText,
                                    modifier = Modifier.size(14.dp),
                                )
                                Text(
                                    text = stringResource(R.string.prescriptions_pdf_badge),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Bold,
                                    color = AutamedicaTokens.Colors.OrdersText,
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
private fun MedicalOrderStatusBadge(order: MedicalOrder) {
    val normalized = order.status.lowercase()
    val (bg, fg, labelRes) = when {
        order.isConfirmedOrder() -> Triple(
            AutamedicaTokens.Colors.CertificateTint,
            AutamedicaTokens.Colors.CertificateText,
            R.string.docs_order_status_issued,
        )
        normalized in setOf("cancelled", "canceled", "anulada", "revoked") -> Triple(
            AutamedicaTokens.Colors.DangerTint,
            AutamedicaTokens.Colors.DangerText,
            R.string.docs_order_status_cancelled,
        )
        else -> Triple(
            AutamedicaTokens.Colors.OrdersSurface,
            AutamedicaTokens.Colors.OrdersText,
            R.string.docs_order_status_pending,
        )
    }

    Surface(
        shape = AutamedicaTokens.Shapes.Pill,
        color = bg,
    ) {
        Text(
            text = stringResource(labelRes),
            style = AutamedicaTokens.Typography.Caption,
            fontWeight = FontWeight.Bold,
            color = fg,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 3.dp),
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MedicalOrderDetailBottomSheet(
    order: MedicalOrder,
    onDismiss: () -> Unit,
    onOpenPdf: (MedicalOrder) -> Unit,
    onCopyCuir: (cuir: String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val canDownloadPdf = order.isConfirmedOrder()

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
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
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
                    modifier = Modifier.weight(1f),
                )
                MedicalOrderStatusBadge(order = order)
            }

            if (order.practices.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = stringResource(R.string.docs_order_practices_label),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                        fontWeight = FontWeight.SemiBold,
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
                            .padding(horizontal = 12.dp, vertical = 8.dp),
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
                                tint = AutamedicaTokens.Colors.OrdersVivid,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                        }
                    }
                }
            }

            order.qrCodeContent?.takeIf { it.isNotBlank() }?.let { qr ->
                Box(
                    modifier = Modifier.fillMaxWidth(),
                    contentAlignment = Alignment.Center,
                ) {
                    QrCodeView(content = qr, size = 160.dp)
                }
            }

            if (canDownloadPdf) {
                Button(
                    onClick = { onOpenPdf(order) },
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AutamedicaTokens.Colors.OrdersVivid,
                        contentColor = Color.White,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 50.dp),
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
        val instant = runCatching { Instant.parse(dateStr) }.getOrNull()
            ?: OffsetDateTime.parse(dateStr).toInstant()
        val localDate = instant.atZone(ZoneId.systemDefault()).toLocalDate()
        localDate.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))
    }.getOrDefault(dateStr.take(10))
}
