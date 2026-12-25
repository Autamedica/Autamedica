package com.autamedica.android.presentation.auth

import android.app.Activity
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material.icons.rounded.Email
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.BuildConfig
import com.autamedica.android.R
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
fun LoginScreen(
    onLoginSuccess: () -> Unit,
    onNavigateToRegister: (UserRole) -> Unit,
    onNavigateToForgotPassword: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: LoginViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val focusManager = LocalFocusManager.current
    val context = LocalContext.current
    val uriHandler = LocalUriHandler.current
    val coroutineScope = rememberCoroutineScope()
    var passwordVisible by remember { mutableStateOf(false) }

    LaunchedEffect(uiState.loggedInUser) {
        if (uiState.loggedInUser != null) {
            onLoginSuccess()
        }
    }

    val launchGoogleSignIn: () -> Unit = remember(context) {
        {
            coroutineScope.launch {
                val activity = context as? Activity ?: return@launch
                viewModel.setGoogleLoading(true)
                try {
                    val idToken = GoogleSignInRequestFactory.requestGoogleIdToken(
                        activity = activity,
                        serverClientId = BuildConfig.GOOGLE_WEB_CLIENT_ID,
                    )
                    viewModel.onGoogleSignIn(idToken)
                } catch (e: CancellationException) {
                    viewModel.setGoogleLoading(false)
                    throw e
                } catch (e: Exception) {
                    viewModel.onGoogleSignInError(e)
                }
            }
        }
    }

    if (uiState.isCheckingSession) {
        WelcomeLoadingState(modifier = modifier)
        return
    }

    val scrollState = rememberScrollState()
    val activeColor = AutamedicaTokens.Colors.SkyAction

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

            // ── Role Segmented Selector (Matching Web Tabs) ──
            RoleSegmentedPicker(
                selectedRole = uiState.selectedRole,
                onRoleSelected = viewModel::onRoleChange,
            )

            // ── Role Heading ──
            RoleHeading(
                selectedRole = uiState.selectedRole,
            )

            // ── Main Login Form Card ──
            LoginFormCard(
                uiState = uiState,
                activeColor = activeColor,
                passwordVisible = passwordVisible,
                onPasswordVisibilityToggle = { passwordVisible = !passwordVisible },
                onGoogleSignIn = launchGoogleSignIn,
                onEmailChange = viewModel::onEmailChange,
                onPasswordChange = viewModel::onPasswordChange,
                onForgotPasswordClick = {
                    onNavigateToForgotPassword()
                },
                onSubmit = {
                    focusManager.clearFocus()
                    viewModel.onLogin()
                },
            )

            // ── Register Link (Matching Web Footer) ──
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = AutamedicaTokens.Spacing.Xxs),
            ) {
                Text(
                    text = stringResource(R.string.auth_no_account) + " ",
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
                Text(
                    text = stringResource(R.string.auth_register_now),
                    style = AutamedicaTokens.Typography.Caption,
                    color = activeColor,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clickable {
                            onNavigateToRegister(uiState.selectedRole)
                        }
                        .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                        .wrapContentHeight(Alignment.CenterVertically),
                )
            }
        }
    }
}

/**
 * Encabezado con el isotipo oficial de AutaMedica:
 * Contenedor squircle (96x96dp) en celeste AutaMedica (AutamedicaTokens.Colors.BrandCeleste).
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
                contentDescription = "AutaMedica",
                modifier = Modifier
                    .size(76.dp)
                    .clip(AutamedicaTokens.Shapes.Dialog),
                contentScale = ContentScale.Fit,
            )
        }
    }
}

/**
 * Título minimalista según el rol seleccionado
 */
@Composable
private fun RoleHeading(
    selectedRole: UserRole,
) {
    val title = when (selectedRole) {
        UserRole.PATIENT -> stringResource(R.string.login_title)
        UserRole.DOCTOR -> stringResource(R.string.auth_role_doctor_access)
        UserRole.PHARMACIST -> stringResource(R.string.auth_role_pharmacy_access)
        else -> stringResource(R.string.auth_role_company_access)
    }

    Text(
        text = title,
        style = AutamedicaTokens.Typography.Title,
        color = AutamedicaTokens.Colors.TextPrimary,
        fontWeight = FontWeight.Bold,
        textAlign = TextAlign.Center,
        letterSpacing = (-0.5).sp,
    )
}

/**
 * Selector segmentado de 4 portales (Paciente, Médico, Farmacia, Empresa)
 * idéntico a las pestañas de selección de rol de la web de AutaMedica.
 */
