#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const matrixPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/qa/matriz-cobertura.json');
const requiredAxes = {
  actor: ['paciente', 'medico', 'farmacia', 'admin', 'invitado_anonimo'],
  country: ['AR', 'BR'],
  actor_state: ['completo', 'incompleto', 'sin_verificar', 'suspendido', 'sin_sello', 'sin_firma', 'care_country_null', 'cuenta_fresca'],
  system_state: ['externo_caido', 'externo_lento', 'red_lenta', 'sesion_expirada'],
  result: ['exito_completo', 'bloqueo_accionable_idioma_correcto', 'error_sentry_auditoria'],
};
const requiredFunctions = [
  'registro_onboarding', 'guardia_despacho', 'videoconsulta_webrtc', 'pagos', 'receta_ar', 'certificado_ar',
  'receta_br_memed', 'vademecum_seguridad', 'portales_errores', 'seguridad', 'notificaciones', 'android',
];
const allowedDispositions = new Set(['automatizado', 'manual', 'no_aplica', 'brecha']);
const requiredDispositions = [...allowedDispositions];
const requireApto = process.argv.includes('--require-apto');
const errors = [];
const fail = (message) => errors.push(message);

function sameValues(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length && expected.every((value) => actual.includes(value));
}

function cartesian(axes) {
  let rows = [{}];
  for (const [axis, values] of Object.entries(axes)) {
    rows = rows.flatMap((row) => values.map((value) => ({ ...row, [axis]: value })));
  }
  return rows;
}

function selectorMatches(selector, cell, axes) {
  return Object.keys(axes).every((axis) => {
    const selected = selector[axis];
    return selected === '*' || (Array.isArray(selected) && selected.includes(cell[axis]));
  });
}

function validateEvidence(rule, functionId, ruleIndex) {
  const prefix = `${functionId}.coverage[${ruleIndex}]`;
  if (!allowedDispositions.has(rule.disposition)) {
    fail(`${prefix}: disposición ausente o desconocida`);
    return;
  }
  if (rule.disposition === 'brecha' || rule.disposition === 'no_aplica') {
    if (typeof rule.reason !== 'string' || rule.reason.trim().length < 12) fail(`${prefix}: requiere motivo escrito (mínimo 12 caracteres)`);
    if (requireApto && rule.disposition === 'brecha') fail(`${prefix}: brecha pendiente bloquea APTO`);
  }
  if (rule.disposition === 'automatizado') {
    if (typeof rule.evidence_path !== 'string' || !rule.evidence_path.trim()) fail(`${prefix}: falta evidence_path`);
    if (typeof rule.test_command !== 'string' || !rule.test_command.trim()) fail(`${prefix}: falta test_command de CI`);
    if (rule.evidence_path) {
      try {
        execFileSync('git', ['cat-file', '-e', `HEAD:${rule.evidence_path}`], { stdio: 'ignore' });
      } catch {
        fail(`${prefix}: evidence_path no existe en el commit: ${rule.evidence_path}`);
      }
    }
  }
  if (rule.disposition === 'manual') {
    if (typeof rule.evidence_path !== 'string' || !rule.evidence_path.trim()) fail(`${prefix}: falta referencia durable de evidencia manual`);
    const parsedDate = typeof rule.evidence_date === 'string' ? new Date(`${rule.evidence_date}T00:00:00Z`) : null;
    const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === rule.evidence_date;
    if (typeof rule.evidence_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rule.evidence_date) || !validDate) {
      fail(`${prefix}: evidence_date debe ser una fecha válida AAAA-MM-DD`);
    }
    if (rule.evidence_path) {
      try {
        execFileSync('git', ['cat-file', '-e', `HEAD:${rule.evidence_path}`], { stdio: 'ignore' });
      } catch {
        fail(`${prefix}: evidencia manual no existe en el commit: ${rule.evidence_path}`);
      }
    }
  }
}

