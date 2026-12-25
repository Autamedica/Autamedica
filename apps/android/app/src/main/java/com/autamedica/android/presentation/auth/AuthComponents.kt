package com.autamedica.android.presentation.auth

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.outlined.MedicalServices
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.autamedica.android.R
import com.autamedica.android.domain.model.UserRole
import com.autamedica.android.presentation.theme.AuAccent
import com.autamedica.android.presentation.theme.AuAccentSoft
import com.autamedica.android.presentation.theme.AuBorder
import com.autamedica.android.presentation.theme.AuShadowAccentAmbient
import com.autamedica.android.presentation.theme.AuShadowAccentSpot
import com.autamedica.android.presentation.theme.AuShadowAmbient
import com.autamedica.android.presentation.theme.AuShadowSpot
import com.autamedica.android.presentation.theme.AuSurface
import com.autamedica.android.presentation.theme.AuSurfaceElevated
import com.autamedica.android.presentation.theme.AuTextPrimary
import com.autamedica.android.presentation.theme.AuTextSecondary
import com.autamedica.android.presentation.theme.AuTextTertiary
import com.autamedica.android.presentation.theme.AutamedicaTokens
import com.autamedica.android.presentation.theme.PortalDoctors
import com.autamedica.android.presentation.theme.PortalPatients

/**
 * Emblema & Header Biocerámico:
 * Contenedor squircle (96x96dp) color obsidiana (#09090B), bordes suaves de 30dp,
 * anillo translúcido (border-white/10) y sombra de vidrio ahumado (shadow-am-glass-logo).
 */
@Composable
fun AuthLogoHeader(
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier
            .size(96.dp)
            .shadow(
                elevation = 16.dp,
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
                clip = false,
                ambientColor = AuShadowAmbient,
                spotColor = AuShadowSpot,
            ),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Sheet),
        color = AuAccent,
        border = BorderStroke(1.dp, AuBorder),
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
                    .size(76.dp)
                    .clip(RoundedCornerShape(AutamedicaTokens.Radius.Lg)),
                contentScale = ContentScale.Fit,
            )
        }
    }
}

/**
 * Portal Identifier Badge:
 * Badge superior translúcido indicando modo de acceso clínico con indicador radiante.
 */
@Composable
fun PortalAccessBadge(
    activeColor: Color,
    modifier: Modifier = Modifier,
    label: String = stringResource(R.string.auth_access_mode),
) {
    Surface(
        modifier = modifier,
        shape = CircleShape,
        color = activeColor.copy(alpha = 0.10f),
        border = BorderStroke(1.dp, AuBorder),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
            modifier = Modifier.padding(horizontal = AutamedicaTokens.Spacing.Sm, vertical = AutamedicaTokens.Spacing.Xxs),
        ) {
            Box(
                modifier = Modifier
                    .size(6.dp)
                    .clip(CircleShape)
                    .background(activeColor),
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall.copy(
                    fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.6.sp,
                ),
                color = AuTextSecondary,
            )
        }
    }
}

/**
 * Selector segmentado de 4 portales (Paciente, Médico, Farmacia, Empresa)
 * con acentos de color y fondos suaves idénticos al sistema web de AutaMedica:
 * - Paciente: Sky-500 (#0EA5E9) + PortalPatientsSoft
 * - Médico: Cyan-600 (#0891B2) + PortalDoctorsSoft
 * - Farmacia: Emerald-600 (#059669) + PortalPharmacistsSoft
 * - Empresa: Slate-600 (#475569) + PortalCompaniesSoft
 */
