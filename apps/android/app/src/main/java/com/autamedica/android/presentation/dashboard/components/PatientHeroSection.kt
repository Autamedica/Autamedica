package com.autamedica.android.presentation.dashboard.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AutamedicaTokens
import java.util.Calendar

@Composable
fun PatientHeroSection(
    userName: String,
    subscriptionTier: String,
    benefitBalanceCredits: Int,
    onBookConsultation: () -> Unit,
    onOpenReserveDetails: () -> Unit,
    onPharmacyExpressClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val defaultPatientName = stringResource(R.string.role_label_patient)
    val firstName = userName.trim().split(Regex("\\s+")).firstOrNull()?.ifBlank { defaultPatientName } ?: defaultPatientName
    val greeting = stringResource(
        when (Calendar.getInstance().get(Calendar.HOUR_OF_DAY)) {
            in 0..11 -> R.string.greeting_morning
            in 12..18 -> R.string.greeting_afternoon
            else -> R.string.greeting_evening
        },
    )

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(AutamedicaTokens.Sizing.BorderHairline, AutamedicaTokens.Colors.Border),
        shadowElevation = 0.dp,
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(128.dp)
                    .clip(
                        RoundedCornerShape(
                            topStart = AutamedicaTokens.Radius.Lg,
                            topEnd = AutamedicaTokens.Radius.Lg,
                        ),
                    ),
            ) {
                Image(
                    painter = painterResource(R.drawable.hero_patient_bg),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(AutamedicaTokens.Spacing.Md),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs)) {
                    Text(
                        text = greeting,
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.RxText,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = stringResource(R.string.hero_health_on_track, firstName),
                        style = AutamedicaTokens.Typography.Title,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = stringResource(R.string.patient_home_value_prop_subtitle),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        maxLines = AutamedicaTokens.Sizing.MaxPrimaryInfoLines,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
                    Button(
                        onClick = onPharmacyExpressClick,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp),
                        shape = AutamedicaTokens.Shapes.Pill,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutamedicaTokens.Colors.BrandCeleste,
                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                        ),
                        contentPadding = PaddingValues(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Sm,
                        ),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = stringResource(R.string.patient_home_primary_cta),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                                contentDescription = null,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                            )
                        }
                    }

                    OutlinedButton(
                        onClick = onBookConsultation,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = AutamedicaTokens.Sizing.ButtonHeight),
                        shape = AutamedicaTokens.Shapes.Pill,
                        border = BorderStroke(
                            AutamedicaTokens.Sizing.BorderInteractive,
                            AutamedicaTokens.Colors.BorderInteractive,
                        ),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = AutamedicaTokens.Colors.TextPrimary,
                            containerColor = AutamedicaTokens.Colors.Surface,
                        ),
                        contentPadding = PaddingValues(
                            horizontal = AutamedicaTokens.Spacing.Md,
                            vertical = AutamedicaTokens.Spacing.Sm,
                        ),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.CalendarMonth,
                            contentDescription = null,
                            modifier = Modifier.size(AutamedicaTokens.Sizing.IconInline),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.patient_home_secondary_cta),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}
