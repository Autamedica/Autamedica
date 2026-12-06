import { logger } from '@autamedica/shared';
import { getBrowserSupabaseClient } from '@/lib/supabase-browser';
import type { MemedPatient } from './memed-patient';

interface MemedHub {
  command: { send: (module: string, command: string, data?: Record<string, unknown>) => Promise<unknown> };
  module: { show: (module: string) => Promise<unknown>; hide?: (module: string) => Promise<unknown> };
  event: { add: (name: string, callback: (payload: Record<string, unknown>) => void) => void };
}
interface MemedCore {
  event: { add: (name: string, callback: (module: { name?: string }) => void) => void };
}

const SCRIPT_ID = 'memed-prescricao-script';
const MODULE_NAME = 'plataforma.prescricao';
const DEFAULT_SIGNATURE_PROVIDERS = [
  'certisign', 'evaltec', 'lacuna', 'soluti', 'dinamo', 'vidaas', 'safeid',
] as const;

/**
 * Memed's REST /prescricoes/{id} and /url-document/full routes use the
 * provider's prescription ID. It is distinct from prescriptionUuid (UUID).
 * Prefer the ID associated with a saved full document in prescricaoImpressa.
 */
function numericPrescriptionId(value: unknown): string | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : null;
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) ? value : null;
}

function issuedPrescriptionId(event: Record<string, unknown>): string | null {
  const p = event.prescricao !== null && typeof event.prescricao === 'object' &&
    !Array.isArray(event.prescricao) ? event.prescricao as Record<string, unknown> : event;
  const documents = Array.isArray(p.documents) ? p.documents : [];
  for (const item of documents) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue;
    const doc = item as Record<string, unknown>;
    if (doc.type !== 'full' || doc.status !== 'saved') continue;
    const id = numericPrescriptionId(doc.prescription_id);
    if (id) return id;
  }
  const providerId = numericPrescriptionId(p.id) ?? numericPrescriptionId(event.id);
  if (providerId) return providerId;
  // Backward-compatible fallback for legacy provider events with no numeric ID.
  const legacy = p.prescriptionUuid ?? event.prescriptionUuid;
  return typeof legacy === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(legacy) ? legacy : null;
}

// Memed mandates a singleton script/listeners in SPA sessions.
let scriptPromise: Promise<void> | null = null;
let scriptToken: string | null = null;
let scriptUserId: string | null = null;
let authObserverInstalled = false;
let sessionInvalidated = false;
let moduleInitialized = false;
let eventListenersRegistered = false;
let activeOnIssued: ((id: string) => void) | null = null;
let activeOnDeleted: ((id: string) => void) | null = null;
let opening: Promise<void> = Promise.resolve();

export function getMemedHub(): MemedHub | undefined {
  return (window as unknown as { MdHub?: MemedHub }).MdHub;
}
function getCore(): MemedCore | undefined {
  return (window as unknown as { MdSinapsePrescricao?: MemedCore }).MdSinapsePrescricao;
}

