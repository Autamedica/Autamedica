/**
 * Actionable escalation cards ("tarjeta lista") and strict secret redaction
 * for the 6-layer agent engine self-healer.
 */

import { LAYER_METADATA } from './self-heal-config.mjs';

const SECRET_PATTERNS = [
  // Authorization bearer headers
  {
    regex: /(Authorization\s*:\s*Bearer\s+)[^\s"',}]+/gi,
    replacement: '$1[REDACTED]',
  },
  {
    regex: /(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/g,
    replacement: '$1[REDACTED]',
  },
  // JWT-shaped tokens (constructed dynamically to avoid tripping static secret scanners)
  {
    regex: new RegExp(
      `\\b${['ey', 'J'].join('')}[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\b`,
      'g',
    ),
    replacement: '[REDACTED_TOKEN]',
  },
  // Prefixed provider/API tokens (constructed dynamically to avoid tripping static secret scanners)
  {
    regex: new RegExp(
      `\\b(?:ghp|gho|ghu|ghs|github_pat|${['sbp', ''].join('_')}|${['sk', 'live'].join('_')}|${['sk', 'test'].join('_')}|${['pk', 'live'].join('_')}|AIza)[A-Za-z0-9_-]{12,}\\b`,
      'g',
    ),
    replacement: '[REDACTED_SECRET]',
  },
  // Key=value secret assignments in logs or env dumps
  {
    regex:
      /\b((?:MCP_SIGNING_SECRET|MCP_OWNER_PASSWORD_HASH|AUTAMEDICA_ANDROID_TOKEN|GH_TOKEN|GITHUB_TOKEN|PASSWORD|SECRET|TOKEN)\s*[:=]\s*)[^\s"',}]+/gi,
    replacement: '$1[REDACTED]',
  },
];

/**
 * Scrub accidental secrets/tokens from arbitrary text before writing logs,
 * state files, or escalation cards.
 */
export function redactSecrets(input) {
  if (input === null || input === undefined) {
    return '';
  }
  let text = String(input);
  for (const { regex, replacement } of SECRET_PATTERNS) {
    text = text.replace(regex, replacement);
  }
  return text;
}

/**
 * Recursively redact all string values in an object or array.
 */
export function redactDeep(value) {
  if (typeof value === 'string') {
    return redactSecrets(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactDeep(v);
    }
    return out;
  }
  return value;
}

const CARD_PLAYBOOKS = Object.freeze({
  tailscale_funnel: {
    gate_login: {
      severity: 'P1',
      title: 'Tailscale Funnel requiere login interactivo',
      action:
        'Ejecutar login del nodo userspace Tailscale desde proot Debian: bash /root/mcp-tailscale-funnel/scripts/login.sh y aprobar en el navegador.',
      verify: 'bash /root/mcp-tailscale-funnel/scripts/status.sh',
    },
    gate_secret: {
      severity: 'P1',
      title: 'Tailscale Funnel bloqueado por configuración OAuth/env ausente',
      action:
        'Verificar que el archivo privado MCP_ENV_FILE (/data/data/com.termux/files/home/.config/mcp-termux-gemini/env, chmod 600) tenga MCP_PUBLIC_URL (https://*.ts.net), hash owner y signing secret válidos; si faltan, correr scripts/setup_owner.py localmente sin pegar secretos en chat.',
      verify: 'curl -fsS http://127.0.0.1:8765/health',
    },
    default: {
      severity: 'P1',
      title: 'Tailscale Funnel no revivió tras autorreparación',
      action:
        'Revisar logs en /root/mcp-tailscale-funnel/logs/tailscaled.log y estado con bash /root/mcp-tailscale-funnel/scripts/status.sh; verificar conectividad del tailnet.',
      verify: 'bash /root/mcp-tailscale-funnel/scripts/status.sh',
    },
  },
  mcp_termux_8765: {
    gate_secret: {
      severity: 'P1',
      title: 'MCP Termux 8765 sin archivo env privado',
      action:
        'Configurar archivo privado MCP_ENV_FILE en Termux (~/.config/mcp-termux-gemini/env, chmod 600) ejecutando python3 ~/mcp-termux-gemini/scripts/setup_owner.py.',
      verify: 'curl -fsS http://127.0.0.1:8765/health',
    },
    default: {
      severity: 'P1',
      title: 'MCP Termux 8765 caído tras reintentos de autorreparación',
      action:
        'Revisar ~/.local/state/mcp-termux-gemini/server.log y relanzar manualmente con bash ~/mcp-termux-gemini/termux/start.sh.',
      verify: 'curl -fsS http://127.0.0.1:8765/health',
    },
  },
  companion_18765: {
    gate_secret: {
      severity: 'P1',
      title: 'Companion 18765 sin token válido o rechazo 401/403',
      action:
        'Verificar que el token privado en AUTAMEDICA_ANDROID_TOKEN_PATH (/root/.local/share/autamedica-android/bridge.token, chmod 600) coincida con la app Companion (sin copiar ni pegar el valor en chat).',
      verify:
        'node scripts/ops/agent-engine/self-heal-engine.mjs --status --layer companion_18765',
    },
    default: {
      severity: 'P1',
      title: 'Companion 18765 no responde (posible Accesibilidad/MIUI)',
      action:
        'Abrir AutaMedica Companion en el teléfono, confirmar servicio de Accesibilidad activo y uso de batería sin restricciones en MIUI.',
      verify:
        'node scripts/ops/agent-engine/self-heal-engine.mjs --status --layer companion_18765',
    },
  },
  ssh_8022: {
    default: {
      severity: 'P1',
      title: 'SSH 8022 en Termux no levantó tras autorreparación',
      action:
        'Abrir Termux en el dispositivo, validar termux-wake-lock y ejecutar sshd -d -p 8022 brevemente para inspeccionar el error de arranque.',
      verify: 'pgrep -a sshd',
    },
  },
  gemini_quota: {
    quota_exhausted: {
      severity: 'P1',
      title: 'Cuota Gemini agotada en todas las cuentas configuradas',
      action:
        'Esperar ventana de reset de cuota, rotar a una cuenta con saldo disponible en la lista de cuentas privadas, o priorizar tareas de bajo consumo.',
      verify:
        'node scripts/ops/agent-engine/self-heal-engine.mjs --status --layer gemini_quota',
    },
    default: {
      severity: 'P2',
      title: 'No se pudo consultar cuota Gemini en ninguna cuenta',
      action:
        'Verificar binario privado /root/.local/bin/agy y conectividad de red; correr /root/agy-autamedica.sh usage localmente.',
      verify: '/root/agy-autamedica.sh usage',
    },
  },
  gemini_web_login: {
    gate_login: {
      severity: 'P1',
      title: 'Login Gemini web/CLI vencido en todas las cuentas',
      action:
        'Ejecutar login interactivo en terminal privada (ej. /root/agy-login-watcher.sh o HOME=<cuenta> /root/.local/bin/agy login) y completar OAuth en el navegador de Eduardo.',
      verify:
        'node scripts/ops/agent-engine/self-heal-engine.mjs --status --layer gemini_web_login',
    },
    default: {
      severity: 'P2',
      title: 'Verificación de login Gemini web degradada',
      action:
        'Confirmar sesión autenticada en Gemini web y descubrimiento OAuth en http://127.0.0.1:8765/.well-known/oauth-protected-resource.',
      verify:
        'curl -fsS http://127.0.0.1:8765/.well-known/oauth-protected-resource',
    },
  },
});

/**
 * Build a ready-to-act escalation card ("tarjeta lista") for Eduardo.
 */
export function buildEscalationCard({
  layerId,
  faultCode,
  gateType,
  symptom,
  attemptedAutoHeal,
  denominator,
  timestamp,
  extra = {},
}) {
  const meta = LAYER_METADATA[layerId] || {
    id: layerId,
    label: layerId,
    category: 'unknown',
    eduardoGate: 'manual',
  };
  const layerBook = CARD_PLAYBOOKS[layerId] || {};
  const template =
    layerBook[gateType] ||
    layerBook[faultCode] ||
    layerBook.default || {
      severity: 'P1',
      title: `Capa ${meta.label} requiere intervención de Eduardo`,
      action: 'Inspeccionar el estado de la capa y aplicar remediación manual.',
      verify: 'node scripts/ops/agent-engine/self-heal-engine.mjs --status',
    };

  const normalizedGate = gateType || faultCode || 'auto_heal_exhausted';
  const card = {
    cardId: `${layerId}:${normalizedGate}`,
    timestamp,
    severity: template.severity,
    layerId,
    layerLabel: meta.label,
    faultCode: faultCode || 'unknown',
    gateType: normalizedGate,
    denominator,
    title: template.title,
    symptom: redactSecrets(symptom),
    attemptedAutoHeal: redactSecrets(attemptedAutoHeal || 'ninguno (gate humano)'),
    exactActionForEduardo: redactSecrets(template.action),
    verificationCommand: redactSecrets(template.verify),
    extra: redactDeep(extra),
  };

  return card;
}

/**
 * Render a concise markdown summary suitable for WhatsApp/ops digest.
 */
export function formatMaterialReportMarkdown(report) {
  const lines = [
    `[Motor Agentes N1] Estado ${report.denominator.label} (${report.timestamp})`,
  ];

  if (report.changes.length > 0) {
    lines.push('Cambios materiales:');
    for (const change of report.changes) {
      lines.push(`- ${change.layerLabel}: ${redactSecrets(change.summary)}`);
    }
  }

  if (report.escalations.length > 0) {
    lines.push('');
    lines.push('Tarjetas listas para Eduardo:');
    for (const card of report.escalations) {
      lines.push(
        `- [${card.severity}] ${card.title} (${card.layerLabel})`,
        `  Sintoma: ${card.symptom}`,
        `  Intento automatico: ${card.attemptedAutoHeal}`,
        `  Accion exacta: ${card.exactActionForEduardo}`,
        `  Verificar: ${card.verificationCommand}`,
      );
    }
  }

  return lines.join('\n');
}
