/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly PUBLIC_SENTRY_DSN?: string;
  readonly NEXT_PUBLIC_SENTRY_DSN?: string;
  readonly PUBLIC_SENTRY_ENVIRONMENT?: string;
  readonly PUBLIC_SENTRY_RELEASE?: string;
  readonly PUBLIC_SENTRY_ENABLED?: string;
  readonly PUBLIC_SUPABASE_URL: string;
  readonly PUBLIC_SUPABASE_ANON_KEY: string;
  readonly SUPABASE_SERVICE_ROLE_KEY: string;
  readonly PUBLIC_SIGNALING_URL?: string;
  readonly PUBLIC_APP_URL: string;
  readonly PUBLIC_DOCTORS_URL: string;
  readonly PUBLIC_PATIENTS_URL: string;
  readonly PUBLIC_COMPANIES_URL: string;
  readonly PUBLIC_ADMIN_URL: string;
  readonly PUBLIC_LANDING_COPY_VARIANT?: string;
  readonly PUBLIC_GOOGLE_MAPS_API_KEY?: string;
  readonly MERCADOPAGO_ACCESS_TOKEN?: string;
  readonly PUBLIC_MERCADOPAGO_AR_PUBLIC_KEY?: string;
  readonly PUBLIC_MERCADOPAGO_PUBLIC_KEY?: string;
  readonly MERCADOPAGO_WEBHOOK_SECRET?: string;
  readonly BREVO_API_KEY?: string;
  readonly BREVO_WEBHOOK_SECRET?: string;
  readonly RESEND_API_KEY?: string;
  readonly RESEND_WEBHOOK_SECRET?: string;
  readonly FROM_EMAIL?: string;
  readonly FROM_NAME?: string;
  readonly EMAIL_ENVIRONMENT?: string;
  readonly EMAIL_SAFE_MODE?: string;
  readonly EMAIL_QA_ALLOWLIST?: string;
  readonly EMAIL_DNS_VERIFIED_SPF?: string;
  readonly EMAIL_DNS_VERIFIED_DKIM?: string;
  readonly EMAIL_DNS_VERIFIED_DMARC?: string;
  readonly CRON_SECRET?: string;
  readonly TRIGGER_KEY?: string;
  readonly AUTH_BYPASS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare namespace App {
  interface Locals {
    session: import('@supabase/supabase-js').Session | null;
    supabase: import('@supabase/supabase-js').SupabaseClient;
    locale: import('./i18n/index').Locale;
    runtime?: {
      env?: Record<string, unknown>;
    };
  }
}

// Web Speech API Types
interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResult {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (event: Event) => void;
  onresult: (event: SpeechRecognitionEvent) => void;
  onerror: (event: SpeechRecognitionErrorEvent) => void;
  onend: (event: Event) => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionInstance;
}

interface Window {
  __ENV?: {
    PUBLIC_SUPABASE_URL?: string;
    PUBLIC_SUPABASE_ANON_KEY?: string;
    PUBLIC_SENTRY_DSN?: string;
    PUBLIC_SENTRY_ENVIRONMENT?: string;
    PUBLIC_SENTRY_RELEASE?: string;
    PUBLIC_SENTRY_ENABLED?: string;
    PUBLIC_MERCADOPAGO_AR_PUBLIC_KEY?: string;
  };
  __SENTRY_CONTEXT?: {
    route?: string;
    role?: string;
    environment?: string;
    release?: string;
    layout?: string;
  };
  AutaGrowth?: {
    getAttribution?: () => Record<string, unknown>;
    getAnonymousId?: () => string;
    getSessionId?: () => string;
  };
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}
