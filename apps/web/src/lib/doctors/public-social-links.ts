export const DOCTOR_SOCIAL_NETWORKS = ['facebook', 'linkedin', 'instagram'] as const;

export type DoctorSocialNetwork = (typeof DOCTOR_SOCIAL_NETWORKS)[number];

export type DoctorSocialLinks = Record<DoctorSocialNetwork, string | null>;

export type StoredDoctorSocialLinksRecord = DoctorSocialLinks & {
  public_consent: boolean;
  consent_updated_at: string | null;
  updated_at: string | null;
};

export type PublicDoctorSocialLink = {
  network: DoctorSocialNetwork;
  label: string;
  url: string;
  handleLabel: string;
  ariaLabel: string;
};

export type SocialUrlValidationErrorCode =
  | 'invalid_url_format'
  | 'https_required'
  | 'domain_mismatch'
  | 'invalid_profile_path'
  | 'url_too_long';

export type SocialUrlValidationResult =
  | {
      ok: true;
      url: string | null;
      code?: never;
      network?: never;
    }
  | {
      ok: false;
      url?: never;
      code: SocialUrlValidationErrorCode;
      network: DoctorSocialNetwork;
    };

export type SocialLinksValidationResult =
  | {
      ok: true;
      links: Partial<DoctorSocialLinks>;
      errors?: never;
      firstError?: never;
    }
  | {
      ok: false;
      links?: never;
      errors: Partial<Record<DoctorSocialNetwork, SocialUrlValidationErrorCode>>;
      firstError: { network: DoctorSocialNetwork; code: SocialUrlValidationErrorCode };
    };

export const DOCTOR_SOCIAL_NETWORK_LABELS: Record<DoctorSocialNetwork, string> = {
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
};

const MAX_SOCIAL_URL_LENGTH = 240;

const ALLOWED_HOSTS: Record<DoctorSocialNetwork, ReadonlySet<string>> = {
  facebook: new Set([
    'facebook.com',
    'www.facebook.com',
    'm.facebook.com',
    'mbasic.facebook.com',
    'web.facebook.com',
    'fb.com',
    'www.fb.com',
  ]),
  linkedin: new Set([
    'linkedin.com',
    'www.linkedin.com',
    'm.linkedin.com',
    'ar.linkedin.com',
    'br.linkedin.com',
    'es.linkedin.com',
    'pt.linkedin.com',
  ]),
  instagram: new Set([
    'instagram.com',
    'www.instagram.com',
    'm.instagram.com',
  ]),
};

const LINKEDIN_RESERVED_SLUGS = new Set([
  'me',
  'edit',
  'feed',
  'signup',
  'login',
  'signin',
  'join',
  'search',
  'notifications',
  'messaging',
  'jobs',
  'mynetwork',
]);

const FACEBOOK_RESERVED_SEGMENTS = new Set([
  'profile.php',
  'sharer',
  'sharer.php',
  'share',
  'share.php',
  'login',
  'login.php',
  'recover',
  'help',
  'policies',
  'privacy',
  'terms',
  'settings',
  'messages',
  'watch',
  'reel',
  'reels',
  'stories',
  'events',
  'groups',
  'marketplace',
  'gaming',
  'photo',
  'photo.php',
  'video',
  'videos',
  'posts',
  'permalink.php',
  'story.php',
  'home.php',
  'index.php',
  'dialog',
  'plugins',
  'tr',
  'l.php',
  'pages',
  'search',
  'hashtag',
  'ads',
  'business',
]);

const INSTAGRAM_RESERVED_HANDLES = new Set([
  'p',
  'reel',
  'reels',
  'stories',
  'explore',
  'accounts',
  'direct',
  'tv',
  'tags',
  'locations',
  'about',
  'legal',
  'developer',
  'graphql',
  'api',
  'oauth',
  'challenge',
  'session',
  'web',
  'share',
  's',
  'nametag',
  'directory',
]);

