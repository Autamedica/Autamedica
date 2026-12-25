package com.autamedica.android.presentation.doctors.vademecum

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuCard
import com.autamedica.android.presentation.common.AuCardTone
import com.autamedica.android.presentation.common.SeverityBadge
import com.autamedica.android.presentation.common.SeverityBadgeLevel
import com.autamedica.android.presentation.theme.AutamedicaTokens

/**
 * Findable doctor entry point to the Clinical Vademecum Peer Validator (#1291).
 * Uses violet semantic identity for clinical verification/orders alongside sky-blue CTA
 * on a pure white surface (zero cyan/navy/amber, never all-blue).
 * Pending badge is shown ONLY when [pendingCount] is returned by the RPC (never invented).
 */
@Composable
fun VademecumValidatorEntryCard(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    pendingCount: Int? = null,
) {
    val entryCd = stringResource(R.string.vademecum_validator_entry_cd)
    AuCard(
        modifier = modifier.semantics { contentDescription = entryCd },
        tone = AuCardTone.DEFAULT,
        shape = AutamedicaTokens.Shapes.Dialog,
        borderColor = AutamedicaTokens.Colors.OrdersBorder,
        contentPadding = PaddingValues(AutamedicaTokens.Spacing.Md),
        onClick = onClick,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(AutamedicaTokens.Shapes.Card)
                    .background(AutamedicaTokens.Colors.OrdersSurface),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Verified,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.OrdersVivid,
                    modifier = Modifier.size(22.dp),
                )
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                ) {
                    Text(
                        text = stringResource(R.string.vademecum_validator_entry_title),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (pendingCount != null && pendingCount > 0) {
                        SeverityBadge(
                            label = stringResource(R.string.vademecum_validator_entry_pending_badge, pendingCount),
                            level = SeverityBadgeLevel.VIOLET,
                            icon = null,
                        )
                    }
                }
                Text(
                    text = stringResource(R.string.vademecum_validator_entry_subtitle),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Surface(
                shape = AutamedicaTokens.Shapes.Pill,
                color = AutamedicaTokens.Colors.RxSurface,
                border = BorderStroke(
                    AutamedicaTokens.Sizing.BorderHairline,
                    AutamedicaTokens.Colors.RxBorder,
                ),
            ) {
                Row(
                    modifier = Modifier.padding(
                        horizontal = AutamedicaTokens.Spacing.Sm,
                        vertical = 6.dp,
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = stringResource(R.string.vademecum_validator_entry_cta),
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.RxText,
                        maxLines = 1,
                    )
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.RxText,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }
        }
    }
}