try {
  const matrix = JSON.parse(await readFile(matrixPath, 'utf8'));
  if (matrix.schema_version !== 1) fail('schema_version debe ser 1');
  for (const [axis, expected] of Object.entries(requiredAxes)) {
    if (!sameValues(matrix.axes?.[axis], expected)) fail(`eje ${axis}: valores ausentes, duplicados o inesperados`);
  }
  if (Object.keys(matrix.axes ?? {}).length !== Object.keys(requiredAxes).length) fail('axes contiene ejes desconocidos');
  if (!sameValues(matrix.dispositions, requiredDispositions)) fail('dispositions debe enumerar las cuatro clasificaciones permitidas');

  const functionIds = (matrix.functions ?? []).map((entry) => entry.id);
  if (new Set(functionIds).size !== functionIds.length) fail('id de función duplicado');
  if (!sameValues(functionIds, requiredFunctions)) fail('la lista de funciones no coincide con las 12 funciones QA obligatorias');

  const cells = cartesian(requiredAxes);
  const declaredCaseIds = new Set((matrix.functions ?? []).flatMap((entry) => (entry.permanent_cases ?? [])
    .filter((testCase) => typeof testCase !== 'string')
    .map((testCase) => testCase.id)));
  let gapCells = 0;
  let noApplicableCells = 0;
  let automatedCells = 0;
  let manualCells = 0;
  for (const entry of matrix.functions ?? []) {
    if (!Array.isArray(entry.scope) || entry.scope.length === 0) fail(`${entry.id}: scope vacío`);
    if (!Array.isArray(entry.coverage) || entry.coverage.length === 0) {
      fail(`${entry.id}: no declara reglas; todas sus celdas están vacías`);
      continue;
    }
    entry.coverage.forEach((rule, index) => {
      const selector = rule.selector ?? {};
      if (Object.keys(selector).length !== Object.keys(requiredAxes).length || Object.keys(requiredAxes).some((axis) => !(axis in selector))) {
        fail(`${entry.id}.coverage[${index}]: selector debe declarar todos los ejes`);
      }
      for (const [axis, selected] of Object.entries(selector)) {
        if (selected !== '*' && (!Array.isArray(selected) || selected.length === 0 || selected.some((value) => !requiredAxes[axis]?.includes(value)))) {
          fail(`${entry.id}.coverage[${index}]: selector inválido para ${axis}`);
        }
      }
      validateEvidence(rule, entry.id, index);
    });

    let uncoveredCells = 0;
    let overlappingCells = 0;
    const examples = [];
    for (const cell of cells) {
      const matching = entry.coverage.filter((rule) => selectorMatches(rule.selector ?? {}, cell, requiredAxes));
      if (matching.length === 0) {
        uncoveredCells++;
        if (examples.length < 3) examples.push(JSON.stringify(cell));
      }
      if (matching.length > 1) {
        overlappingCells++;
        if (examples.length < 3) examples.push(`${matching.length} reglas: ${JSON.stringify(cell)}`);
      }
      if (matching.length === 1) {
        if (matching[0].disposition === 'brecha') gapCells++;
        if (matching[0].disposition === 'no_aplica') noApplicableCells++;
        if (matching[0].disposition === 'automatizado') automatedCells++;
        if (matching[0].disposition === 'manual') manualCells++;
      }
    }
    if (uncoveredCells) fail(`${entry.id}: ${uncoveredCells} celdas sin clasificar; ejemplos: ${examples.join('; ')}`);
    if (overlappingCells) fail(`${entry.id}: ${overlappingCells} celdas con reglas superpuestas; ejemplos: ${examples.join('; ')}`);
    for (const candidate of entry.observed_test_candidates ?? []) {
      try {
        execFileSync('git', ['cat-file', '-e', `HEAD:${candidate}`], { stdio: 'ignore' });
      } catch {
        fail(`${entry.id}: candidato inventariado no existe en el commit: ${candidate}`);
      }
    }
    for (const testCase of entry.permanent_cases ?? []) {
      if (typeof testCase === 'string') {
        if (!declaredCaseIds.has(testCase)) fail(`${entry.id}: referencia a caso permanente inexistente (${testCase})`);
        continue;
      }
      for (const field of ['id', 'baseline', 'regression_contract', 'status', 'reason']) {
        if (typeof testCase[field] !== 'string' || !testCase[field].trim()) fail(`${entry.id}: caso permanente incompleto (${field})`);
      }
      if (testCase.status !== 'brecha' && testCase.status !== 'automatizado') fail(`${entry.id}: estado de caso permanente inválido (${testCase.id})`);
      if (requireApto && testCase.status === 'brecha') fail(`${entry.id}: caso permanente ${testCase.id} sigue pendiente`);
    }
  }

  if (errors.length) {
    process.stderr.write(`QA matrix validation failed (${errors.length}):\n${errors.map((error) => `- ${error}`).join('\n')}\n`);
    process.exitCode = 1;
  } else {
    const perFunction = cells.length;
    process.stdout.write(`QA matrix structurally complete: ${matrix.functions.length} functions, ${perFunction * matrix.functions.length} classified cells (${automatedCells} automated, ${manualCells} manual, ${noApplicableCells} not applicable, ${gapCells} gaps).\n`);
    if (gapCells) process.stdout.write('Readiness: NO APTO (explicit coverage gaps remain).\n');
  }
} catch (error) {
  process.stderr.write(`QA matrix validation failed: ${error instanceof Error ? error.message : 'unknown_error'}\n`);
  process.exitCode = 1;
}
