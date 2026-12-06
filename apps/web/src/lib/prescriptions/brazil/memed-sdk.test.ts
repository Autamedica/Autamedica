// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ observe: vi.fn() }));
vi.mock('@/lib/supabase-browser', () => ({ getBrowserSupabaseClient: () => ({ auth: { onAuthStateChange: mocks.observe } }) }));
vi.mock('@autamedica/shared', () => ({ logger: { warn: vi.fn() } }));

let initialized: (module: { name: string }) => void;
let events: Record<string, (payload: Record<string, unknown>) => void>;
let authChanged: (event: string, session: { user: { id: string } } | null) => void;
const command = vi.fn(async (_module: string, _command: string, _data?: Record<string, unknown>) => undefined);

beforeEach(() => {
  vi.resetModules(); vi.restoreAllMocks(); vi.clearAllMocks();
  vi.spyOn(HTMLScriptElement.prototype, 'src', 'set').mockImplementation(() => undefined); document.head.innerHTML = ''; events = {};
  mocks.observe.mockImplementation((callback) => { authChanged = callback; });
  Object.assign(window, {
    MdSinapsePrescricao: { event: { add: (_event: string, callback: typeof initialized) => { initialized = callback; } } },
    MdHub: { command: { send: command }, module: { show: vi.fn(), hide: vi.fn(async () => undefined) },
      event: { add: (name: string, callback: (payload: Record<string, unknown>) => void) => { events[name] = callback; } } },
  });
});

async function ready() {
  const sdk = await import('./memed-sdk');
  const loading = sdk.ensureMemedScript('synthetic-token', 'https://partners.memed.com.br/integration.js', 'doctor-user');
  document.querySelector('script')?.dispatchEvent(new Event('load'));
  initialized({ name: 'plataforma.prescricao' }); await loading;
  return sdk;
}

