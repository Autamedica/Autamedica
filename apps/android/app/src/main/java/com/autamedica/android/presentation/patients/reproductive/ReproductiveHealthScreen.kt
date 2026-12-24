package com.autamedica.android.presentation.patients.reproductive

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.viewmodel.compose.viewModel
import com.autamedica.android.R
import com.autamedica.android.presentation.common.AuPrimaryAction
import com.autamedica.android.presentation.theme.AutamedicaTokens

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReproductiveHealthScreen(
    onBack: () -> Unit,
    viewModel: ReproductiveHealthViewModel = viewModel(),
) {
    val state by viewModel.state.collectAsState()

    Scaffold(
        containerColor = AutamedicaTokens.Colors.Background,
        topBar = {
            Column {
                TopAppBar(
                    title = {
                        Text(
                            text = stringResource(R.string.reproductive_screen_title),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = onBack) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = stringResource(R.string.reproductive_back_cd),
                                tint = AutamedicaTokens.Colors.TextPrimary,
                                modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
                            )
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = AutamedicaTokens.Colors.Surface,
                    ),
                )
                HorizontalDivider(
                    thickness = AutamedicaTokens.Sizing.BorderHairline,
                    color = AutamedicaTokens.Colors.Border,
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState()),
        ) {
            HeaderSection(
                onRequestConsultation = { viewModel.setShowUrgentContact(true) },
            )

            UrgentAlertSection(
                onRequestConsultation = { viewModel.setShowUrgentContact(true) },
            )

            ScrollableTabRow(
                selectedTabIndex = state.activeTab.ordinal,
                edgePadding = AutamedicaTokens.Spacing.Md,
                containerColor = AutamedicaTokens.Colors.Surface,
                contentColor = AutamedicaTokens.Colors.SkyAction,
            ) {
                ReproductiveTab.entries.forEach { tab ->
                    val tabLabel = when (tab) {
                        ReproductiveTab.OVERVIEW -> stringResource(R.string.reproductive_tab_overview)
                        ReproductiveTab.RIGHTS -> stringResource(R.string.reproductive_tab_rights)
                        ReproductiveTab.PROCEDURES -> stringResource(R.string.reproductive_tab_procedures)
                        ReproductiveTab.DOCTORS -> stringResource(R.string.reproductive_tab_doctors)
                        ReproductiveTab.SUPPORT -> stringResource(R.string.reproductive_tab_support)
                    }
                    Tab(
                        selected = state.activeTab == tab,
                        onClick = { viewModel.setTab(tab) },
                        selectedContentColor = AutamedicaTokens.Colors.SkyAction,
                        unselectedContentColor = AutamedicaTokens.Colors.TextMuted,
                        text = {
                            Text(
                                text = tabLabel,
                                style = AutamedicaTokens.Typography.BodyStrong,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis,
                            )
                        },
                    )
                }
            }

            TabContent(activeTab = state.activeTab)
        }
    }

    if (state.showUrgentContact) {
        UrgentContactDialog(
            onDismiss = { viewModel.setShowUrgentContact(false) },
        )
    }
}

@Composable
private fun HeaderSection(onRequestConsultation: () -> Unit) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(AutamedicaTokens.Spacing.Md),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.RxSurface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.RxBorder,
        ),
    ) {
        Column(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
            Text(
                text = stringResource(R.string.reproductive_header_title),
                style = AutamedicaTokens.Typography.Title,
                color = AutamedicaTokens.Colors.TextPrimary,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Text(
                text = stringResource(R.string.reproductive_header_desc),
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Md))
            AuPrimaryAction(
                text = stringResource(R.string.reproductive_header_action_btn),
                onClick = onRequestConsultation,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun UrgentAlertSection(onRequestConsultation: () -> Unit) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(
                horizontal = AutamedicaTokens.Spacing.Md,
                vertical = AutamedicaTokens.Spacing.Xs,
            ),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.DangerSurface,
        border = BorderStroke(
            AutamedicaTokens.Sizing.BorderHairline,
            AutamedicaTokens.Colors.DangerBorder,
        ),
    ) {
        Row(
            modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                imageVector = Icons.Rounded.Warning,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.DangerText,
                modifier = Modifier.size(AutamedicaTokens.Sizing.IconNav),
            )
            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.reproductive_urgent_title),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    color = AutamedicaTokens.Colors.DangerText,
                )
                Text(
                    text = stringResource(R.string.reproductive_urgent_desc),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
            }
            TextButton(
                onClick = onRequestConsultation,
                colors = ButtonDefaults.textButtonColors(
                    contentColor = AutamedicaTokens.Colors.DangerText,
                ),
                modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
            ) {
                Text(
                    text = stringResource(R.string.reproductive_urgent_contact_btn),
                    style = AutamedicaTokens.Typography.BodyStrong,
                )
            }
        }
    }
}

@Composable
private fun TabContent(activeTab: ReproductiveTab) {
    Box(modifier = Modifier.padding(AutamedicaTokens.Spacing.Md)) {
        val contentText = when (activeTab) {
            ReproductiveTab.OVERVIEW -> stringResource(R.string.reproductive_tab_overview_content)
            ReproductiveTab.RIGHTS -> stringResource(R.string.reproductive_tab_rights_content)
            ReproductiveTab.PROCEDURES -> stringResource(R.string.reproductive_tab_procedures_content)
            ReproductiveTab.DOCTORS -> stringResource(R.string.reproductive_tab_doctors_content)
            ReproductiveTab.SUPPORT -> stringResource(R.string.reproductive_tab_support_content)
        }
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = AutamedicaTokens.Shapes.Dialog,
            color = AutamedicaTokens.Colors.Surface,
            border = BorderStroke(
                AutamedicaTokens.Sizing.BorderHairline,
                AutamedicaTokens.Colors.Border,
            ),
        ) {
            Text(
                text = contentText,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
            )
        }
    }
}

@Composable
private fun UrgentContactDialog(onDismiss: () -> Unit) {
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = AutamedicaTokens.Shapes.Dialog,
            color = AutamedicaTokens.Colors.Surface,
            border = BorderStroke(
                AutamedicaTokens.Sizing.BorderHairline,
                AutamedicaTokens.Colors.Border,
            ),
            shadowElevation = AutamedicaTokens.Elevation.Modal,
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Md),
        ) {
            Column(
                modifier = Modifier.padding(AutamedicaTokens.Spacing.Lg),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Warning,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.DangerText,
                    modifier = Modifier.size(AutamedicaTokens.Spacing.Xl),
                )
                Text(
                    text = stringResource(R.string.reproductive_dialog_connecting),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    textAlign = TextAlign.Center,
                )
                Text(
                    text = stringResource(R.string.reproductive_dialog_connecting_desc),
                    style = AutamedicaTokens.Typography.Body,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    textAlign = TextAlign.Center,
                )
                Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
                TextButton(
                    onClick = onDismiss,
                    colors = ButtonDefaults.textButtonColors(
                        contentColor = AutamedicaTokens.Colors.SkyAction,
                    ),
                    modifier = Modifier.heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget),
                ) {
                    Text(
                        text = stringResource(R.string.reproductive_dialog_cancel_btn),
                        style = AutamedicaTokens.Typography.BodyStrong,
                    )
                }
            }
        }
    }
}
