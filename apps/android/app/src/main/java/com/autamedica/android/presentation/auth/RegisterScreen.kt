package com.autamedica.android.presentation.auth

import android.app.Activity
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Email
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.autamedica.android.BuildConfig
import com.autamedica.android.R
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.presentation.theme.AutamedicaTokens
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private val OnboardingSkyAccent = AutamedicaTokens.Colors.BrandCeleste
private val OnboardingAccentText = AutamedicaTokens.Colors.SkyAction

@Composable
fun RegisterScreen(
    initialRoleName: String = "patient",
    onNavigateToLogin: () -> Unit,
    onRegisterSuccess: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: RegisterViewModel = hiltViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val focusManager = LocalFocusManager.current
    val context = LocalContext.current
    val uriHandler = LocalUriHandler.current
    val coroutineScope = rememberCoroutineScope()

    var currentStep by rememberSaveable { mutableStateOf(OnboardingStep.ROLE) }
    var accessMode by rememberSaveable { mutableStateOf(OnboardingAccessMode.QUICK) }
    var detailsExpanded by rememberSaveable { mutableStateOf(false) }
    var passwordVisible by remember { mutableStateOf(false) }
    var confirmPasswordVisible by remember { mutableStateOf(false) }

    val stepPresentation = remember(currentStep) {
        OnboardingFlowPolicy.presentationFor(currentStep)
    }

    LaunchedEffect(initialRoleName) {
        viewModel.onRoleChange(OnboardingFlowPolicy.resolveInitialRole(initialRoleName))
    }

    LaunchedEffect(uiState.isRegistered, uiState.loggedInUser) {
        if (uiState.isRegistered && uiState.loggedInUser != null) {
            onRegisterSuccess()
        }
    }

    val scrollState = rememberScrollState()

    val launchGoogleSignIn: () -> Unit = remember(context) {
        {
            coroutineScope.launch {
                val activity = context as? Activity ?: return@launch
                try {
                    val idToken = GoogleSignInRequestFactory.requestGoogleIdToken(
                        activity = activity,
                        serverClientId = BuildConfig.GOOGLE_WEB_CLIENT_ID,
                    )
                    viewModel.onGoogleSignIn(idToken)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    viewModel.onGoogleSignInError(e)
                }
            }
        }
    }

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
                .padding(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Lg),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Lg)) {
            OnboardingTopBar(
                presentation = stepPresentation,
                showBack = stepPresentation.canGoBack && uiState.successMessage == null,
                onBack = {
                    focusManager.clearFocus()
                    currentStep = OnboardingFlowPolicy.previousStep(currentStep)
                },
            )

            if (uiState.successMessage != null) {
                OnboardingConfirmationCard(
                    message = uiState.successMessage.orEmpty(),
                    onNavigateToLogin = onNavigateToLogin,
                )
            } else {
                AnimatedContent(
                    targetState = currentStep,
                    transitionSpec = { fadeIn() togetherWith fadeOut() },
                    label = "onboarding_step",
                ) { step ->
                    when (step) {
                        OnboardingStep.ROLE -> RoleStepContent(
                            selectedRole = uiState.selectedRole,
                            detailsExpanded = detailsExpanded,
                            onRoleSelected = { role ->
                                viewModel.onRoleChange(role)
                            },
                            onToggleDetails = { detailsExpanded = !detailsExpanded },
                            onContinue = {
                                currentStep = OnboardingFlowPolicy.nextStep(currentStep)
                            },
                            onNavigateToLogin = onNavigateToLogin,
                        )

                        OnboardingStep.ACCOUNT -> AccountStepContent(
                            selectedRole = uiState.selectedRole,
                            accessMode = accessMode,
                            email = uiState.email,
                            password = uiState.password,
                            confirmPassword = uiState.confirmPassword,
                            passwordVisible = passwordVisible,
                            confirmPasswordVisible = confirmPasswordVisible,
                            acceptedTerms = uiState.acceptedTerms,
                            isLoading = uiState.isLoading,
                            isGoogleLoading = uiState.isGoogleLoading,
                            error = uiState.error,
                            onChangeRole = {
                                focusManager.clearFocus()
                                currentStep = OnboardingStep.ROLE
                            },
                            onSelectAccessMode = { mode ->
                                focusManager.clearFocus()
                                accessMode = mode
                            },
                            onEmailChange = viewModel::onEmailChange,
                            onPasswordChange = viewModel::onPasswordChange,
                            onConfirmPasswordChange = viewModel::onConfirmPasswordChange,
                            onPasswordVisibilityToggle = { passwordVisible = !passwordVisible },
                            onConfirmPasswordVisibilityToggle = {
                                confirmPasswordVisible = !confirmPasswordVisible
                            },
                            onAcceptedTermsChange = viewModel::onTermsToggle,
                            onGoogleSignIn = launchGoogleSignIn,
                            onSubmit = {
                                focusManager.clearFocus()
                                viewModel.onRegister()
                            },
                            onTermsClick = { uriHandler.openUri("https://www.autamedica.com/terms") },
                            onPrivacyClick = { uriHandler.openUri("https://www.autamedica.com/privacidad") },
                            onNavigateToLogin = onNavigateToLogin,
                        )
                    }
                }
            }
            Spacer(modifier = Modifier.height(AutamedicaTokens.Spacing.Sm))
        }
    }
}