describe('Memed SDK lifecycle', () => {
  it('loads one script and installs one auth observer across repeated opens', async () => {
    const sdk = await ready();
    await sdk.ensureMemedScript('synthetic-token', 'https://partners.memed.com.br/integration.js', 'doctor-user');
    const scripts = document.querySelectorAll('#memed-prescricao-script');
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.getAttribute('data-color')).toBe('#0284C7');
    expect(mocks.observe).toHaveBeenCalledTimes(1);
  });
  it('routes events only to the latest mounted widget and clears callbacks on close', async () => {
    const sdk = await ready(); const previous = vi.fn(); const current = vi.fn();
    const clearOld = sdk.setMemedCallbacks(previous, vi.fn());
    const clearCurrent = sdk.setMemedCallbacks(current, vi.fn()); clearOld();
    events.prescricaoImpressa({ prescricao: { prescriptionUuid: 'rx-test' } });
    expect(current).toHaveBeenCalledWith('rx-test'); expect(previous).not.toHaveBeenCalled();
    clearCurrent(); events.prescricaoImpressa({ prescricao: { id: 'other-rx' } });
    expect(current).toHaveBeenCalledTimes(1);
    await sdk.ensureMemedScript('synthetic-token', 'https://partners.memed.com.br/integration.js', 'doctor-user');
  });
  it('uses the Memed REST prescription ID from a saved full document, not its UUID', async () => {
    const sdk = await ready();
    const onIssued = vi.fn();
    sdk.setMemedCallbacks(onIssued, vi.fn());
    events.prescricaoImpressa({
      prescricao: {
        prescriptionUuid: 'rx-uuid-only-for-reference',
        documents: [
          { type: 'individual', status: 'saved', prescription_id: 901 },
          { type: 'full', status: 'saved', prescription_id: 902 },
        ],
      },
    });
    expect(onIssued).toHaveBeenCalledTimes(1);
    expect(onIssued).toHaveBeenCalledWith('902');
    events.prescricaoImpressa({ prescricao: { id: 903, prescriptionUuid: 'rx-another-uuid' } });
    expect(onIssued).toHaveBeenLastCalledWith('903');
  });
  it('clears provider storage on actual logout and blocks reuse until reload', async () => {
    const sdk = await ready(); authChanged('SIGNED_OUT', null);
    expect(command).toHaveBeenCalledWith('plataforma.sdk', 'logout');
    await expect(sdk.ensureMemedScript('synthetic-token', 'https://partners.memed.com.br/integration.js', 'doctor-user'))
      .rejects.toThrow('Sessão encerrada');
  });
  it('keeps Memed active on null INITIAL_SESSION when auth lives in HttpOnly WebView cookies', async () => {
    const sdk = await ready();
    authChanged('INITIAL_SESSION', null);
    expect(command).not.toHaveBeenCalledWith('plataforma.sdk', 'logout');
    await expect(
      sdk.ensureMemedScript('synthetic-token', 'https://partners.memed.com.br/integration.js', 'doctor-user'),
    ).resolves.toBeUndefined();
  });
  it('rejects account switches and token rotation rather than reusing stale identity', async () => {
    const sdk = await ready();
    await expect(sdk.ensureMemedScript('synthetic-token', 'https://partners.memed.com.br/integration.js', 'other-user'))
      .rejects.toThrow('sessão Memed foi alterada');
    await expect(sdk.ensureMemedScript('rotated-token', 'https://partners.memed.com.br/integration.js', 'doctor-user'))
      .rejects.toThrow('sessão Memed foi alterada');
  });
  it('never loads scripts from arbitrary Memed paths', async () => {
    const sdk = await import('./memed-sdk');
    await expect(sdk.ensureMemedScript('synthetic-token', 'https://partners.memed.com.br/other.js', 'doctor-user'))
      .rejects.toThrow('não autorizada');
    expect(document.querySelector('script')).toBeNull();
  });
  it('locks backend patient identity and requires signing before opening', async () => {
    const sdk = await ready();
    await sdk.openMemedPatient({ idExterno: 'synthetic-patient', nome: 'Synthetic Patient',
      cpf: '52998224725', data_nascimento: '01/01/2000', sexo: 'Feminino' }, () => true);
    expect(command.mock.calls[0]).toEqual(['plataforma.prescricao', 'setFeatureToggle', {
      deletePatient: false, removePatient: false, editPatient: false,
      editIdentification: false, dropdownSync: false, historyPrescription: false,
      conclusionModalEdit: false, forceSign: true,
      setAllowedSignatureProviders: ['certisign', 'evaltec', 'lacuna', 'soluti', 'dinamo', 'vidaas', 'safeid'],
      allowShareModal: false,
    }]);
    expect(command.mock.calls[1][1]).toBe('setPaciente');
  });
  it('keeps forceSign and opens the widget when the optional provider allowlist is rejected', async () => {
    const sdk = await ready();
    command.mockRejectedValueOnce(new Error('unsupported optional feature toggle'));
    await sdk.openMemedPatient({ idExterno: 'synthetic-patient', nome: 'Synthetic Patient',
      cpf: '52998224725', data_nascimento: '01/01/2000', sexo: 'Feminino' }, () => true);
    expect(command).toHaveBeenCalledTimes(3);
    expect(command.mock.calls[0][1]).toBe('setFeatureToggle');
    expect(command.mock.calls[0][2]).toMatchObject({ forceSign: true, setAllowedSignatureProviders: expect.any(Array) });
    expect(command.mock.calls[1][1]).toBe('setFeatureToggle');
    expect(command.mock.calls[1][2]).toMatchObject({ forceSign: true });
    expect(command.mock.calls[1][2]).not.toHaveProperty('setAllowedSignatureProviders');
    expect(command.mock.calls[2][1]).toBe('setPaciente');
    expect((await import('@autamedica/shared')).logger.warn).toHaveBeenCalledWith(
      '[memed-sdk] signature-provider allowlist was rejected; retrying required prescription toggles',
      expect.objectContaining({ code: 'memed_signature_provider_toggle_unsupported' }),
    );
  });

  it('never opens a stale patient after a selection change', async () => {
    const sdk = await ready();
    await sdk.openMemedPatient({ idExterno: 'synthetic-patient', nome: 'Synthetic Patient',
      cpf: '52998224725', data_nascimento: '01/01/2000', sexo: 'Feminino' }, () => false);
    expect(command).not.toHaveBeenCalled();
  });

  it('hides a late-opening module when the widget closes during show', async () => {
    const sdk = await ready(); const hub = sdk.getMemedHub();
    if (!hub) throw new Error('mock SDK missing');
    let resolveShow: () => void = () => undefined;
    let current = true;
    vi.spyOn(hub.module, 'show').mockImplementation(() => new Promise<void>((resolve) => { resolveShow = resolve; }));
    const opening = sdk.openMemedPatient({ idExterno: 'synthetic-patient', nome: 'Synthetic Patient',
      cpf: '52998224725', data_nascimento: '01/01/2000', sexo: 'Feminino' }, () => current);
    await vi.waitFor(() => expect(hub.module.show).toHaveBeenCalled());
    current = false; resolveShow(); await opening;
    expect(hub.module.hide).toHaveBeenCalledWith('plataforma.prescricao');
  });

  it('extracts the saved full numeric prescription ID in prescricaoExcluida just like prescricaoImpressa', async () => {
    const sdk = await ready();
    const onDeleted = vi.fn();
    sdk.setMemedCallbacks(vi.fn(), onDeleted);
    events.prescricaoExcluida({
      prescricao: {
        prescriptionUuid: 'uuid-should-not-win',
        documents: [{ type: 'full', status: 'saved', prescription_id: 955 }],
      },
    });
    expect(onDeleted).toHaveBeenCalledWith('955');
  });

});