function hasControlOrWhitespace(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

export function createEmptyDoctorSocialLinks(): DoctorSocialLinks {
  return {
    facebook: null,
    linkedin: null,
    instagram: null,
  };
}

export function createEmptyDoctorSocialLinksRecord(): StoredDoctorSocialLinksRecord {
  return {
    facebook: null,
    linkedin: null,
    instagram: null,
    public_consent: false,
    consent_updated_at: null,
    updated_at: null,
  };
}

/**
 * Validates and normalizes a doctor's external social profile URL for one of
 * the supported networks (Facebook, LinkedIn, Instagram). Empty values resolve
 * to `null` so the doctor can remove a link cleanly.
 */
export function validateAndNormalizeDoctorSocialUrl(
  network: DoctorSocialNetwork,
  rawValue: unknown,
  options: { requireExplicitHttps?: boolean } = {},
): SocialUrlValidationResult {
  if (rawValue === null || rawValue === undefined) {
    return { ok: true, url: null };
  }
  if (typeof rawValue !== 'string') {
    return { ok: false, code: 'invalid_url_format', network };
  }

  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { ok: true, url: null };
  }
  if (trimmed.length > MAX_SOCIAL_URL_LENGTH) {
    return { ok: false, code: 'url_too_long', network };
  }
  if (hasControlOrWhitespace(trimmed)) {
    return { ok: false, code: 'invalid_url_format', network };
  }

  let candidate = trimmed;
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme === 'http') {
      return { ok: false, code: 'https_required', network };
    }
    if (scheme !== 'https' || !/^https:\/\//i.test(trimmed)) {
      return { ok: false, code: 'invalid_url_format', network };
    }
  } else {
    if (options.requireExplicitHttps) {
      return { ok: false, code: 'https_required', network };
    }
    if (!/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/.*)?$/.test(trimmed)) {
      return { ok: false, code: 'invalid_url_format', network };
    }
    candidate = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, code: 'invalid_url_format', network };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, code: 'https_required', network };
  }
  if (parsed.username || parsed.password || parsed.port) {
    return { ok: false, code: 'invalid_url_format', network };
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'autamedica.com' || host.endsWith('.autamedica.com')) {
    return { ok: false, code: 'domain_mismatch', network };
  }
  if (!ALLOWED_HOSTS[network].has(host)) {
    return { ok: false, code: 'domain_mismatch', network };
  }

  if (parsed.pathname.includes('..') || parsed.pathname.includes('//')) {
    return { ok: false, code: 'invalid_profile_path', network };
  }

  if (network === 'linkedin') {
    const match = /^\/in\/([A-Za-z0-9](?:[A-Za-z0-9._%-]{0,98}[A-Za-z0-9])?)\/?$/i.exec(parsed.pathname);
    if (!match) {
      return { ok: false, code: 'invalid_profile_path', network };
    }
    const slug = match[1];
    const lowerSlug = slug.toLowerCase();
    if (
      LINKEDIN_RESERVED_SLUGS.has(lowerSlug)
      || lowerSlug.includes('%2f')
      || lowerSlug.includes('%5c')
      || lowerSlug.includes('%00')
      || lowerSlug.includes('%2e')
    ) {
      return { ok: false, code: 'invalid_profile_path', network };
    }
    return { ok: true, url: `https://www.linkedin.com/in/${slug}` };
  }

  if (network === 'facebook') {
    const lowerPath = parsed.pathname.toLowerCase();
    if (lowerPath === '/profile.php') {
      const id = parsed.searchParams.get('id')?.trim() ?? '';
      if (!/^\d{5,30}$/.test(id)) {
        return { ok: false, code: 'invalid_profile_path', network };
      }
      return { ok: true, url: `https://www.facebook.com/profile.php?id=${id}` };
    }

    const pageMatch = /^\/p\/([A-Za-z0-9][A-Za-z0-9._-]{1,120})\/?$/.exec(parsed.pathname);
    if (pageMatch) {
      return { ok: true, url: `https://www.facebook.com/p/${pageMatch[1]}` };
    }

    const userMatch = /^\/([A-Za-z0-9](?:[A-Za-z0-9._-]{1,98}[A-Za-z0-9])?)\/?$/.exec(parsed.pathname);
    if (!userMatch) {
      return { ok: false, code: 'invalid_profile_path', network };
    }
    const segment = userMatch[1];
    if (FACEBOOK_RESERVED_SEGMENTS.has(segment.toLowerCase())) {
      return { ok: false, code: 'invalid_profile_path', network };
    }
    return { ok: true, url: `https://www.facebook.com/${segment}` };
  }

  const igMatch = /^\/([A-Za-z0-9](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9])?)\/?$/.exec(parsed.pathname);
  if (!igMatch) {
    return { ok: false, code: 'invalid_profile_path', network };
  }
  const handle = igMatch[1].toLowerCase();
  if (handle.includes('..') || INSTAGRAM_RESERVED_HANDLES.has(handle)) {
    return { ok: false, code: 'invalid_profile_path', network };
  }
  return { ok: true, url: `https://www.instagram.com/${handle}` };
}

