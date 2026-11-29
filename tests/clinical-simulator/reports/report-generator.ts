import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ClinicalAssertionResult } from '../assertions/clinical-assertions'
import type { SimulationEvent } from '../engine/event-coordinator'
import type { SafetyEvaluation, ScenarioFamily } from '../engine/safety-guard'
import type { CountryCode, ExecutionMode, TargetEnvironment } from '../fixtures/config'

export interface ConsultationMilestone {
  readonly label: string
  readonly achieved: boolean
}

export interface SimulationReport {
  readonly scenarioId: string
  readonly correlationId: string
  readonly scenarioName: string
  readonly scenarioTitle: string
  readonly family: ScenarioFamily
  readonly country: CountryCode
  readonly targetEnvironment: TargetEnvironment
  readonly executionMode: ExecutionMode
  readonly startedAt: string
  readonly finishedAt: string
  readonly durationMs: number
  readonly status: 'PASSED' | 'FAILED' | 'BLOCKED_BY_SAFETY'
  readonly criticalFailures: number
  readonly completedConsultations: number
  readonly milestones: readonly ConsultationMilestone[]
  readonly safety: SafetyEvaluation
  readonly assertions: readonly ClinicalAssertionResult[]
  readonly timeline: readonly SimulationEvent[]
  readonly metadata: Readonly<Record<string, unknown>>
}

export interface WrittenReportArtifacts {
  readonly jsonPath: string
  readonly markdownPath: string
  readonly htmlPath: string
}

