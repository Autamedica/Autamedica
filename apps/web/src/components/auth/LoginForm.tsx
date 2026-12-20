"use client";

import {
  useEffect,
  useMemo,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import type { EntryRole } from "../../lib/auth-flow";
import {
  ROLE_ENTRIES,
  buildAuthPath,
  resolveEntryRoleFromParams,
  resolveEntryRoleFromHostname,
} from "../../lib/auth-flow";
import {
  checkExistingSession,
  signInWithOAuth,
  signInWithPassword,
  signOutLocal,
} from "../../lib/auth/service";
import { getCanonicalAuthCallbackUrl } from "../../lib/auth-utils";
import { AuthLogo } from "./AuthLogo";
import { AuthButton } from "./AuthButton";
import { AuthAlert } from "./AuthAlert";
import { getClientI18n } from "../../i18n/index";
import type { Locale } from "../../i18n/index";
import { logger } from "@autamedica/shared";
import { withErrorBoundary } from "@/components/ErrorBoundary";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function buildAuxHref(
  path: string,
  role?: EntryRole,
  returnTo?: string | null,
): string {
  const params = new URLSearchParams();
  if (role) {
    params.set("role", role);
  }
  if (returnTo) {
    params.set("returnTo", returnTo);
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

function LoginFormContent({ locale = "es" }: { locale?: Locale }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<EntryRole | undefined>(undefined);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [pendingRetry, setPendingRetry] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);

  const { t } = getClientI18n(locale);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const resolvedRole =
      resolveEntryRoleFromParams(params) ??
      resolveEntryRoleFromHostname(window.location.hostname);
    const returnToParam = params.get("returnTo");

    setRole(resolvedRole);
    setReturnTo(returnToParam);

    if (params.get("expired") === "true") {
      setSessionExpired(true);
      const clean = new URL(window.location.href);
      clean.searchParams.delete("expired");
      window.history.replaceState({}, "", clean.toString());
    }

    let active = true;

    const bootstrap = async () => {
      try {
        const errorParam = params.get("error");
        const retryParam = params.get("retry");

        if (errorParam) {
          await signOutLocal();
          if (active) {
            setError(
              errorParam === "pkce_failed"
                ? t("auth.pkceError")
                : t("auth.loginError"),
            );
            if (retryParam === "google") setPendingRetry(true);
          }
          return;
        }

        const session = await checkExistingSession();

        if (!active) {
          return;
        }

        if (!session.hasLocalSession || !session.isServerValid) {
          return;
        }

        if (session.accessToken && session.refreshToken) {
          const callbackUrl = new URL(
            getCanonicalAuthCallbackUrl(window.location.origin),
          );
          if (resolvedRole) callbackUrl.searchParams.set("role", resolvedRole);
          if (returnToParam)
            callbackUrl.searchParams.set("returnTo", returnToParam);
          window.location.replace(callbackUrl.toString());
          return;
        }
      } catch {
        // Ignorar errores de bootstrap y mostrar el formulario.
      }
    };

    void bootstrap();

    return () => {
      active = false;
    };
  }, []);

  const registerHref = useMemo(
    () => buildAuthPath("register", { role, returnTo }),
    [role, returnTo],
  );
  const forgotPasswordHref = useMemo(
    () => buildAuxHref("/auth/forgot-password", role, returnTo),
    [role, returnTo],
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const nextEmailError = !trimmedEmail
      ? t("auth.emailRequired")
      : !EMAIL_PATTERN.test(trimmedEmail)
        ? t("auth.emailInvalid")
        : null;
    const nextPasswordError = !password ? t("auth.passwordRequired") : null;

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);

    if (nextEmailError || nextPasswordError) {
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await signInWithPassword(email, password);

      if (!result.ok) {
        const isInvalidCredentials =
          result.errorMessage === "Invalid login credentials";
        setError(
          isInvalidCredentials
            ? t("auth.wrongCredentials")
            : (result.errorMessage ?? t("auth.loginError")),
        );
        if (isInvalidCredentials) setPassword("");
        setIsSubmitting(false);
        return;
      }

      const callbackUrl = new URL(
        getCanonicalAuthCallbackUrl(window.location.origin),
      );
      if (role) callbackUrl.searchParams.set("role", role);
      if (returnTo) callbackUrl.searchParams.set("returnTo", returnTo);

      window.location.href = callbackUrl.toString();
    } catch (err) {
      logger.error("[LoginForm] signInWithPassword threw unexpectedly", {
        err: String(err),
      });
      setError(t("auth.loginError"));
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = useCallback(async () => {
    setIsSubmitting(true);
    setError(null);
    setEmailError(null);
    setPasswordError(null);
    sessionStorage.removeItem("autamedica_pkce_retry");

    try {
      const callbackUrl = new URL(
        getCanonicalAuthCallbackUrl(window.location.origin),
      );
      if (role) callbackUrl.searchParams.set("role", role);
      if (returnTo) callbackUrl.searchParams.set("returnTo", returnTo);

      const result = await signInWithOAuth("google", callbackUrl.toString());

      if (!result.ok) {
        setError(result.errorMessage || t("auth.googleError"));
        setIsSubmitting(false);
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      const errorStack = err instanceof Error ? err.stack : undefined;
      logger.error("[LoginForm] signInWithOAuth threw unexpectedly", {
        err: errorMessage,
        stack: errorStack,
        provider: "google",
        role,
      });
      setError(
        err instanceof Error && err.message
          ? err.message
          : t("auth.googleErrorUnexpected"),
      );
      setIsSubmitting(false);
    }
  }, [role, returnTo, t]);

  useEffect(() => {
    if (!pendingRetry) return;

    const clean = new URL(window.location.href);
    clean.searchParams.delete("error");
    clean.searchParams.delete("retry");
    window.history.replaceState({}, "", clean.toString());
    setPendingRetry(false);
  }, [pendingRetry]);

  const roleInfo: Record<
    EntryRole,
    {
      shortLabel: string;
      title: string;
      subtitle: string;
      icon: ReactNode;
      buttonLabel: string;
    }
  > = {
    patient: {
      shortLabel: t("roles.patient.shortLabel"),
      title: t("roles.patient.title"),
      subtitle: t("roles.patient.subtitle"),
      buttonLabel: t("roles.patient.buttonLabel"),
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      ),
    },
    doctor: {
      shortLabel: t("roles.doctor.shortLabel"),
      title: t("roles.doctor.title"),
      subtitle: t("roles.doctor.subtitle"),
      buttonLabel: t("roles.doctor.buttonLabel"),
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4.5 3v5a4.5 4.5 0 0 0 9 0V3" />
          <path d="M9 12.5v2.5a4 4 0 0 0 4 4h1a4 4 0 0 0 4-4v-2" />
          <circle cx="18" cy="11" r="2" />
        </svg>
      ),
    },
    pharmacist: {
      shortLabel: t("roles.pharmacist.shortLabel"),
      title: t("roles.pharmacist.title"),
      subtitle: t("roles.pharmacist.subtitle"),
      buttonLabel: t("roles.pharmacist.buttonLabel"),
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9 3h6l1 5H8l1-5z" />
          <rect x="5" y="8" width="14" height="13" rx="2" />
          <path d="M12 11.5v6M9 14.5h6" />
        </svg>
      ),
    },
    company_admin: {
      shortLabel: t("roles.company_admin.shortLabel"),
      title: t("roles.company_admin.title"),
      subtitle: t("roles.company_admin.subtitle"),
      buttonLabel: t("roles.company_admin.buttonLabel"),
      icon: (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M9 7h1M14 7h1M9 11h1M14 11h1M10 21v-4h4v4" />
        </svg>
      ),
    },
  };

  const activeRole: EntryRole = role ?? "patient";
  const currentRoleInfo = roleInfo[activeRole];

  return (
    <div
      className={`space-y-4 ${activeRole === "patient" ? "theme-patient" : activeRole === "doctor" ? "theme-doctor" : "theme-company"}`}
    >
      {/* Moment 1: Compact portal header & selection */}
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="shrink-0">
            <AuthLogo size="sm" />
          </div>
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#bae6fd] bg-[#f0f9ff] px-2.5 py-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0ea5e9]" />
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#475569]">
                {t("auth.accessMode")}
              </span>
            </div>
            <h1 className="mt-1 text-xl font-bold leading-tight tracking-tight text-[#050505] sm:text-2xl">
              {currentRoleInfo.title}
            </h1>
            <p className="text-xs text-[#475569]">
              {currentRoleInfo.subtitle}
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label={t("auth.portalPickerLabel")}
          className="grid grid-cols-4 gap-1 rounded-xl border border-[#bae6fd] bg-[#f8fbff] p-1"
        >
          {ROLE_ENTRIES.map((entry) => {
            const isCurrent = activeRole === entry.role;
            const info = roleInfo[entry.role];
            return (
              <a
                key={`role-tab-${entry.role}`}
                href={buildAuthPath("login", { role: entry.role, returnTo })}
                role="tab"
                aria-selected={isCurrent}
                tabIndex={isCurrent ? 0 : -1}
                className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-2 transition-colors ${
                  isCurrent
                    ? "border-[#0ea5e9] bg-[#0ea5e9] text-[#050505] shadow-[0_2px_10px_rgba(14,165,233,0.22)]"
                    : "border-transparent bg-transparent text-[#475569] hover:bg-white hover:text-[#050505]"
                }`}
              >
                <span className={isCurrent ? "text-[#050505]" : "text-[#0ea5e9]"}>
                  {info.icon}
                </span>
                <span className="truncate text-[10px] font-bold uppercase tracking-wide">
                  {info.shortLabel}
                </span>
              </a>
            );
          })}
        </div>
      </div>

      {/* Moment 2: Primary credentials & CTA above the fold */}
      <div className="space-y-3">
        {sessionExpired && (
          <AuthAlert tone="info">{t("auth.sessionExpired")}</AuthAlert>
        )}
        {error && <AuthAlert tone="error">{error}</AuthAlert>}

        <form
          onSubmit={handleSubmit}
          noValidate
          className="space-y-3"
          aria-busy={isSubmitting}
        >
          <div className="space-y-1">
            <label
              htmlFor="email"
              className="block text-xs font-semibold text-[#334155]"
            >
              {t("auth.email")}
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (emailError) setEmailError(null);
              }}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "email-error" : undefined}
              autoComplete="email"
              inputMode="email"
              disabled={isSubmitting}
              className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#050505] placeholder:text-[#64748b] transition-colors focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/25 disabled:opacity-50 ${
                emailError ? "border-[#ef4444]" : "border-[#7dd3fc]"
              }`}
              placeholder={t("auth.emailPlaceholder")}
            />
            {emailError && (
              <p
                id="email-error"
                role="alert"
                className="text-xs font-medium text-[#b91c1c]"
              >
                {emailError}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="text-xs font-semibold text-[#334155]"
              >
                {t("auth.password")}
              </label>
              <a
                href={forgotPasswordHref}
                className="text-xs font-semibold text-[#050505] underline decoration-[#0ea5e9] decoration-2 underline-offset-2 hover:bg-[#f0f9ff]"
              >
                {t("auth.recover")}
              </a>
            </div>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                aria-invalid={passwordError ? true : undefined}
                aria-describedby={passwordError ? "password-error" : undefined}
                autoComplete="current-password"
                disabled={isSubmitting}
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 pr-11 text-sm text-[#050505] placeholder:text-[#64748b] transition-colors focus:border-[#0ea5e9] focus:ring-2 focus:ring-[#0ea5e9]/25 disabled:opacity-50 ${
                  passwordError ? "border-[#ef4444]" : "border-[#7dd3fc]"
                }`}
                placeholder={t("auth.passwordPlaceholder")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                disabled={isSubmitting}
                aria-label={
                  showPassword ? t("auth.hidePassword") : t("auth.showPassword")
                }
                className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-[#f0f9ff] hover:text-[#050505] disabled:opacity-50"
              >
                {showPassword ? (
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
            {passwordError && (
              <p
                id="password-error"
                role="alert"
                className="text-xs font-medium text-[#b91c1c]"
              >
                {passwordError}
              </p>
            )}
          </div>

          <AuthButton
            disabled={isSubmitting}
            variant="primary"
            fullWidth
            type="submit"
            className="h-11 text-sm font-bold"
          >
            <span>
              {isSubmitting
                ? t("auth.enterSession")
                : currentRoleInfo.buttonLabel}
            </span>
          </AuthButton>
        </form>

        {/* Moment 3: Alternative sign-in & account creation */}
        <div className="relative py-1">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[#bae6fd]" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-white px-2.5 text-[11px] font-medium uppercase tracking-wider text-[#64748b]">
              {t("auth.orDivider")}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isSubmitting}
          className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-[#bae6fd] bg-white px-4 text-sm font-semibold text-[#050505] transition-colors hover:border-[#0ea5e9] hover:bg-[#f0f9ff] active:bg-[#e0f2fe] disabled:opacity-50"
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          <span>{t("auth.continueWithGoogle")}</span>
        </button>
      </div>

      <div className="space-y-2 pt-2 text-center">
        <p className="text-xs text-[#475569]">
          {t("auth.noAccount")}{" "}
          <a
            href={registerHref}
            className="font-bold text-[#050505] underline decoration-[#0ea5e9] decoration-2 underline-offset-2 hover:bg-[#f0f9ff]"
          >
            {t("auth.startToday")}
          </a>
        </p>

        <div className="flex items-center justify-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-[#64748b]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#0ea5e9]" />
          {t("common.secureConnection")}
        </div>
      </div>
    </div>
  );
}

export const LoginForm = withErrorBoundary(LoginFormContent, {
  surface: "auth/login",
  variant: "light",
  homeHref: "/",
});
