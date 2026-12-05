package com.autamedica.android.presentation.auth

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.R
import com.autamedica.android.logging.SecureLog
import com.autamedica.android.domain.model.User
import com.autamedica.android.domain.repository.AuthRepository
import com.autamedica.android.domain.repository.NotificationRepository
import com.google.firebase.messaging.FirebaseMessaging
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import timber.log.Timber
import javax.inject.Inject

data class LoginUiState(
    val email: String = "",
    val password: String = "",
    val selectedRole: com.autamedica.android.domain.model.UserRole = com.autamedica.android.domain.model.UserRole.PATIENT,
    val isLoading: Boolean = false,
    val isGoogleLoading: Boolean = false,
    val error: String? = null,
    val errorResId: Int? = null,
    val isCheckingSession: Boolean = true,
    val loggedInUser: User? = null,
)

@HiltViewModel
class LoginViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val notificationRepository: NotificationRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(LoginUiState())
    val uiState: StateFlow<LoginUiState> = _uiState.asStateFlow()

    init {
        checkExistingSession()
    }

    private fun checkExistingSession() {
        viewModelScope.launch {
            try {
                Timber.d("[Auth] checkExistingSession start")
                val user = authRepository.getCurrentUser()
                Timber.d("[Auth] checkExistingSession result: user=${user != null}")
                _uiState.update {
                    it.copy(
                        isCheckingSession = false,
                        loggedInUser = user,
                    )
                }
                // If session exists, register FCM token
                if (user != null) {
                    registerFcmToken()
                }
            } catch (e: Exception) {
                SecureLog.error("[Auth] checkExistingSession failed", e)
                _uiState.update { it.copy(isCheckingSession = false) }
            }
        }
    }

    fun onRoleChange(role: com.autamedica.android.domain.model.UserRole) {
        _uiState.update { it.copy(selectedRole = role, error = null, errorResId = null) }
    }

    fun onEmailChange(email: String) {
        _uiState.update { it.copy(email = email, error = null, errorResId = null) }
    }

    fun onPasswordChange(password: String) {
        _uiState.update { it.copy(password = password, error = null, errorResId = null) }
    }

    @StringRes
    private fun mapErrorResId(error: Throwable): Int {
        SecureLog.error("[Auth] Login error", error)

        if (error is io.github.jan.supabase.exceptions.RestException) {
            val errorBody = error.error.lowercase()
            val desc = error.description?.lowercase() ?: ""
            return when {
                error.statusCode == 400 && ("invalid_grant" in errorBody || "invalid" in desc || "invalid_credentials" in errorBody) ->
                    R.string.login_error_invalid_credentials_detail
                error.statusCode == 422 || "email_not_confirmed" in errorBody ->
                    R.string.login_error_email_not_confirmed
                error.statusCode == 429 || "too_many_requests" in errorBody ->
                    R.string.login_error_rate_limit
                else -> R.string.login_error_server
            }
        }

        val msg = error.message?.lowercase() ?: return R.string.login_error_unknown
        return when {
            "invalid_credentials" in msg || "invalid login" in msg ->
                R.string.login_error_invalid_credentials_detail
            "email not confirmed" in msg ->
                R.string.login_error_email_not_confirmed
            "too many requests" in msg || "rate limit" in msg ->
                R.string.login_error_rate_limit
            "network" in msg || "timeout" in msg || "connect" in msg || "unable to resolve host" in msg ->
                R.string.login_error_network
            "cannot find a matching credential" in msg || "no credentials available" in msg || "type_no_credential" in msg ->
                R.string.auth_google_no_account_hint
            "developer_error" in msg || "10:" in msg ->
                R.string.login_error_google_config
            "cancelled" in msg || "canceled" in msg ->
                R.string.auth_google_cancelled_hint
            "at least 6 characters" in msg ->
                R.string.login_error_password_too_short
            else -> R.string.login_error_generic
        }
    }

    fun setGoogleLoading(loading: Boolean) {
        _uiState.update {
            it.copy(
                isGoogleLoading = loading,
                error = if (loading) null else it.error,
                errorResId = if (loading) null else it.errorResId,
            )
        }
    }

    fun onLogin() {
        val state = _uiState.value
        val email = state.email.trim()
        val password = state.password

        if (email.isBlank()) {
            _uiState.update { it.copy(error = null, errorResId = R.string.login_error_empty_email) }
            return
        }
        if (!email.contains("@") || !email.contains(".")) {
            _uiState.update { it.copy(error = null, errorResId = R.string.login_error_invalid_email) }
            return
        }
        if (password.isBlank()) {
            _uiState.update { it.copy(error = null, errorResId = R.string.login_error_empty_password) }
            return
        }
        if (password.length < 6) {
            _uiState.update { it.copy(error = null, errorResId = R.string.login_error_password_too_short) }
            return
        }
        if (state.isLoading || state.isGoogleLoading) return

        _uiState.update { it.copy(isLoading = true, error = null, errorResId = null) }

        viewModelScope.launch {
            try {
                val result = authRepository.login(email, password, state.selectedRole)
                result.fold(
                    onSuccess = { user ->
                        Timber.d("[Auth] Login successful for user: %s", user.id)
                        _uiState.update { it.copy(isLoading = false, loggedInUser = user) }
                        registerFcmToken()
                    },
                    onFailure = { error ->
                        SecureLog.error("[Auth] Login failed", error)
                        _uiState.update {
                            it.copy(
                                isLoading = false,
                                error = null,
                                errorResId = mapErrorResId(error),
                            )
                        }
                    },
                )
            } catch (e: Throwable) {
                Timber.e(e, "[Auth] Unexpected login exception")
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = null,
                        errorResId = mapErrorResId(e),
                    )
                }
            }
        }
    }

    fun onGoogleSignIn(idToken: String) {
        val state = _uiState.value
        if (state.isLoading) return

        _uiState.update { it.copy(isGoogleLoading = true, error = null, errorResId = null) }

        viewModelScope.launch {
            try {
                val result = authRepository.loginWithGoogle(idToken, state.selectedRole)
                result.fold(
                    onSuccess = { user ->
                        Timber.d("[Auth] Google login successful for user: %s", user.id)
                        _uiState.update { it.copy(isGoogleLoading = false, loggedInUser = user) }
                        registerFcmToken()
                    },
                    onFailure = { error ->
                        SecureLog.error("[Auth] Google login failed", error)
                        _uiState.update {
                            it.copy(
                                isGoogleLoading = false,
                                error = null,
                                errorResId = mapErrorResId(error),
                            )
                        }
                    },
                )
            } catch (e: Throwable) {
                Timber.e(e, "[Auth] Unexpected error during Google login")
                _uiState.update {
                    it.copy(
                        isGoogleLoading = false,
                        error = null,
                        errorResId = mapErrorResId(e),
                    )
                }
            }
        }
    }

    fun onGoogleSignInError(error: Throwable) {
        SecureLog.error("[Auth] Google sign-in error", error)
        when {
            error is androidx.credentials.exceptions.GetCredentialCancellationException ->
                _uiState.update {
                    it.copy(
                        isGoogleLoading = false,
                        error = null,
                        errorResId = R.string.auth_google_cancelled_hint,
                    )
                }
            error is androidx.credentials.exceptions.NoCredentialException ||
                error.message?.contains("no credential", ignoreCase = true) == true ->
                _uiState.update {
                    it.copy(
                        isGoogleLoading = false,
                        error = null,
                        errorResId = R.string.auth_google_no_account_hint,
                    )
                }
            else ->
                _uiState.update {
                    it.copy(
                        isGoogleLoading = false,
                        error = null,
                        errorResId = mapErrorResId(error),
                    )
                }
        }
    }

    /** Register FCM token in Supabase after successful login (fire-and-forget) */
    private fun registerFcmToken() {
        viewModelScope.launch {
            try {
                val token = FirebaseMessaging.getInstance().token.await()
                notificationRepository.registerFcmToken(token)
                Timber.d("[FCM] Token registered")
            } catch (e: Exception) {
                SecureLog.warn("[FCM] Failed to register FCM token (non-fatal)", e)
            }
        }
    }
}
