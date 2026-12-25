package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.res.stringResource
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AutamedicaTokens

data class ChecklistItem(
    val id: Int,
    val label: String,
    val isCompleted: Boolean,
    val onClick: () -> Unit,
)

@Composable
fun OnboardingChecklistSection(
    items: List<ChecklistItem>,
    modifier: Modifier = Modifier,
) {
    val pendingItems = items.filter { !it.isCompleted }
    if (pendingItems.isEmpty()) return

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
            Text(
                text = stringResource(R.string.ui_onboarding_title),
                style = MaterialTheme.typography.titleMedium,
                color = AutamedicaTokens.Colors.TextPrimary,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = stringResource(R.string.ui_onboarding_subtitle),
                style = MaterialTheme.typography.bodySmall,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
        }

        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
            pendingItems.take(4).forEach { item ->
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .sizeIn(minHeight = AutamedicaTokens.Sizing.MinTouchTarget)
                        .clip(AutamedicaTokens.Shapes.Dialog)
                        .clickable(
                            onClickLabel = stringResource(R.string.ui_onboarding_complete_item_cd, item.label),
                            onClick = item.onClick,
                        ),
                    shape = AutamedicaTokens.Shapes.Dialog,
                    color = AutamedicaTokens.Colors.Surface,
                    border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
                    shadowElevation = AutamedicaTokens.Elevation.Subtle,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f),
                        ) {
                            Surface(
                                modifier = Modifier.size(24.dp),
                                shape = CircleShape,
                                color = if (item.isCompleted) AutamedicaTokens.Colors.Success else Color.Transparent,
                                border = if (item.isCompleted) null else BorderStroke(2.dp, AutamedicaTokens.Colors.BorderStrong),
                            ) {
                                if (item.isCompleted) {
                                    Icon(
                                        imageVector = Icons.Rounded.Check,
                                        contentDescription = stringResource(R.string.ui_onboarding_completed_cd),
                                        tint = AutamedicaTokens.Colors.OnSuccess,
                                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Xxs),
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))

                            Text(
                                text = item.label,
                                style = MaterialTheme.typography.bodyMedium,
                                color = AutamedicaTokens.Colors.TextPrimary,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }

                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextMuted,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }
            }
        }
    }
}