export function validateDoctorSocialLinksInput(
  input: Record<string, unknown>,
): SocialLinksValidationResult {
  const links: Partial<DoctorSocialLinks> = {};
  const errors: Partial<Record<DoctorSocialNetwork, SocialUrlValidationErrorCode>> = {};
  let firstError: { network: DoctorSocialNetwork; code: SocialUrlValidationErrorCode } | null = null;

  for (const network of DOCTOR_SOCIAL_NETWORKS) {
    if (!(network in input)) continue;
    const result = validateAndNormalizeDoctorSocialUrl(network, input[network]);
    if (result.ok) {
      links[network] = result.url;
    } else {
      errors[network] = result.code;
      firstError ??= { network, code: result.code };
    }
  }

  if (firstError) {
    return { ok: false, errors, firstError };
  }
  return { ok: true, links };
}

export function formatSocialUrlErrorMessage(
  network: DoctorSocialNetwork,
  code: SocialUrlValidationErrorCode,
  isPortuguese = false,
): string {
  const label = DOCTOR_SOCIAL_NETWORK_LABELS[network];
  const exampleByNetwork: Record<DoctorSocialNetwork, string> = {
    facebook: 'https://www.facebook.com/tu-perfil',
    linkedin: 'https://www.linkedin.com/in/tu-perfil',
    instagram: 'https://www.instagram.com/tu.usuario',
  };
  const examplePtByNetwork: Record<DoctorSocialNetwork, string> = {
    facebook: 'https://www.facebook.com/seu-perfil',
    linkedin: 'https://www.linkedin.com/in/seu-perfil',
    instagram: 'https://www.instagram.com/seu.usuario',
  };
  const example = isPortuguese ? examplePtByNetwork[network] : exampleByNetwork[network];

  if (code === 'https_required') {
    return isPortuguese
      ? `Use um endereço seguro com https:// para ${label} (ex.: ${example}).`
      : `Usá un enlace seguro con https:// para ${label} (ej.: ${example}).`;
  }
  if (code === 'domain_mismatch') {
    return isPortuguese
      ? `Este link não pertence ao domínio oficial de ${label}. Informe um endereço como ${example}.`
      : `Este enlace no corresponde al dominio oficial de ${label}. Ingresá una URL como ${example}.`;
  }
  if (code === 'invalid_profile_path') {
    return isPortuguese
      ? `Informe o link direto do seu perfil em ${label} (ex.: ${example}).`
      : `Ingresá el enlace directo a tu perfil de ${label} (ej.: ${example}).`;
  }
  if (code === 'url_too_long') {
    return isPortuguese
      ? `O link de ${label} excede o tamanho máximo permitido.`
      : `El enlace de ${label} supera la longitud máxima permitida.`;
  }
  return isPortuguese
    ? `URL inválida para ${label}. Use o formato ${example}.`
    : `URL inválida para ${label}. Usá el formato ${example}.`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/**
 * Safely reads a doctor's stored social links + explicit publication consent
 * from either a raw record or an `app_metadata` container. Re-validates every
 * URL fail-closed and requires strict `public_consent === true`.
 */
export function readDoctorSocialLinksRecord(source: unknown): StoredDoctorSocialLinksRecord {
  const container = asRecord(source);
  if (!container) return createEmptyDoctorSocialLinksRecord();

  const nested = asRecord(container.public_social_links);
  const target = nested ?? container;

  const facebookCheck = validateAndNormalizeDoctorSocialUrl('facebook', target.facebook, {
    requireExplicitHttps: true,
  });
  const linkedinCheck = validateAndNormalizeDoctorSocialUrl('linkedin', target.linkedin, {
    requireExplicitHttps: true,
  });
  const instagramCheck = validateAndNormalizeDoctorSocialUrl('instagram', target.instagram, {
    requireExplicitHttps: true,
  });

  return {
    facebook: facebookCheck.ok ? facebookCheck.url : null,
    linkedin: linkedinCheck.ok ? linkedinCheck.url : null,
    instagram: instagramCheck.ok ? instagramCheck.url : null,
    public_consent: target.public_consent === true,
    consent_updated_at:
      typeof target.consent_updated_at === 'string' && target.consent_updated_at.trim()
        ? target.consent_updated_at.trim()
        : null,
    updated_at:
      typeof target.updated_at === 'string' && target.updated_at.trim()
        ? target.updated_at.trim()
        : null,
  };
}

function buildHandleLabel(network: DoctorSocialNetwork, normalizedUrl: string, isPortuguese: boolean): string {
  try {
    const parsed = new URL(normalizedUrl);
    if (network === 'linkedin') {
      return parsed.pathname.replace(/^\//, '');
    }
    if (network === 'instagram') {
      const handle = parsed.pathname.replace(/^\/|\/$/g, '');
      return handle ? `@${handle}` : 'Instagram';
    }
    if (parsed.pathname.toLowerCase() === '/profile.php') {
      return isPortuguese ? 'Perfil público' : 'Perfil público';
    }
    const segment = parsed.pathname.replace(/^\/|\/$/g, '');
    return segment ? `/${segment}` : 'Facebook';
  } catch {
    return DOCTOR_SOCIAL_NETWORK_LABELS[network];
  }
}

/**
 * Returns ONLY explicitly consented, re-validated public social links for a
 * verified doctor profile. Without `public_consent === true`, always returns `[]`.
 */
export function resolveConsentedPublicSocialLinks(
  source: unknown,
  options: { doctorName: string; isPortuguese?: boolean },
): PublicDoctorSocialLink[] {
  const record = readDoctorSocialLinksRecord(source);
  if (record.public_consent !== true) return [];

  const isPortuguese = options.isPortuguese === true;
  const cleanName = options.doctorName.trim();
  const result: PublicDoctorSocialLink[] = [];

  for (const network of DOCTOR_SOCIAL_NETWORKS) {
    const url = record[network];
    if (!url) continue;
    const label = DOCTOR_SOCIAL_NETWORK_LABELS[network];
    const ariaLabel = cleanName
      ? (isPortuguese
          ? `Abrir perfil de ${label} de ${cleanName} (abre em uma nova aba)`
          : `Abrir perfil de ${label} de ${cleanName} (se abre en una nueva pestaña)`)
      : (isPortuguese
          ? `Abrir perfil de ${label} (abre em uma nova aba)`
          : `Abrir perfil de ${label} (se abre en una nueva pestaña)`);
    result.push({
      network,
      label,
      url,
      handleLabel: buildHandleLabel(network, url, isPortuguese),
      ariaLabel,
    });
  }

  return result;
}

/**
 * Returns consented, validated external URLs ready for Schema.org `sameAs`.
 */
export function getConsentedSameAsSocialUrls(source: unknown): string[] {
  const record = readDoctorSocialLinksRecord(source);
  if (record.public_consent !== true) return [];

  const urls: string[] = [];
  for (const network of DOCTOR_SOCIAL_NETWORKS) {
    const url = record[network];
    if (url) urls.push(url);
  }
  return urls;
}