export function ensureMemedScript(token: string, scriptUrl: string, userId: string): Promise<void> {
  if (sessionInvalidated) return Promise.reject(new Error('Sessão encerrada. Recarregue a página antes de prescrever.'));
  if ((scriptUserId && scriptUserId !== userId) || (scriptToken && scriptToken !== token)) {
    return Promise.reject(new Error('A sessão Memed foi alterada. Recarregue a página para autenticar novamente.'));
  }
  if (moduleInitialized && getMemedHub()) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  // Only load a documented Memed script over HTTPS.
  const url = new URL(scriptUrl);
  if (!['https://partners.memed.com.br/integration.js',
    'https://integrations.memed.com.br/modulos/plataforma.sinapse-prescricao/build/sinapse-prescricao.min.js'].includes(url.href)) {
    return Promise.reject(new Error('URL do módulo Memed não autorizada.'));
  }

  scriptToken = token;
  scriptUserId = userId;
  if (!authObserverInstalled) {
    getBrowserSupabaseClient().auth.onAuthStateChange((event, session) => {
      if (event !== 'SIGNED_OUT' && session?.user.id === scriptUserId) return;
      // HttpOnly server-exchanged cookies (Android WebView) are invisible to browser JS,
      // so INITIAL_SESSION emits session=null even when the server session is valid.
      if (!session && event !== 'SIGNED_OUT') return;
      sessionInvalidated = true;
      activeOnIssued = null;
      activeOnDeleted = null;
      const hub = getMemedHub();
      void hub?.module.hide?.(MODULE_NAME).catch(() => undefined);
      // Supabase callbacks must not await other SDK work under the auth lock.
      void hub?.command.send('plataforma.sdk', 'logout').catch(() => undefined);
      moduleInitialized = false;
      scriptPromise = Promise.reject(new Error('Sessão encerrada. Recarregue a página antes de prescrever.'));
      void scriptPromise.catch(() => undefined);
    });
    authObserverInstalled = true;
  }
  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.type = 'text/javascript';
    script.src = url.href;
    script.setAttribute('data-token', token);
    script.setAttribute('data-color', '#0284C7');
    script.referrerPolicy = 'no-referrer';
    const timer = window.setTimeout(() => {
      reject(new Error('A Memed não iniciou no prazo esperado. Recarregue a página para tentar novamente.'));
    }, 15000);

    script.onload = () => {
      const core = getCore();
      if (!core?.event) {
        window.clearTimeout(timer);
        reject(new Error('Módulo Memed não disponibilizou a API de eventos.'));
        return;
      }
      core.event.add('core:moduleInit', (module) => {
        if (module.name !== MODULE_NAME) return;
        const hub = getMemedHub();
        if (sessionInvalidated) {
          window.clearTimeout(timer);
          void hub?.command.send('plataforma.sdk', 'logout').catch(() => undefined);
          reject(new Error('Sessão encerrada. Recarregue a página antes de prescrever.'));
          return;
        }
        if (!hub?.event || !hub.command || !hub.module) {
          reject(new Error('MdHub indisponível.'));
          return;
        }
        if (!eventListenersRegistered) {
          hub.event.add('prescricaoImpressa', (data) => {
            const id = issuedPrescriptionId(data);
            if (id && activeOnIssued) activeOnIssued(id);
          });
          hub.event.add('prescricaoExcluida', (data) => {
            const id = issuedPrescriptionId(data);
            if (id && activeOnDeleted) {
              activeOnDeleted(id);
            }
          });
          eventListenersRegistered = true;
        }
        window.clearTimeout(timer);
        moduleInitialized = true;
        resolve();
      });
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      scriptPromise = null;
      scriptToken = null;
      script.remove();
      reject(new Error('Falha ao carregar o módulo Memed.'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function setMemedCallbacks(onIssued: (id: string) => void, onDeleted: (id: string) => void): () => void {
  activeOnIssued = onIssued;
  activeOnDeleted = onDeleted;
  return () => {
    if (activeOnIssued === onIssued) activeOnIssued = null;
    if (activeOnDeleted === onDeleted) activeOnDeleted = null;
  };
}

export function openMemedPatient(
  patient: MemedPatient,
  isCurrent: () => boolean,
  configuredSignatureProviders?: readonly string[],
  certificateDraft?: Record<string, unknown> | null,
): Promise<void> {
  const task = opening.then(async () => {
    const current = () => !sessionInvalidated && isCurrent();
    if (!current()) return;
    const hub = getMemedHub();
    if (!hub) throw new Error('Módulo Memed indisponível.');
    const configured = (configuredSignatureProviders ?? []).filter((provider) =>
      typeof provider === 'string' && /^[a-z][a-z0-9_-]{1,31}$/.test(provider),
    );
    const signatureProviders = Array.from(new Set([...DEFAULT_SIGNATURE_PROVIDERS, ...configured]));
    // Memed documents setAllowedSignatureProviders as a setFeatureToggle
    // property (not a standalone MdHub command). If a tenant SDK rejects that
    // optional property, retry without it; forceSign remains mandatory.
    const requiredFeatureToggles = {
      deletePatient: false, removePatient: false, editPatient: false,
      editIdentification: false, dropdownSync: false, historyPrescription: false,
      conclusionModalEdit: false, forceSign: true,
      allowShareModal: false,
    };
    try {
      await hub.command.send(MODULE_NAME, 'setFeatureToggle', {
        ...requiredFeatureToggles,
        setAllowedSignatureProviders: signatureProviders,
      });
    } catch (error) {
      logger.warn('[memed-sdk] signature-provider allowlist was rejected; retrying required prescription toggles', {
        code: 'memed_signature_provider_toggle_unsupported',
        error: error instanceof Error ? error.message : 'unknown',
      });
      await hub.command.send(MODULE_NAME, 'setFeatureToggle', requiredFeatureToggles);
    }
    if (!current()) return;
    const diagnosis = certificateDraft?.hideDiagnosis === true ? ''
      : typeof certificateDraft?.diagnosis === 'string' ? certificateDraft.diagnosis.trim() : '';
    const clinicalHistory = diagnosis ? `Diagnóstico registrado no rascunho: ${diagnosis}`.slice(0, 2000) : '';
    await hub.command.send(MODULE_NAME, 'setPaciente', {
      ...patient,
      ...(clinicalHistory ? { historia_clinica: clinicalHistory } : {}),
    });
    if (!current()) return;
    if (certificateDraft) {
      // MdHub's addItem command accepts free-text items with nome/descricao/posologia.
      // Keep diagnosis in the physician-reviewed signed content; CID is supplied
      // by the backend only when the patient requested its disclosure.
      const lines = [
        typeof certificateDraft.daysOfRest === 'number' && certificateDraft.daysOfRest > 0
          ? `Afastamento: ${certificateDraft.daysOfRest} dia(s)` : null,
        typeof certificateDraft.restHours === 'number' && certificateDraft.restHours > 0
          ? `Afastamento: ${certificateDraft.restHours} hora(s)` : null,
        typeof certificateDraft.startDate === 'string' ? `Início: ${certificateDraft.startDate}` : null,
        typeof certificateDraft.endDate === 'string' ? `Fim: ${certificateDraft.endDate}` : null,
        typeof certificateDraft.cid10Code === 'string' && certificateDraft.cid10Code.trim()
          ? `CID-10 solicitado pelo paciente: ${certificateDraft.cid10Code.trim()}` : null,
        typeof certificateDraft.treatment === 'string' && certificateDraft.treatment.trim()
          ? `Tratamento: ${certificateDraft.treatment.trim()}` : null,
        typeof certificateDraft.observations === 'string' && certificateDraft.observations.trim()
          ? `Observações: ${certificateDraft.observations.trim()}` : null,
      ].filter((line): line is string => Boolean(line)).join('\n').slice(0, 4000);
      if (lines) {
        await hub.command.send(MODULE_NAME, 'addItem', {
          id: null,
          nome: 'Atestado médico',
          descricao: typeof certificateDraft.certificateType === 'string' ? certificateDraft.certificateType : 'Atestado médico',
          posologia: lines,
        });
      }
      if (!current()) return;
    }
    await hub.module.show(MODULE_NAME);
    if (!current()) await hub.module.hide?.(MODULE_NAME);
  });
  opening = task.catch(() => undefined);
  return task;
}