@Composable
fun RoleSegmentedPicker(
    selectedRole: UserRole,
    onRoleSelected: (UserRole) -> Unit,
    modifier: Modifier = Modifier,
) {
    val roles = listOf(
        Triple(UserRole.PATIENT, stringResource(R.string.register_role_patient), PortalPatients to AuAccentSoft),
        Triple(UserRole.DOCTOR, stringResource(R.string.register_role_doctor), PortalDoctors to AuAccentSoft),
        Triple(UserRole.PHARMACIST, stringResource(R.string.register_role_pharmacist), AuAccent to AuAccentSoft),
        Triple(UserRole.COMPANY, stringResource(R.string.register_role_company), AuAccent to AuAccentSoft),
    )

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AuSurface,
        border = BorderStroke(1.dp, AuBorder),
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
                        .clip(RoundedCornerShape(AutamedicaTokens.Radius.Md))
                        .background(if (isSelected) roleSoft else Color.Transparent)
                        .border(
                            width = 1.dp,
                            color = if (isSelected) roleColor.copy(alpha = 0.40f) else Color.Transparent,
                            shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                        )
                        .clickable { onRoleSelected(role) }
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
                                tint = if (isSelected) roleColor else AuTextTertiary,
                                modifier = Modifier.size(18.dp),
                            )
                            UserRole.DOCTOR -> Icon(
                                imageVector = Icons.Outlined.MedicalServices,
                                contentDescription = null,
                                tint = if (isSelected) roleColor else AuTextTertiary,
                                modifier = Modifier.size(18.dp),
                            )
                            UserRole.PHARMACIST -> Icon(
                                painter = painterResource(id = R.drawable.ic_medical_cross_outline),
                                contentDescription = null,
                                tint = if (isSelected) roleColor else AuTextTertiary,
                                modifier = Modifier.size(18.dp),
                            )
                            else -> Icon(
                                painter = painterResource(id = R.drawable.ic_profile_outline),
                                contentDescription = null,
                                tint = if (isSelected) roleColor else AuTextTertiary,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = AutamedicaTokens.Typography.Badge.fontSize,
                                letterSpacing = 0.8.sp,
                            ),
                            fontWeight = if (isSelected) FontWeight.ExtraBold else FontWeight.Medium,
                            color = if (isSelected) AuTextPrimary else AuTextTertiary,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Card Clínica de Autenticación:
 * Superficie blanca pura (#FFFFFF), bordes sutiles con tinte sky (rgba(14, 165, 233, 0.12)),
 * esquinas redondeadas de 26dp y sombra clínica suave (am-card).
 */
@Composable
fun AuthCard(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .shadow(
                elevation = 8.dp,
                shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
                clip = false,
                ambientColor = AuShadowAccentAmbient,
                spotColor = AuShadowAccentSpot,
            ),
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Lg),
        color = AuSurfaceElevated,
        border = BorderStroke(1.dp, AuBorder),
        shadowElevation = 8.dp,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(AutamedicaTokens.Spacing.Lg),
            verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Md),
            content = content,
        )
    }
}

/**
 * Botón oficial de Google Sign-In:
 * Fondo blanco (#FFFFFF), borde tenue sky (AuBorder), y tipografía Slate-700 (AuTextSecondary).
 */
@Composable
fun GoogleSignInButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    isLoading: Boolean = false,
    enabled: Boolean = true,
) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier
            .fillMaxWidth()
            .height(48.dp),
        enabled = enabled && !isLoading,
        shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
        border = BorderStroke(1.dp, AuBorder),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = AuSurfaceElevated,
            contentColor = AuTextSecondary,
            disabledContainerColor = AuSurfaceElevated,
            disabledContentColor = AuTextTertiary,
        ),
    ) {
        if (isLoading) {
            CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                color = AuTextSecondary,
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
                text = stringResource(R.string.auth_continue_google),
                fontWeight = FontWeight.SemiBold,
                style = MaterialTheme.typography.bodyMedium,
                color = AuTextSecondary,
            )
        }
    }
}

/**
 * Input clínico con label exterior claro, tipografía de alto contraste (#050505),
 * contenedor suave y focus ring en sky (#0EA5E9).
 */
@Composable
fun AuthLabeledTextField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    leadingIcon: @Composable (() -> Unit)? = null,
    trailingIcon: @Composable (() -> Unit)? = null,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    singleLine: Boolean = true,
    enabled: Boolean = true,
    activeFocusColor: Color = AuAccent,
    headerTrailing: @Composable (() -> Unit)? = null,
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AutamedicaTokens.Spacing.Xs),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = AuTextSecondary,
                fontWeight = FontWeight.Medium,
            )
            headerTrailing?.invoke()
        }

        val textFieldColors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = AuTextPrimary,
            unfocusedTextColor = AuTextPrimary,
            focusedContainerColor = AuSurface,
            unfocusedContainerColor = AuSurface,
            focusedBorderColor = activeFocusColor,
            unfocusedBorderColor = AuBorder,
            focusedLabelColor = activeFocusColor,
            unfocusedLabelColor = AuTextTertiary,
            cursorColor = activeFocusColor,
        )

        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            placeholder = if (placeholder.isNotEmpty()) {
                { Text(placeholder, color = AuTextTertiary) }
            } else null,
            leadingIcon = leadingIcon,
            trailingIcon = trailingIcon,
            visualTransformation = visualTransformation,
            keyboardOptions = keyboardOptions,
            keyboardActions = keyboardActions,
            singleLine = singleLine,
            enabled = enabled,
            shape = RoundedCornerShape(AutamedicaTokens.Radius.Md),
            colors = textFieldColors,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