@Composable
private fun OnboardingTopBar(
    presentation: OnboardingStepPresentation,
    showBack: Boolean,
    onBack: () -> Unit,
) {
    val progressLabel = stringResource(
        R.string.onboarding_ds_step_progress,
        presentation.stepNumber,
        presentation.totalSteps,
    )

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            if (showBack) {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                        contentDescription = stringResource(R.string.common_back),
                        tint = AutamedicaTokens.Colors.TextPrimary,
                    )
                }
            } else {
                OnboardingBrandMark()
            }

            Surface(
                shape = CircleShape,
                color = AutamedicaTokens.Colors.RxSurface,
                border = BorderStroke(1.dp, OnboardingSkyAccent.copy(alpha = 0.28f)),
                modifier = Modifier.semantics(mergeDescendants = true) {
                    stateDescription = progressLabel
                },
            ) {
                Text(
                    text = progressLabel,
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.SemiBold,
                    color = OnboardingAccentText,
                    modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xs),
                )
            }
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(CircleShape)
                .background(AutamedicaTokens.Colors.Surface)
                .semantics { stateDescription = progressLabel },
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(presentation.progressFraction)
                    .height(6.dp)
                    .clip(CircleShape)
                    .background(OnboardingSkyAccent),
            )
        }
    }
}

@Composable
private fun OnboardingBrandMark() {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
    ) {
        Surface(
            modifier = Modifier.size(44.dp),
            shape = AutamedicaTokens.Shapes.Card,
            color = AutamedicaTokens.Colors.Surface,
            border = BorderStroke(1.dp, OnboardingSkyAccent.copy(alpha = 0.30f)),
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier.fillMaxSize(),
            ) {
                Image(
                    painter = painterResource(id = R.drawable.logo_autamedica),
                    contentDescription = stringResource(R.string.app_name),
                    modifier = Modifier
                        .size(32.dp)
                        .clip(AutamedicaTokens.Shapes.Tag),
                    contentScale = ContentScale.Fit,
                )
            }
        }
        Text(
            text = stringResource(R.string.app_name),
            style = AutamedicaTokens.Typography.BodyStrong,
            fontWeight = FontWeight.Bold,
            color = AutamedicaTokens.Colors.TextPrimary,
        )
    }
}