@Composable
private fun RoleSegmentedPicker(
    selectedRole: UserRole,
    onRoleSelected: (UserRole) -> Unit,
) {
    val roles = listOf(
        Triple(UserRole.PATIENT, stringResource(R.string.auth_role_patient), AutamedicaTokens.Colors.SkyAction to AutamedicaTokens.Colors.RxSurface),
        Triple(UserRole.DOCTOR, stringResource(R.string.auth_role_doctor), AutamedicaTokens.Colors.SkyAction to AutamedicaTokens.Colors.RxSurface),
        Triple(UserRole.PHARMACIST, stringResource(R.string.auth_role_pharmacy), AutamedicaTokens.Colors.SkyAction to AutamedicaTokens.Colors.RxSurface),
        Triple(UserRole.COMPANY, stringResource(R.string.auth_role_company), AutamedicaTokens.Colors.SkyAction to AutamedicaTokens.Colors.RxSurface),
    )

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.Surface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Xxs),
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
        ) {
            roles.forEach { (role, label, colorPair) ->
                val (roleColor, roleSoft) = colorPair
                val isSelected = selectedRole == role

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .weight(1f)
                        .clip(AutamedicaTokens.Shapes.Card)
                        .background(if (isSelected) roleSoft else Color.Transparent)
                        .border(
                            width = 1.dp,
                            color = if (isSelected) roleColor.copy(alpha = 0.5f) else Color.Transparent,
                            shape = AutamedicaTokens.Shapes.Card,
                        )
                        .clickable { onRoleSelected(role) }
                        .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                        .padding(vertical = AutamedicaTokens.Spacing.Sm),
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xxs),
                    ) {
                        when (role) {
                            UserRole.PATIENT -> Icon(
                                imageVector = Icons.Rounded.Person,
                                contentDescription = null,
                                tint = if (isSelected) roleColor else AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.size(18.dp),
                            )
                            UserRole.DOCTOR -> Icon(
                                imageVector = Icons.Outlined.MedicalServices,
                                contentDescription = null,
                                tint = if (isSelected) roleColor else AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.size(18.dp),
                            )
                            UserRole.PHARMACIST -> Icon(
                                painter = painterResource(id = R.drawable.ic_medical_cross_outline),
                                contentDescription = null,
                                tint = if (isSelected) roleColor else AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.size(18.dp),
                            )
                            else -> Icon(
                                painter = painterResource(id = R.drawable.ic_profile_outline),
                                contentDescription = null,
                                tint = if (isSelected) roleColor else AutamedicaTokens.Colors.TextMuted,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                        Text(
                            text = label,
                            style = AutamedicaTokens.Typography.Caption,
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                            color = if (isSelected) AutamedicaTokens.Colors.TextPrimary else AutamedicaTokens.Colors.TextMuted,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Tarjeta contenedora de autenticación con Google Sign-In, divisor,
 * campos de email/password, recuperación de clave y botón de acceso por rol.
 */
@Composable
private fun LoginFormCard(
    uiState: LoginUiState,
    activeColor: Color,
    passwordVisible: Boolean,
    onPasswordVisibilityToggle: () -> Unit,
    onGoogleSignIn: () -> Unit,
    onEmailChange: (String) -> Unit,
    onPasswordChange: (String) -> Unit,
    onForgotPasswordClick: () -> Unit,
    onSubmit: () -> Unit,
) {
    val focusManager = LocalFocusManager.current
    val buttonLabel = when (uiState.selectedRole) {
        UserRole.PATIENT, UserRole.DOCTOR -> stringResource(R.string.auth_login_action)
        else -> stringResource(R.string.auth_go_to_web)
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
            // Google Sign-In
            OutlinedButton(
                onClick = onGoogleSignIn,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(AutamedicaTokens.Sizing.ButtonHeight),
                enabled = !uiState.isLoading && !uiState.isGoogleLoading,
                shape = AutamedicaTokens.Shapes.Card,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = AutamedicaTokens.Colors.Background,
                    contentColor = AutamedicaTokens.Colors.TextPrimary,
                    disabledContainerColor = AutamedicaTokens.Colors.Background,
                    disabledContentColor = AutamedicaTokens.Colors.TextMuted,
                ),
            ) {
                if (uiState.isGoogleLoading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = AutamedicaTokens.Colors.TextSecondary,
                        strokeWidth = 2.dp,
                    )
                } else {
                    Icon(
                        painter = painterResource(id = R.drawable.ic_google),
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                        tint = Color.Unspecified,
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                    Text(
                        text = stringResource(R.string.auth_login_with_google),
                        fontWeight = FontWeight.Medium,
                        style = AutamedicaTokens.Typography.Body,
                    )
                }
            }

            // Divider
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                HorizontalDivider(modifier = Modifier.weight(1f), color = AutamedicaTokens.Colors.Border)
                Text(
                    text = stringResource(R.string.auth_or_with_email),
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextMuted,
                )
                HorizontalDivider(modifier = Modifier.weight(1f), color = AutamedicaTokens.Colors.Border)
            }

            val textFieldColors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                focusedContainerColor = AutamedicaTokens.Colors.Background,
                unfocusedContainerColor = AutamedicaTokens.Colors.Background,
                focusedBorderColor = activeColor,
                unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                focusedLabelColor = activeColor,
                unfocusedLabelColor = AutamedicaTokens.Colors.TextMuted,
                cursorColor = activeColor,
            )

            // Email field
            OutlinedTextField(
                value = uiState.email,
                onValueChange = onEmailChange,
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
                    imeAction = ImeAction.Next,
                ),
                singleLine = true,
                enabled = !uiState.isLoading && !uiState.isGoogleLoading,
                shape = AutamedicaTokens.Shapes.Card,
                colors = textFieldColors,
                modifier = Modifier.fillMaxWidth(),
            )

            // Password section with top label row matching web layout
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.login_password_label),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextSecondary,
                        fontWeight = FontWeight.Medium,
                    )
                    Text(
                        text = stringResource(R.string.auth_forgot_password),
                        style = AutamedicaTokens.Typography.Caption,
                        color = AutamedicaTokens.Colors.TextMuted,
                        modifier = Modifier
                            .clickable(onClick = onForgotPasswordClick)
                            .heightIn(min = AutamedicaTokens.Sizing.MinTouchTarget)
                            .wrapContentHeight(Alignment.CenterVertically),
                    )
                }

                OutlinedTextField(
                    value = uiState.password,
                    onValueChange = onPasswordChange,
                    leadingIcon = {
                        Icon(
                            Icons.Rounded.Lock,
                            contentDescription = null,
                            tint = AutamedicaTokens.Colors.TextMuted,
                        )
                    },
                    trailingIcon = {
                        IconButton(onClick = onPasswordVisibilityToggle) {
                            Icon(
                                if (passwordVisible) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                contentDescription = if (passwordVisible) stringResource(R.string.auth_hide_password) else stringResource(R.string.auth_show_password),
                                tint = AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                    },
                    visualTransformation = if (passwordVisible) {
                        VisualTransformation.None
                    } else {
                        PasswordVisualTransformation()
                    },
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Password,
                        imeAction = ImeAction.Done,
                    ),
                    keyboardActions = KeyboardActions(
                        onDone = {
                            focusManager.clearFocus()
                            onSubmit()
                        },
                    ),
                    singleLine = true,
                    enabled = !uiState.isLoading && !uiState.isGoogleLoading,
                    shape = AutamedicaTokens.Shapes.Card,
                    colors = textFieldColors,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            // Error banner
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
                            .border(1.dp, AutamedicaTokens.Colors.DangerBorder, AutamedicaTokens.Shapes.Card)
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

            // Submit Button
            Button(
                onClick = {
                    focusManager.clearFocus()
                    onSubmit()
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(AutamedicaTokens.Sizing.ButtonHeight),
                enabled = !uiState.isLoading && !uiState.isGoogleLoading,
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
                        color = AutamedicaTokens.Colors.OnBrandCeleste,
                        strokeWidth = 2.dp,
                    )
                } else {
                    Text(
                        text = buttonLabel,
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.Bold,
                        color = AutamedicaTokens.Colors.OnBrandCeleste,
                    )
                }
            }
        }
    }
}

/**
 * Estado de carga inicial con el logo biocerámico de AutaMedica
 */
@Composable
private fun WelcomeLoadingState(
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(AutamedicaTokens.Colors.Background)
            .safeDrawingPadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = AutamedicaTokens.Spacing.Xl),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Surface(
                modifier = Modifier.size(96.dp),
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
                color = AutamedicaTokens.Colors.BrandCeleste,
                border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                shadowElevation = 16.dp,
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.fillMaxSize(),
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.logo_autamedica),
                        contentDescription = "AutaMedica",
                        modifier = Modifier
                            .size(80.dp)
                            .clip(AutamedicaTokens.Shapes.Dialog),
                        contentScale = ContentScale.Fit,
                    )
                }
            }

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))

            Text(
                text = "AutaMedica",
                style = AutamedicaTokens.Typography.Title,
                color = AutamedicaTokens.Colors.TextPrimary,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.8).sp,
            )
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Xs))
            Text(
                text = stringResource(R.string.auth_logging_in),
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
                textAlign = TextAlign.Center,
            )

            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Lg))

            CircularProgressIndicator(
                color = AutamedicaTokens.Colors.BrandCeleste,
                strokeWidth = 2.dp,
            )
        }
    }
}
