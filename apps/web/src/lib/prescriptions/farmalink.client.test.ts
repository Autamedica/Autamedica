import { afterEach, describe, expect, it, vi } from 'vitest';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import {
  FARMALINK_DEFAULT_GRANT_TYPE,
  FARMALINK_DEFAULT_RECETA_BASE_PATH,
  FARMALINK_DEFAULT_SCOPE,
  FARMALINK_DEFAULT_TOKEN_PATH,
  FARMALINK_PRODUCTION_BASE_URL,
  FarmalinkClient,
  FarmalinkHttpError,
  buildFarmalinkTokenRequest,
  extractFarmalinkAltaResult,
  resolveFarmalinkConfig,
} from './farmalink.client';
import type { FarmalinkAltaRecetaRequest, FarmalinkClientConfig } from './farmalink.types';

const config: FarmalinkClientConfig = {
  baseUrl: 'https://test-servicios.farmalink.com.ar',
  tokenPath: '/api/oauth/token/generate',
  recetaBasePath: '/api/recetaElect/v3',
  oauthUsername: 'app-user',
  oauthPassword: 'app-password',
  basicUser: 'basic-user',
  basicPassword: 'basic-password',
  scope: 'Switch.RecetaElectRest',
  grantType: 'PASSWORD',
};

const altaRequest: FarmalinkAltaRecetaRequest = {
  altaRecetaElectRq: {
    infoCabeceraRq: {
      idOrganizacion: '100',
      tipoOrganizacion: 'NMD',
      ipOrigen: '8.8.8.8',
      infoBrowser: '',
    },
    recElectronica: {
      fechaVigenciaDesde: '2026-05-18',
      fechaVigenciaHasta: '2026-06-17',
      tipoTratamiento: 'N',
      afiliado: {
        nombre: 'Maria',
        apellido: 'Gonzalez',
        sexo: 'F',
        fechaNacimiento: '1990-06-14',
        tipoDocumento: 'DN',
        numeroDocumento: 30123456,
        datosOfuscado: 'N',
        credencial: {
          codEntidad: 7100,
          pan: '12345678',
          plan: 'NO POSEE',
        },
      },
      medico: {
        nombre: 'Eduardo',
        apellido: 'Marques',
        sexo: 'M',
        fechaNacimiento: '1980-01-01',
        tipoDocumento: 'DN',
        numeroDocumento: 22333444,
        domicilioAtencion: 'Av. Santa Fe 1500, CABA',
        matricula: {
          tipo: 'MN',
          provincia: 'C',
          numero: '123456',
        },
      },
      detalleRecElectronica: {
        item: [{
          cantidad: 1,
          codProducto: '00123',
          codDroga: '00001',
          textoGenerico: 'AMOXICILINA 500 MG COMPRIMIDOS',
        }],
      },
    },
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('FarmalinkClient', () => {
  afterEach(() => {
    resetRuntimeEnvCache();
    vi.restoreAllMocks();
  });

  it('resolves configuration from Cloudflare runtime env without exposing secrets', () => {
    primeRuntimeEnv({
      FARMALINK_ENABLED: 'true',
      FARMALINK_OAUTH_USERNAME: 'runtime-user',
      FARMALINK_OAUTH_PASSWORD: 'runtime-pass',
      FARMALINK_BASIC_USER: 'basic-user',
      FARMALINK_BASIC_PASSWORD: 'basic-pass',
      FARMALINK_SCOPE: 'Switch.RecetaElectRest',
    });

    expect(resolveFarmalinkConfig()).toMatchObject({
      enabled: true,
      baseUrl: 'https://test-servicios.farmalink.com.ar',
      tokenPath: '/api/oauth/token/generate',
      recetaBasePath: '/api/recetaElect/v3',
      oauthUsername: 'runtime-user',
      scope: 'Switch.RecetaElectRest',
      missing: [],
    });
  });

  it('does not fall back to the TEST endpoint when production base URL is missing', () => {
    const resolved = resolveFarmalinkConfig({
      NODE_ENV: 'production',
      FARMALINK_ENABLED: 'true',
      FARMALINK_OAUTH_USERNAME: 'runtime-user',
      FARMALINK_OAUTH_PASSWORD: 'runtime-pass',
      FARMALINK_BASIC_USER: 'basic-user',
      FARMALINK_BASIC_PASSWORD: 'basic-pass',
    });
    expect(resolved.baseUrl).toBe('');
    expect(resolved.missing).toContain('FARMALINK_BASE_URL');
  });

  it('generates a token and calls altaReceta with Bearer authorization', async () => {
    const fetchMock: any = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        access_token: 'token-123',
        token_type: 'Bearer',
        expires_in: 3600,
      }))
      .mockResolvedValueOnce(jsonResponse({
        altaRecetaElectRs: {
          respuesta: {
            codigo: '00',
            descripcion: 'OK',
            referencia: '150558326083',
          },
          recElectronica: {
            nroRecElectronica: '9600000002762',
            cuir: '',
          },
        },
      }));

    const client = new FarmalinkClient({ ...config, fetch: fetchMock });
    const result = await client.altaReceta(altaRequest);

    expect(result).toMatchObject({
      approved: true,
      responseCode: '00',
      nroRecElectronica: '9600000002762',
      reference: '150558326083',
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://test-servicios.farmalink.com.ar/api/oauth/token/generate',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: `Basic ${Buffer.from('basic-user:basic-password').toString('base64')}`,
          grant_type: 'PASSWORD',
          username: 'app-user',
          password: 'app-password',
          scope: 'Switch.RecetaElectRest',
        }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://test-servicios.farmalink.com.ar/api/recetaElect/v3/altaReceta',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
          'content-type': 'application/json',
        }),
        body: JSON.stringify(altaRequest),
      }),
    );
  });

  it('caches access tokens until they are near expiration', async () => {
    const fetchMock: any = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: 'token-123', expires_in: 3600 }))
      .mockImplementation(() => Promise.resolve(jsonResponse({
        altaRecetaElectRs: {
          respuesta: { codigo: '00', descripcion: 'OK' },
          recElectronica: { nroRecElectronica: '9600000002762' },
        },
      })));
    const client = new FarmalinkClient({ ...config, fetch: fetchMock });

    await client.altaReceta(altaRequest);
    await client.altaReceta(altaRequest);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/token/generate'))).toHaveLength(1);
  });

  it('throws a typed HTTP error with the parsed response body', async () => {
    const fetchMock: any = vi.fn().mockResolvedValueOnce(jsonResponse({ error: 'bad_credentials' }, 401));
    const client = new FarmalinkClient({ ...config, fetch: fetchMock });

    await expect(client.generateAccessToken()).rejects.toMatchObject({
      name: 'FarmalinkHttpError',
      status: 401,
      body: { error: 'bad_credentials' },
    } satisfies Partial<FarmalinkHttpError>);
  });

  it('marks AltaReceta as approved when Farmalink returns either 00 or 0', () => {
    expect(extractFarmalinkAltaResult({
      altaRecetaElectRs: {
        respuesta: { codigo: '00', descripcion: 'OK' },
        recElectronica: { nroRecElectronica: '123' },
      },
    }).approved).toBe(true);

    expect(extractFarmalinkAltaResult({
      altaRecetaElectRs: {
        respuesta: { codigo: '0', descripcion: 'OK' },
        recElectronica: { nroRecElectronica: '123' },
      },
    }).approved).toBe(true);
  });

  it('marks AltaReceta as rejected when Farmalink does not return approved codes', () => {
    expect(extractFarmalinkAltaResult({
      altaRecetaElectRs: {
        respuesta: {
          codigo: '52',
          descripcion: 'Credencial invalida',
        },
      },
    })).toMatchObject({
      approved: false,
      responseCode: '52',
      responseDescription: 'Credencial invalida',
    });
  });
  it('does not retry altaReceta after a gateway 504', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({access_token:'dummy',expires_in:3600}))
      .mockResolvedValueOnce(jsonResponse({error:'gateway_timeout'},504));
    const client = new FarmalinkClient({...config,fetch:fetchMock});
    await expect(client.altaReceta(altaRequest)).rejects.toMatchObject({status:504});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal);
  });

  it.each(['', '  ', 'invalid', '1'.repeat(33)])('does not accept an unusable receipt %s', (number) => {
    expect(extractFarmalinkAltaResult({
      altaRecetaElectRs: { respuesta: { codigo: '00' }, recElectronica: { nroRecElectronica: number } },
    }).approved).toBe(false);
  });

  it('never approves a successful functional code without a recipe number', () => {
    expect(extractFarmalinkAltaResult({altaRecetaElectRs:{respuesta:{codigo:'00'}}}).approved).toBe(false);
  });

  it('maps OAuth Client to Authorization Basic and OID user to username/password headers with empty body for production', async () => {
    const syntheticOAuthClient = 'synthetic-oauth-client-id';
    const syntheticOAuthClientSecret = 'synthetic-oauth-client-secret';
    const syntheticOidUser = 'synthetic-oid-user';
    const syntheticOidPassword = 'synthetic-oid-password';

    const resolved = resolveFarmalinkConfig({
      NODE_ENV: 'production',
      FARMALINK_ENABLED: 'true',
      FARMALINK_BASE_URL: `  ${FARMALINK_PRODUCTION_BASE_URL}  `,
      FARMALINK_TOKEN_PATH: FARMALINK_DEFAULT_TOKEN_PATH,
      FARMALINK_RECETA_BASE_PATH: FARMALINK_DEFAULT_RECETA_BASE_PATH,
      FARMALINK_BASIC_USER: ` ${syntheticOAuthClient}\n`,
      FARMALINK_BASIC_PASSWORD: `${syntheticOAuthClientSecret}\r\n`,
      FARMALINK_OAUTH_USERNAME: ` ${syntheticOidUser} `,
      FARMALINK_OAUTH_PASSWORD: `${syntheticOidPassword}\n`,
      FARMALINK_SCOPE: FARMALINK_DEFAULT_SCOPE,
      FARMALINK_GRANT_TYPE: FARMALINK_DEFAULT_GRANT_TYPE,
    });

    expect(resolved.missing).toEqual([]);
    expect(resolved.baseUrl).toBe('https://servicios.farmalink.com.ar');
    expect(resolved.basicUser).toBe(syntheticOAuthClient);
    expect(resolved.basicPassword).toBe(syntheticOAuthClientSecret);
    expect(resolved.oauthUsername).toBe(syntheticOidUser);
    expect(resolved.oauthPassword).toBe(syntheticOidPassword);
    expect(resolved.scope).toBe('Switch.RecetaElectRest');
    expect(resolved.grantType).toBe('PASSWORD');

    const tokenRequest = buildFarmalinkTokenRequest({
      baseUrl: resolved.baseUrl ?? '',
      tokenPath: resolved.tokenPath ?? '',
      basicUser: resolved.basicUser ?? '',
      basicPassword: resolved.basicPassword ?? '',
      oauthUsername: resolved.oauthUsername ?? '',
      oauthPassword: resolved.oauthPassword ?? '',
      scope: resolved.scope ?? '',
      grantType: resolved.grantType,
    });

    expect(tokenRequest.url).toBe('https://servicios.farmalink.com.ar/api/oauth/token/generate');
    expect(tokenRequest.init.method).toBe('POST');
    expect(tokenRequest.init.body).toBe('');

    const decodedBasic = Buffer.from(
      tokenRequest.init.headers.Authorization.replace(/^Basic /, ''),
      'base64',
    ).toString('utf8');
    expect(decodedBasic).toBe(`${syntheticOAuthClient}:${syntheticOAuthClientSecret}`);
    expect(decodedBasic).not.toBe(`${syntheticOidUser}:${syntheticOidPassword}`);

    expect(tokenRequest.init.headers.username).toBe(syntheticOidUser);
    expect(tokenRequest.init.headers.password).toBe(syntheticOidPassword);
    expect(tokenRequest.init.headers.username).not.toBe(syntheticOAuthClient);
    expect(tokenRequest.init.headers.password).not.toBe(syntheticOAuthClientSecret);
    expect(tokenRequest.init.headers.grant_type).toBe('PASSWORD');
    expect(tokenRequest.init.headers.scope).toBe('Switch.RecetaElectRest');
    expect(tokenRequest.init.headers.Accept).toBe('application/json');

    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({ access_token: 'synthetic-prod-token', token_type: 'Bearer', expires_in: 3600 }),
    );
    const client = new FarmalinkClient({
      baseUrl: resolved.baseUrl ?? '',
      tokenPath: resolved.tokenPath ?? '',
      recetaBasePath: resolved.recetaBasePath ?? '',
      basicUser: resolved.basicUser ?? '',
      basicPassword: resolved.basicPassword ?? '',
      oauthUsername: resolved.oauthUsername ?? '',
      oauthPassword: resolved.oauthPassword ?? '',
      scope: resolved.scope ?? '',
      grantType: resolved.grantType,
      fetch: fetchMock,
    });

    await expect(client.generateAccessToken()).resolves.toBe('synthetic-prod-token');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://servicios.farmalink.com.ar/api/oauth/token/generate',
      expect.objectContaining({
        method: 'POST',
        body: '',
        redirect: 'manual',
        headers: {
          Authorization: `Basic ${Buffer.from(`${syntheticOAuthClient}:${syntheticOAuthClientSecret}`).toString('base64')}`,
          grant_type: 'PASSWORD',
          username: syntheticOidUser,
          password: syntheticOidPassword,
          scope: 'Switch.RecetaElectRest',
          Accept: 'application/json',
        },
      }),
    );
  });

  it('stays disabled by default and returns null from fromEnv when FARMALINK_ENABLED is false', () => {
    expect(resolveFarmalinkConfig({}).enabled).toBe(false);
    expect(FarmalinkClient.fromEnv({ FARMALINK_ENABLED: 'false' })).toBeNull();
  });

  it('does not fall back to the TEST endpoint on Cloudflare Pages main branch without FARMALINK_BASE_URL', () => {
    const resolved = resolveFarmalinkConfig({
      CF_PAGES_BRANCH: 'main',
      FARMALINK_ENABLED: 'true',
      FARMALINK_BASIC_USER: 'synthetic-oauth-client',
      FARMALINK_BASIC_PASSWORD: 'synthetic-oauth-secret',
      FARMALINK_OAUTH_USERNAME: 'synthetic-oid-user',
      FARMALINK_OAUTH_PASSWORD: 'synthetic-oid-pass',
    });

    expect(resolved.baseUrl).toBe('');
    expect(resolved.missing).toContain('FARMALINK_BASE_URL');
  });

  it('treats whitespace-only credentials as missing and never leaks configured secret values in errors', () => {
    const secretMarker = 'synthetic-never-leak-value';
    const runtimeEnv = {
      NODE_ENV: 'production',
      FARMALINK_ENABLED: 'true',
      FARMALINK_BASE_URL: FARMALINK_PRODUCTION_BASE_URL,
      FARMALINK_BASIC_USER: '   ',
      FARMALINK_BASIC_PASSWORD: secretMarker,
      FARMALINK_OAUTH_USERNAME: 'synthetic-oid-user',
      FARMALINK_OAUTH_PASSWORD: '   ',
    };

    const resolved = resolveFarmalinkConfig(runtimeEnv);
    expect(resolved.missing).toEqual([
      'FARMALINK_OAUTH_PASSWORD',
      'FARMALINK_BASIC_USER',
    ]);

    let thrownMessage = '';
    try {
      FarmalinkClient.fromEnv(runtimeEnv);
    } catch (error) {
      thrownMessage = error instanceof Error ? error.message : String(error);
    }

    expect(thrownMessage).toBe('farmalink_missing_config:FARMALINK_OAUTH_PASSWORD,FARMALINK_BASIC_USER');
    expect(thrownMessage).not.toContain(secretMarker);
  });

});