@Composable
private fun RoleStepContent(
    selectedRole: UserRole,
    detailsExpanded: Boolean,
    onRoleSelected: (UserRole) -> Unit,
    onToggleDetails: () -> Unit,
    onContinue: () -> Unit,
    onNavigateToLogin: () -> Unit,
) {
    val selectedLabel = stringResource(R.string.onboarding_ds_state_selected)
    val notSelectedLabel = stringResource(R.string.onboarding_ds_state_not_selected)
    val expandedLabel = stringResource(R.string.onboarding_ds_state_expanded)
    val collapsedLabel = stringResource(R.string.onboarding_ds_state_collapsed)

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
            Text(
                text = stringResource(R.string.onboarding_ds_role_heading),
                style = AutamedicaTokens.Typography.Title,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = stringResource(R.string.onboarding_ds_role_subtitle),
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .selectableGroup(),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            OnboardingFlowPolicy.supportedRoles.forEach { role ->
                val isSelected = selectedRole == role
                RoleOptionCard(
                    role = role,
                    isSelected = isSelected,
                    selectedStateLabel = selectedLabel,
                    notSelectedStateLabel = notSelectedLabel,
                    onSelect = { onRoleSelected(role) },
                )
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
            TextButton(
                onClick = onToggleDetails,
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .semantics {
                        stateDescription = if (detailsExpanded) expandedLabel else collapsedLabel
                    },
                contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Sm),
            ) {
                Text(
                    text = if (detailsExpanded) {
                        stringResource(R.string.onboarding_ds_details_hide)
                    } else {
                        stringResource(R.string.onboarding_ds_details_show)
                    },
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.SemiBold,
                    color = OnboardingAccentText,
                )
                Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xxs))
                Icon(
                    imageVector = if (detailsExpanded) {
                        Icons.Rounded.ExpandLess
                    } else {
                        Icons.Rounded.ExpandMore
                    },
                    contentDescription = null,
                    tint = OnboardingAccentText,
                    modifier = Modifier.size(18.dp),
                )
            }

            AnimatedVisibility(
                visible = detailsExpanded,
                enter = fadeIn() + slideInVertically(),
            ) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = AutamedicaTokens.Shapes.Dialog,
                    color = AutamedicaTokens.Colors.RxSurface,
                    border = BorderStroke(1.dp, OnboardingSkyAccent.copy(alpha = 0.25f)),
                ) {
                    Text(
                        text = roleDetailsText(selectedRole),
                        style = AutamedicaTokens.Typography.Body,
                        color = AutamedicaTokens.Colors.TextPrimary,
                        modifier = Modifier.padding(AutamedicaTokens.Spacing.Md),
                    )
                }
            }
        }

        Button(
            onClick = onContinue,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp),
            shape = AutamedicaTokens.Shapes.Dialog,
            colors = ButtonDefaults.buttonColors(
                containerColor = OnboardingSkyAccent,
                contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
            ),
            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Lg, vertical = AutamedicaTokens.Spacing.Md),
        ) {
            Text(
                text = stringResource(R.string.onboarding_ds_continue),
                style = AutamedicaTokens.Typography.BodyStrong,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.OnBrandCeleste,
            )
        }

        LoginShortcutRow(onNavigateToLogin = onNavigateToLogin)
    }
}

