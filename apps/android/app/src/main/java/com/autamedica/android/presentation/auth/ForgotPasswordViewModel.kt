package com.autamedica.android.presentation.auth

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.autamedica.android.R
import com.autamedica.android.data.remote.SupabaseAuthDataSource
import com.autamedica.android.logging.SecureLog
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ForgotPasswordUiState(
    val email: String = "",
    val isLoading: Boolean = false,
    val error: String? = null,
    val errorResId: Int? = null,
    val successMessage: String? = null,
    val successMessageResId: Int? = null,
)

@HiltViewModel
class ForgotPasswordViewModel @Inject constructor(
    private val authDataSource: SupabaseAuthDataSource,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ForgotPasswordUiState())
    val uiState: StateFlow<ForgotPasswordUiState> = _uiState.asStateFlow()

    fun onEmailChange(email: String) {
        _uiState.update {
            it.copy(
                email = email,
                error = null,
                errorResId = null,
                successMessage = null,
                successMessageResId = null,
            )
        }
    }

    fun onSubmit() {
        val state = _uiState.value
        val email = state.email.trim()
        if (email.isBlank()) return

        if (!EMAIL_REGEX.matches(email)) {
            _uiState.update {
                it.copy(
                    error = null,
                    errorResId = R.string.login_error_invalid_email,
                    successMessage = null,
                    successMessageResId = null,
                )
            }
            return
        }

        _uiState.update {
            it.copy(
                isLoading = true,
                error = null,
                errorResId = null,
                successMessage = null,
                successMessageResId = null,
            )
        }
        viewModelScope.launch {
            try {
                authDataSource.sendPasswordResetEmail(email)
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = null,
                        errorResId = null,
                        successMessage = null,
                        successMessageResId = R.string.forgot_password_success_message,
                    )
                }
            } catch (e: Exception) {
                SecureLog.error("[Auth] Password reset failed", e)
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

    @StringRes
    private fun mapErrorResId(error: Throwable): Int {
        if (error is io.github.jan.supabase.exceptions.RestException) {
            val errorBody = error.error.lowercase()
            val desc = error.description?.lowercase() ?: ""
            return when {
                "validation_failed" in errorBody || "invalid format" in desc || "unable to validate email" in desc ->
                    R.string.login_error_invalid_email
                error.statusCode == 429 || "rate_limit" in errorBody || "too_many_requests" in errorBody || "security purposes" in desc ->
                    R.string.login_error_rate_limit
                else -> R.string.forgot_password_error_generic
            }
        }

        val msg = error.message?.lowercase() ?: return R.string.forgot_password_error_generic
        return when {
            "validation_failed" in msg || "invalid format" in msg || "unable to validate email" in msg || "invalid_email" in msg ->
                R.string.login_error_invalid_email
            "too many requests" in msg || "rate limit" in msg || "over_email_send_rate_limit" in msg || "security purposes" in msg ->
                R.string.login_error_rate_limit
            "network" in msg || "timeout" in msg || "connect" in msg || "unable to resolve host" in msg ->
                R.string.login_error_network
            else -> R.string.forgot_password_error_generic
        }
    }

    companion object {
        private val EMAIL_REGEX = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
    }
}
