'use client';

import { useEffect, useState } from 'react';
import { useAdminPreferences } from '../../hooks/admin/useAdminPreferences';
import {
  doesOperatorLocaleDifferFromRecordCountry,
  getCountryLabel,
} from '../../lib/admin/operator-context';
import type { Locale } from '../../i18n/index';

export interface AdminConfirmDialogProps {
  open: boolean;
  title: string;
  recordLabel: string;
  recordId?: string | null;
  country?: string | null;
  impact: string;
  requireReason?: boolean;
  minReasonLength?: number;
  initialReason?: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  initialLocale?: Locale;
  onCancel: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
}

/**
 * Contextual confirmation modal for sensitive/destructive/override admin actions (Issue #1072).
 * Always shows affected record, country/jurisdiction, operational impact,
 * flags operator-vs-record language mismatch, and validates audit reason when required.
 */
export function AdminConfirmDialog({
  open,
  title,
  recordLabel,
  recordId = null,
  country = null,
  impact,
  requireReason = true,
  minReasonLength = 10,
  initialReason = '',
  confirmLabel,
  destructive = false,
  busy = false,
  initialLocale,
  onCancel,
  onConfirm,
}: AdminConfirmDialogProps) {
  const { dict, locale } = useAdminPreferences({ initialLocale });
  const copy = dict.admin.confirmDialog;
  const [reason, setReason] = useState(initialReason);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setReason(initialReason);
      setTouched(false);
    }
  }, [open, initialReason]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const trimmedReason = reason.trim();
  const reasonValid = !requireReason || trimmedReason.length >= minReasonLength;
  const localeDiffers = doesOperatorLocaleDifferFromRecordCountry(locale, country);

  const handleSubmit = () => {
    setTouched(true);
    if (!reasonValid || busy) return;
    void onConfirm(trimmedReason);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-sky-200 bg-white p-6 shadow-xl">
        <h3
          id="admin-confirm-dialog-title"
          className="text-lg font-semibold text-slate-950"
        >
          {title}
        </h3>

        <dl className="mt-4 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <dt className="font-medium text-slate-600">{copy.recordLabel}</dt>
            <dd className="font-semibold text-slate-950">
              {recordLabel}
              {recordId ? (
                <span className="ml-1.5 font-mono text-xs text-slate-500">
                  ({recordId})
                </span>
              ) : null}
            </dd>
          </div>
          {country !== null && (
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="font-medium text-slate-600">{copy.countryLabel}</dt>
              <dd className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">
                {getCountryLabel(country, locale)}
              </dd>
            </div>
          )}
          <div className="border-t border-slate-200 pt-2">
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {copy.impactLabel}
            </dt>
            <dd className="mt-1 text-slate-700">{impact}</dd>
          </div>
        </dl>

        {localeDiffers && (
          <p className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900">
            {copy.localeMismatchWarning}
          </p>
        )}

        {requireReason && (
          <div className="mt-4">
            <label
              htmlFor="admin-confirm-reason"
              className="block text-xs font-semibold text-slate-700"
            >
              {copy.reasonLabel}
            </label>
            <textarea
              id="admin-confirm-reason"
              rows={3}
              value={reason}
              disabled={busy}
              onChange={(event) => {
                setReason(event.target.value);
                if (!touched) setTouched(true);
              }}
              placeholder={copy.reasonPlaceholder}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0ea5e9] focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]/30"
            />
            {touched && !reasonValid && (
              <p role="alert" className="mt-1 text-xs text-rose-700">
                {copy.reasonMinPrefix} {minReasonLength} {copy.reasonMinSuffix}
              </p>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {copy.cancelAction}
          </button>
          <button
            type="button"
            disabled={busy || !reasonValid}
            onClick={handleSubmit}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              destructive
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#0ea5e9] hover:bg-[#0284c7]'
            }`}
          >
            {confirmLabel ?? copy.confirmAction}
          </button>
        </div>
      </div>
    </div>
  );
}