export function renderMarkdownReport(report: SimulationReport): string {
  const statusBadge =
    report.status === 'PASSED'
      ? 'APROBADO'
      : report.status === 'BLOCKED_BY_SAFETY'
        ? 'BLOQUEADO POR SEGURIDAD (FAIL-CLOSED)'
        : 'FALLIDO'

  const lines: string[] = [
    `# ${report.scenarioId}`,
    '',
    `**Escenario:** ${report.scenarioTitle} (\`${report.scenarioName}\`)  `,
    `**Estado:** ${statusBadge}  `,
    `**País:** ${report.country} | **Entorno:** ${report.targetEnvironment} | **Modo:** ${report.executionMode}  `,
    `**Correlation ID:** \`${report.correlationId}\`  `,
    `**Duración:** ${report.durationMs} ms`,
    '',
    '## Resumen Operativo',
    '',
    `- **Fallos críticos:** ${report.criticalFailures}`,
    `- **Consultas completadas:** ${report.completedConsultations}`,
    '',
    '## Hitos de la Consulta',
    '',
  ]

  for (const milestone of report.milestones) {
    lines.push(`- [${milestone.achieved ? 'x' : ' '}] ${milestone.label}`)
  }

  if (report.safety.violations.length > 0) {
    lines.push('', '## Violaciones de Seguridad (Fail-Closed)', '')
    for (const v of report.safety.violations) {
      lines.push(`- **${v.code}**: ${v.message}`)
    }
  }

  lines.push(
    '',
    '## Controles Clínicos Automáticos',
    '',
    '| Control | Estado | Esperado | Resultado |',
    '| --- | --- | --- | --- |',
  )

  for (const a of report.assertions) {
    const state = a.skipped ? 'OMITIDO' : a.passed ? 'OK' : 'FALLO CRÍTICO'
    lines.push(`| ${a.label} | ${state} | ${a.expected} | ${a.actual} |`)
  }

  lines.push(
    '',
    '## Timeline Correlacionado',
    '',
    '| Timestamp | Actor / Rol | Canal | Fase | Acción | Estado |',
    '| --- | --- | --- | --- | --- | --- |',
  )

  for (const ev of report.timeline) {
    lines.push(
      `| ${ev.timestamp} | ${ev.role} | ${ev.channel} | ${ev.phase} | ${ev.action} | ${ev.status} |`,
    )
  }

  lines.push('')
  return lines.join('\n')
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function renderHtmlReport(report: SimulationReport): string {
  const statusColor =
    report.status === 'PASSED'
      ? '#15803d'
      : report.status === 'BLOCKED_BY_SAFETY'
        ? '#b45309'
        : '#b91c1c'

  const milestonesHtml = report.milestones
    .map(
      (m) =>
        `<li><span style="font-weight:600;color:${m.achieved ? '#15803d' : '#b91c1c'}">${m.achieved ? '&#10003;' : '&#10007;'}</span> ${escapeHtml(m.label)}</li>`,
    )
    .join('\n')

  const assertionsHtml = report.assertions
    .map((a) => {
      const badge = a.skipped ? 'OMITIDO' : a.passed ? 'OK' : 'FALLO'
      const color = a.skipped ? '#64748b' : a.passed ? '#15803d' : '#b91c1c'
      return `<tr><td>${escapeHtml(a.label)}</td><td style="font-weight:700;color:${color}">${badge}</td><td>${escapeHtml(a.expected)}</td><td>${escapeHtml(a.actual)}</td></tr>`
    })
    .join('\n')

  const timelineHtml = report.timeline
    .map(
      (ev) =>
        `<tr><td><code>${escapeHtml(ev.timestamp)}</code></td><td>${escapeHtml(ev.role)}</td><td>${escapeHtml(ev.channel)}</td><td>${escapeHtml(ev.phase)}</td><td>${escapeHtml(ev.action)}</td><td>${escapeHtml(ev.status)}</td></tr>`,
    )
    .join('\n')

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(report.scenarioId)} — AutaMedica Clinical Operations Simulator</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 24px; color: #0f172a; background: #f8fafc; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; margin-bottom: 18px; }
    .kpis { display: flex; gap: 16px; flex-wrap: wrap; }
    .kpi { flex: 1 1 180px; background: #f1f5f9; border-radius: 10px; padding: 14px; }
    .kpi strong { display: block; font-size: 28px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
    th { background: #f1f5f9; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; color: #fff; font-weight: 700; font-size: 12px; background: ${statusColor}; }
  </style>
</head>
<body>
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
      <div>
        <h1 style="margin:0">${escapeHtml(report.scenarioId)}</h1>
        <p style="margin:6px 0 0;color:#475569">Escenario: <strong>${escapeHtml(report.scenarioTitle)}</strong> (${escapeHtml(report.country)} &middot; ${escapeHtml(report.targetEnvironment)} &middot; ${escapeHtml(report.executionMode)})</p>
        <p style="margin:4px 0 0;font-size:12px;color:#64748b">Correlation ID: <code>${escapeHtml(report.correlationId)}</code></p>
      </div>
      <span class="badge">${escapeHtml(report.status)}</span>
    </div>
    <div class="kpis" style="margin-top:16px">
      <div class="kpi"><strong>${report.criticalFailures}</strong><span>Fallos cr&iacute;ticos</span></div>
      <div class="kpi"><strong>${report.completedConsultations}</strong><span>Consultas completadas</span></div>
      <div class="kpi"><strong>${report.durationMs} ms</strong><span>Duraci&oacute;n</span></div>
    </div>
  </div>
  <div class="card">
    <h2 style="margin-top:0">Hitos de la Consulta</h2>
    <ul>${milestonesHtml}</ul>
  </div>
  <div class="card">
    <h2 style="margin-top:0">Controles Cl&iacute;nicos Autom&aacute;ticos</h2>
    <table><thead><tr><th>Control</th><th>Estado</th><th>Esperado</th><th>Resultado</th></tr></thead><tbody>${assertionsHtml}</tbody></table>
  </div>
  <div class="card">
    <h2 style="margin-top:0">Timeline Correlacionado</h2>
    <table><thead><tr><th>Timestamp</th><th>Rol</th><th>Canal</th><th>Fase</th><th>Acci&oacute;n</th><th>Estado</th></tr></thead><tbody>${timelineHtml}</tbody></table>
  </div>
</body>
</html>`
}

export function writeSimulationReportArtifacts(
  report: SimulationReport,
  reportDir: string,
): WrittenReportArtifacts {
  const absDir = resolve(process.cwd(), reportDir)
  mkdirSync(absDir, { recursive: true })

  const safeId = report.scenarioId.replace(/[^a-zA-Z0-9._-]/g, '_')
  const jsonPath = resolve(absDir, `${safeId}.json`)
  const markdownPath = resolve(absDir, `${safeId}.md`)
  const htmlPath = resolve(absDir, `${safeId}.html`)

  writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8')
  writeFileSync(markdownPath, renderMarkdownReport(report), 'utf8')
  writeFileSync(htmlPath, renderHtmlReport(report), 'utf8')

  return { jsonPath, markdownPath, htmlPath }
}
