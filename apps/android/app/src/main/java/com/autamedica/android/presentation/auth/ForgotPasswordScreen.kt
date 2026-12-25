package com.autamedica.android.presentation.auth

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.rounded.Email
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.R
import com.autamedica.android.presentation.theme.AutamedicaTokens

@Composable
fun ForgotPasswordScreen(
    onNavigateBack: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: ForgotPasswordViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val focusManager = LocalFocusManager.current
    val scrollState = rememberScrollState()

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background)
            .safeDrawingPadding()
            .imePadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(scrollState)
                .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Md),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            // ── AutaMedica Branding ──
            AutamedicaHeader()

            // ── Heading ──
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
            ) {
                Text(
                    text = stringResource(R.string.forgot_password_title),
                    style = AutamedicaTokens.Typography.Title,
                    color = AutamedicaTokens.Colors.TextPrimary,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                    letterSpacing = (-0.5).sp,
                )
                Text(
                    text = stringResource(R.string.forgot_password_subtitle),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                    textAlign = TextAlign.Center,
                )
            }

            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = AutamedicaTokens.Shapes.Dialog,
                color = AutamedicaTokens.Colors.Surface,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(AutamedicaTokens.Spacing.Md),
                    verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                ) {

                    val textFieldColors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                        unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                        focusedContainerColor = AutamedicaTokens.Colors.Background,
                        unfocusedContainerColor = AutamedicaTokens.Colors.Background,
                        focusedBorderColor = AutamedicaTokens.Colors.SkyAction,
                        unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                        focusedLabelColor = AutamedicaTokens.Colors.SkyAction,
                        unfocusedLabelColor = AutamedicaTokens.Colors.TextMuted,
                        cursorColor = AutamedicaTokens.Colors.SkyAction,
                    )

                    OutlinedTextField(
                        value = uiState.email,
                        onValueChange = viewModel::onEmailChange,
                        label = { Text(stringResource(R.string.login_email_label)) },
                        leadingIcon = {
                            Icon(
                                Icons.Rounded.Email,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextMuted,
                            )
                        },
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Email,
                            imeAction = ImeAction.Done,
                        ),
                        keyboardActions = KeyboardActions(
                            onDone = {
                                focusManager.clearFocus()
                                viewModel.onSubmit()
                            },
                        ),
                        singleLine = true,
                        enabled = !uiState.isLoading,
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = textFieldColors,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    val displayedError = uiState.errorResId?.let { stringResource(it) } ?: uiState.error
                    AnimatedVisibility(
                        visible = displayedError != null,
                        enter = fadeIn() + slideInVertically(),
                    ) {
                        displayedError?.let { error ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(AutamedicaTokens.Shapes.Card)
                                    .background(AutamedicaTokens.Colors.DangerSurface)
                                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Warning,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.Danger,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = error,
                                    color = AutamedicaTokens.Colors.Danger,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                    }

                    val displayedSuccess = uiState.successMessageResId?.let { stringResource(it) } ?: uiState.successMessage
                    AnimatedVisibility(
                        visible = displayedSuccess != null,
                        enter = fadeIn() + slideInVertically(),
                    ) {
                        displayedSuccess?.let { success ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(AutamedicaTokens.Shapes.Card)
                                    .background(AutamedicaTokens.Colors.SuccessSurface)
                                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.CheckCircle,
                                    contentDescription = null,
                                    tint = AutamedicaTokens.Colors.Success,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                                Text(
                                    text = success,
                                    color = AutamedicaTokens.Colors.Success,
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                    }

                    Button(
                        onClick = {
                            focusManager.clearFocus()
                            viewModel.onSubmit()
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(AutamedicaTokens.Sizing.ButtonHeight),
                        enabled = uiState.email.isNotBlank() && !uiState.isLoading,
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AutamedicaTokens.Colors.BrandCeleste,
                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                            disabledContainerColor = AutamedicaTokens.Colors.SurfaceSubtle,
                            disabledContentColor = AutamedicaTokens.Colors.TextMuted,
                        ),
                    ) {
                        if (uiState.isLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                color = AutamedicaTokens.Colors.Background,
                                strokeWidth = 2.dp,
                            )
                        } else {
                            Text(
                                text = stringResource(R.string.forgot_password_button_submit),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }

                    OutlinedButton(
                        onClick = onNavigateBack,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(AutamedicaTokens.Sizing.ButtonHeight),
                        shape = AutamedicaTokens.Shapes.Card,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = AutamedicaTokens.Colors.Background,
                            contentColor = AutamedicaTokens.Colors.TextPrimary,
                        ),
                    ) {
                        Text(
                            text = stringResource(R.string.forgot_password_back_to_login),
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }

            // ── Security & Privacy Legend ──
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = AutamedicaTokens.Spacing.Xxs, bottom = AutamedicaTokens.Spacing.Sm),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Lock,
                    contentDescription = null,
                    tint = AutamedicaTokens.Colors.TextMuted,
                    modifier = Modifier.size(13.dp),
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                Text(
                    text = stringResource(R.string.auth_encrypted_connection),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

/**
 * Encabezado con el isotipo oficial de AutaMedica:
 * Contenedor squircle (96x96dp) en celeste AutaMedica (AutamedicaTokens.Colors.BrandCeleste)
 * con borde hairline neutro.
 */
@Composable
private fun AutamedicaHeader() {
    Surface(
        modifier = Modifier.size(96.dp),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.BrandCeleste,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        shadowElevation = 8.dp,
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.fillMaxSize(),
        ) {
            Image(
                painter = painterResource(id = R.drawable.logo_autamedica),
                contentDescription = stringResource(R.string.app_name),
                modifier = Modifier
                    .size(76.dp)
                    .clip(AutamedicaTokens.Shapes.Dialog),
                contentScale = ContentScale.Fit,
            )
        }
    }
}