@Composable
private fun RoleOptionCard(
    role: UserRole,
    isSelected: Boolean,
    selectedStateLabel: String,
    notSelectedStateLabel: String,
    onSelect: () -> Unit,
) {
    val containerColor = if (isSelected) AutamedicaTokens.Colors.RxSurface else AutamedicaTokens.Colors.Surface
    val borderColor = if (isSelected) OnboardingSkyAccent else AutamedicaTokens.Colors.Border
    val borderWidth = if (isSelected) 1.5.dp else 1.dp

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .clip(AutamedicaTokens.Shapes.Dialog)
            .selectable(
                selected = isSelected,
                role = Role.RadioButton,
                onClick = onSelect,
            )
            .semantics {
                selected = isSelected
                stateDescription = if (isSelected) selectedStateLabel else notSelectedStateLabel
            },
        shape = AutamedicaTokens.Shapes.Dialog,
        color = containerColor,
        border = BorderStroke(borderWidth, borderColor),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(40.dp)
                    .clip(AutamedicaTokens.Shapes.Card)
                    .background(if (isSelected) OnboardingSkyAccent.copy(alpha = 0.16f) else AutamedicaTokens.Colors.Surface),
            ) {
                RoleIcon(
                    role = role,
                    tint = if (isSelected) OnboardingAccentText else AutamedicaTokens.Colors.TextSecondary,
                )
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = roleLabel(role),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.TextPrimary,
                )
                Text(
                    text = roleSummaryText(role),
                    style = AutamedicaTokens.Typography.Caption,
                    color = AutamedicaTokens.Colors.TextSecondary,
                )
            }

            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(24.dp)
                    .clip(CircleShape)
                    .background(if (isSelected) OnboardingSkyAccent else Color.Transparent)
                    .border(
                        width = 1.5.dp,
                        color = if (isSelected) OnboardingSkyAccent else AutamedicaTokens.Colors.Border,
                        shape = CircleShape,
                    ),
            ) {
                if (isSelected) {
                    Icon(
                        imageVector = Icons.Rounded.Check,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.OnBrandCeleste,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun AccountStepContent(
    selectedRole: UserRole,
    accessMode: OnboardingAccessMode,
    email: String,
    password: String,
    confirmPassword: String,
    passwordVisible: Boolean,
    confirmPasswordVisible: Boolean,
    acceptedTerms: Boolean,
    isLoading: Boolean,
    isGoogleLoading: Boolean,
    error: String?,
    onChangeRole: () -> Unit,
    onSelectAccessMode: (OnboardingAccessMode) -> Unit,
    onEmailChange: (String) -> Unit,
    onPasswordChange: (String) -> Unit,
    onConfirmPasswordChange: (String) -> Unit,
    onPasswordVisibilityToggle: () -> Unit,
    onConfirmPasswordVisibilityToggle: () -> Unit,
    onAcceptedTermsChange: (Boolean) -> Unit,
    onGoogleSignIn: () -> Unit,
    onSubmit: () -> Unit,
    onTermsClick: () -> Unit,
    onPrivacyClick: () -> Unit,
    onNavigateToLogin: () -> Unit,
) {
    val focusManager = LocalFocusManager.current
    val isBusy = isLoading || isGoogleLoading
    val canSubmitEmail = OnboardingFlowPolicy.canSubmitEmailRegistration(
        email = email,
        password = password,
        confirmPassword = confirmPassword,
        acceptedTerms = acceptedTerms,
        isLoading = isLoading,
        isGoogleLoading = isGoogleLoading,
    )

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = AutamedicaTokens.Shapes.Dialog,
            color = AutamedicaTokens.Colors.Surface,
            border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = AutamedicaTokens.Spacing.Md, end = AutamedicaTokens.Spacing.Xs, top = AutamedicaTokens.Spacing.Xs, bottom = AutamedicaTokens.Spacing.Xs),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
                    modifier = Modifier.weight(1f),
                ) {
                    RoleIcon(role = selectedRole, tint = OnboardingAccentText)
                    Text(
                        text = roleLabel(selectedRole),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.SemiBold,
                        color = AutamedicaTokens.Colors.TextPrimary,
                    )
                }

                TextButton(
                    onClick = onChangeRole,
                    enabled = !isBusy,
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Text(
                        text = stringResource(R.string.onboarding_ds_change_role),
                        style = AutamedicaTokens.Typography.BodyStrong,
                        fontWeight = FontWeight.SemiBold,
                        color = OnboardingAccentText,
                    )
                }
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs)) {
            Text(
                text = stringResource(R.string.onboarding_ds_account_heading),
                style = AutamedicaTokens.Typography.Title,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.TextPrimary,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = if (accessMode == OnboardingAccessMode.QUICK) {
                    stringResource(R.string.onboarding_ds_account_subtitle_quick)
                } else {
                    stringResource(R.string.onboarding_ds_account_subtitle_email)
                },
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.TextSecondary,
            )
        }

        AnimatedVisibility(
            visible = error != null,
            enter = fadeIn() + slideInVertically(),
        ) {
            error?.let { message ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(AutamedicaTokens.Shapes.Card)
                        .background(AutamedicaTokens.Colors.DangerSurface)
                        .border(1.dp, AutamedicaTokens.Colors.DangerBorder, AutamedicaTokens.Shapes.Card)
                        .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm)
                        .semantics(mergeDescendants = true) {
                            liveRegion = LiveRegionMode.Assertive
                        },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.ErrorOutline,
                        contentDescription = null,
                        tint = AutamedicaTokens.Colors.Danger,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                    Text(
                        text = message,
                        color = AutamedicaTokens.Colors.Danger,
                        style = AutamedicaTokens.Typography.Caption,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }

        if (isBusy) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(AutamedicaTokens.Shapes.Card)
                    .background(AutamedicaTokens.Colors.RxSurface)
                    .padding(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm)
                    .semantics(mergeDescendants = true) {
                        liveRegion = LiveRegionMode.Polite
                    },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
            ) {
                CircularProgressIndicator(
                    modifier = Modifier.size(16.dp),
                    color = OnboardingSkyAccent,
                    strokeWidth = 2.dp,
                )
                Text(
                    text = if (isGoogleLoading) {
                        stringResource(R.string.onboarding_ds_loading_google)
                    } else {
                        stringResource(R.string.onboarding_ds_loading_creating)
                    },
                    style = AutamedicaTokens.Typography.Caption,
                    fontWeight = FontWeight.Medium,
                    color = OnboardingAccentText,
                )
            }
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
                verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            ) {
                if (accessMode == OnboardingAccessMode.QUICK) {
                    Button(
                        onClick = onGoogleSignIn,
                        enabled = !isBusy,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp),
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = OnboardingSkyAccent,
                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                            disabledContainerColor = AutamedicaTokens.Colors.SurfaceSubtle,
                            disabledContentColor = AutamedicaTokens.Colors.TextMuted,
                        ),
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                    ) {
                        if (isGoogleLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                color = AutamedicaTokens.Colors.OnBrandCeleste,
                                strokeWidth = 2.dp,
                            )
                        } else {
                            Surface(
                                shape = CircleShape,
                                color = AutamedicaTokens.Colors.Background,
                                modifier = Modifier.size(26.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        painter = painterResource(id = R.drawable.ic_google),
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp),
                                        tint = Color.Unspecified,
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Sm))
                            Text(
                                text = stringResource(R.string.register_continue_google),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                fontWeight = FontWeight.Bold,
                                color = AutamedicaTokens.Colors.OnBrandCeleste,
                            )
                        }
                    }

                    OutlinedButton(
                        onClick = { onSelectAccessMode(OnboardingAccessMode.EMAIL) },
                        enabled = !isBusy,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                        shape = AutamedicaTokens.Shapes.Card,
                        border = BorderStroke(1.dp, AutamedicaTokens.Colors.Border),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = AutamedicaTokens.Colors.Background,
                            contentColor = AutamedicaTokens.Colors.TextPrimary,
                        ),
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Sm),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Email,
                            contentDescription = null,
                            tint = OnboardingAccentText,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.onboarding_ds_use_email),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            fontWeight = FontWeight.SemiBold,
                            color = AutamedicaTokens.Colors.TextPrimary,
                        )
                    }
                } else {
                    val textFieldColors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                        unfocusedTextColor = AutamedicaTokens.Colors.TextPrimary,
                        focusedContainerColor = AutamedicaTokens.Colors.Background,
                        unfocusedContainerColor = AutamedicaTokens.Colors.Background,
                        focusedBorderColor = OnboardingSkyAccent,
                        unfocusedBorderColor = AutamedicaTokens.Colors.Border,
                        focusedLabelColor = OnboardingAccentText,
                        unfocusedLabelColor = AutamedicaTokens.Colors.TextSecondary,
                        cursorColor = OnboardingSkyAccent,
                    )

                    OutlinedTextField(
                        value = email,
                        onValueChange = onEmailChange,
                        label = { Text(stringResource(R.string.register_email_label)) },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Email,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextMuted,
                            )
                        },
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Email,
                            imeAction = ImeAction.Next,
                        ),
                        keyboardActions = KeyboardActions(
                            onNext = { focusManager.moveFocus(FocusDirection.Down) },
                        ),
                        singleLine = true,
                        enabled = !isBusy,
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = textFieldColors,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedTextField(
                        value = password,
                        onValueChange = onPasswordChange,
                        label = { Text(stringResource(R.string.register_password_label)) },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Lock,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextMuted,
                            )
                        },
                        trailingIcon = {
                            IconButton(
                                onClick = onPasswordVisibilityToggle,
                                modifier = Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp),
                            ) {
                                Icon(
                                    imageVector = if (passwordVisible) {
                                        Icons.Rounded.VisibilityOff
                                    } else {
                                        Icons.Rounded.Visibility
                                    },
                                    contentDescription = if (passwordVisible) {
                                        stringResource(R.string.common_hide)
                                    } else {
                                        stringResource(R.string.common_show)
                                    },
                                    tint = AutamedicaTokens.Colors.TextSecondary,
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
                            imeAction = ImeAction.Next,
                        ),
                        keyboardActions = KeyboardActions(
                            onNext = { focusManager.moveFocus(FocusDirection.Down) },
                        ),
                        singleLine = true,
                        enabled = !isBusy,
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = textFieldColors,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedTextField(
                        value = confirmPassword,
                        onValueChange = onConfirmPasswordChange,
                        label = { Text(stringResource(R.string.register_confirm_password_label)) },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Lock,
                                contentDescription = null,
                                tint = AutamedicaTokens.Colors.TextMuted,
                            )
                        },
                        trailingIcon = {
                            IconButton(
                                onClick = onConfirmPasswordVisibilityToggle,
                                modifier = Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp),
                            ) {
                                Icon(
                                    imageVector = if (confirmPasswordVisible) {
                                        Icons.Rounded.VisibilityOff
                                    } else {
                                        Icons.Rounded.Visibility
                                    },
                                    contentDescription = if (confirmPasswordVisible) {
                                        stringResource(R.string.common_hide)
                                    } else {
                                        stringResource(R.string.common_show)
                                    },
                                    tint = AutamedicaTokens.Colors.TextSecondary,
                                )
                            }
                        },
                        visualTransformation = if (confirmPasswordVisible) {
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
                                if (canSubmitEmail) {
                                    onSubmit()
                                }
                            },
                        ),
                        singleLine = true,
                        enabled = !isBusy,
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = textFieldColors,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    val selectedLabel = stringResource(R.string.onboarding_ds_state_selected)
                    val notSelectedLabel = stringResource(R.string.onboarding_ds_state_not_selected)

                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .clip(AutamedicaTokens.Shapes.Card)
                                .toggleable(
                                    value = acceptedTerms,
                                    enabled = !isBusy,
                                    role = Role.Checkbox,
                                    onValueChange = onAcceptedTermsChange,
                                )
                                .semantics {
                                    stateDescription = if (acceptedTerms) selectedLabel else notSelectedLabel
                                }
                                .padding(vertical = AutamedicaTokens.Spacing.Xxs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(
                                checked = acceptedTerms,
                                onCheckedChange = null,
                                colors = CheckboxDefaults.colors(
                                    checkedColor = OnboardingSkyAccent,
                                    uncheckedColor = AutamedicaTokens.Colors.TextSecondary,
                                    checkmarkColor = AutamedicaTokens.Colors.OnBrandCeleste,
                                ),
                            )
                            Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                            Text(
                                text = "${stringResource(R.string.register_accept_terms_prefix)} ${stringResource(R.string.register_terms_link)} ${stringResource(R.string.register_terms_and)} ${stringResource(R.string.register_privacy_link)}",
                                style = AutamedicaTokens.Typography.Caption,
                                color = AutamedicaTokens.Colors.TextSecondary,
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
                        ) {
                            TextButton(
                                onClick = onTermsClick,
                                modifier = Modifier.heightIn(min = 48.dp),
                                contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Sm),
                            ) {
                                Text(
                                    text = stringResource(R.string.register_terms_link),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = OnboardingAccentText,
                                )
                            }
                            TextButton(
                                onClick = onPrivacyClick,
                                modifier = Modifier.heightIn(min = 48.dp),
                                contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Sm),
                            ) {
                                Text(
                                    text = stringResource(R.string.register_privacy_link),
                                    style = AutamedicaTokens.Typography.Caption,
                                    fontWeight = FontWeight.SemiBold,
                                    color = OnboardingAccentText,
                                )
                            }
                        }
                    }

                    if (!canSubmitEmail && !isBusy && error == null) {
                        Text(
                            text = stringResource(R.string.onboarding_ds_empty_hint),
                            style = AutamedicaTokens.Typography.Caption,
                            color = AutamedicaTokens.Colors.TextMuted,
                        )
                    }

                    Button(
                        onClick = onSubmit,
                        enabled = canSubmitEmail,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp),
                        shape = AutamedicaTokens.Shapes.Card,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = OnboardingSkyAccent,
                            contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                            disabledContainerColor = AutamedicaTokens.Colors.SurfaceSubtle,
                            disabledContentColor = AutamedicaTokens.Colors.TextMuted,
                        ),
                        contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Md, vertical = AutamedicaTokens.Spacing.Md),
                    ) {
                        if (isLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                color = AutamedicaTokens.Colors.OnBrandCeleste,
                                strokeWidth = 2.dp,
                            )
                        } else {
                            Text(
                                text = stringResource(R.string.register_button_submit),
                                style = AutamedicaTokens.Typography.BodyStrong,
                                fontWeight = FontWeight.Bold,
                                color = if (canSubmitEmail) AutamedicaTokens.Colors.OnBrandCeleste else AutamedicaTokens.Colors.TextMuted,
                            )
                        }
                    }

                    TextButton(
                        onClick = onGoogleSignIn,
                        enabled = !isBusy,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                    ) {
                        Icon(
                            painter = painterResource(id = R.drawable.ic_google),
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = Color.Unspecified,
                        )
                        Spacer(modifier = Modifier.width(AutamedicaTokens.Spacing.Xs))
                        Text(
                            text = stringResource(R.string.onboarding_ds_use_google),
                            style = AutamedicaTokens.Typography.BodyStrong,
                            fontWeight = FontWeight.SemiBold,
                            color = OnboardingAccentText,
                        )
                    }
                }
            }
        }

        LoginShortcutRow(onNavigateToLogin = onNavigateToLogin)
    }
}

@Composable
private fun OnboardingConfirmationCard(
    message: String,
    onNavigateToLogin: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .semantics(mergeDescendants = false) {
                liveRegion = LiveRegionMode.Polite
            },
        shape = AutamedicaTokens.Shapes.Dialog,
        color = AutamedicaTokens.Colors.SuccessSurface,
        border = BorderStroke(1.dp, AutamedicaTokens.Colors.SuccessBorder),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Lg),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Sm),
        ) {
            Icon(
                imageVector = Icons.Outlined.CheckCircle,
                contentDescription = null,
                tint = AutamedicaTokens.Colors.Success,
                modifier = Modifier.size(28.dp),
            )
            Text(
                text = stringResource(R.string.onboarding_ds_confirmed_title),
                style = AutamedicaTokens.Typography.Title,
                fontWeight = FontWeight.Bold,
                color = AutamedicaTokens.Colors.SuccessText,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = message,
                style = AutamedicaTokens.Typography.Body,
                color = AutamedicaTokens.Colors.SuccessText,
            )
            Button(
                onClick = onNavigateToLogin,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 52.dp),
                shape = AutamedicaTokens.Shapes.Card,
                colors = ButtonDefaults.buttonColors(
                    containerColor = OnboardingSkyAccent,
                    contentColor = AutamedicaTokens.Colors.OnBrandCeleste,
                ),
            ) {
                Text(
                    text = stringResource(R.string.onboarding_ds_go_to_login),
                    style = AutamedicaTokens.Typography.BodyStrong,
                    fontWeight = FontWeight.Bold,
                    color = AutamedicaTokens.Colors.OnBrandCeleste,
                )
            }
        }
    }
}

@Composable
private fun LoginShortcutRow(
    onNavigateToLogin: () -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(
            text = stringResource(R.string.register_already_have_account),
            style = AutamedicaTokens.Typography.Body,
            color = AutamedicaTokens.Colors.TextSecondary,
            textAlign = TextAlign.Center,
        )
        TextButton(
            onClick = onNavigateToLogin,
            modifier = Modifier.heightIn(min = 48.dp),
            contentPadding = PaddingValues(horizontal = AutamedicaTokens.Spacing.Xs, vertical = AutamedicaTokens.Spacing.Sm),
        ) {
            Text(
                text = stringResource(R.string.register_login_link),
                style = AutamedicaTokens.Typography.BodyStrong,
                fontWeight = FontWeight.Bold,
                color = OnboardingAccentText,
            )
        }
    }
}

@Composable
private fun RoleIcon(
    role: UserRole,
    tint: Color,
) {
    when (role) {
        UserRole.PATIENT -> Icon(
            imageVector = Icons.Rounded.Person,
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(20.dp),
        )

        UserRole.DOCTOR -> Icon(
            imageVector = Icons.Outlined.MedicalServices,
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(20.dp),
        )

        UserRole.PHARMACIST -> Icon(
            painter = painterResource(id = R.drawable.ic_medical_cross_outline),
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(20.dp),
        )

        else -> Icon(
            painter = painterResource(id = R.drawable.ic_profile_outline),
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(20.dp),
        )
    }
}

@Composable
private fun roleLabel(role: UserRole): String = when (role) {
    UserRole.PATIENT -> stringResource(R.string.register_role_patient)
    UserRole.DOCTOR -> stringResource(R.string.register_role_doctor)
    UserRole.PHARMACIST -> stringResource(R.string.register_role_pharmacist)
    else -> stringResource(R.string.register_role_company)
}

@Composable
private fun roleSummaryText(role: UserRole): String = when (role) {
    UserRole.PATIENT -> stringResource(R.string.onboarding_ds_role_patient_summary)
    UserRole.DOCTOR -> stringResource(R.string.onboarding_ds_role_doctor_summary)
    UserRole.PHARMACIST -> stringResource(R.string.onboarding_ds_role_pharmacist_summary)
    else -> stringResource(R.string.onboarding_ds_role_company_summary)
}

@Composable
private fun roleDetailsText(role: UserRole): String = when (role) {
    UserRole.PATIENT -> stringResource(R.string.onboarding_ds_details_patient)
    UserRole.DOCTOR -> stringResource(R.string.onboarding_ds_details_doctor)
    UserRole.PHARMACIST -> stringResource(R.string.onboarding_ds_details_pharmacist)
    else -> stringResource(R.string.onboarding_ds_details_company)
}
