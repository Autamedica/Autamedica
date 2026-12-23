'use client';

import { useState } from 'react';
import { patientCatalogText, screeningFrequency } from '@/i18n/patient-catalog';
import { AlertCircle, Ban, Calendar, CheckCircle, Clock, RotateCcw } from 'lucide-react';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation';
import type { CompleteScreeningDetails } from '@/hooks/patients/usePreventiveScreenings';

/** UI view type for patient-specific screening data */
export interface PreventiveScreeningView {
  id: string;
  screeningId?: string;
  isRecommendation?: boolean;
  title: string;
  description: string;
  recommended_frequency: string;
  status: 'overdue' | 'due_soon' | 'up_to_date' | 'not_applicable';
  priority: 'high' | 'medium' | 'low';
  last_done_date?: string;
  next_due_date?: string | null;
  notes?: string | null;
  result_summary?: string | null;
  guideline_source?: string;
}

interface PreventiveScreeningsProps {
  screenings: PreventiveScreeningView[];
  locale?: string;
  onRecordCompleted?: (
    screening: PreventiveScreeningView,
    details: CompleteScreeningDetails,
  ) => Promise<{ success: boolean; error?: string }>;
  onMarkNotApplicable?: (
    screening: PreventiveScreeningView,
    reason: string,
  ) => Promise<{ success: boolean; error?: string }>;
  onReactivate?: (
    screening: PreventiveScreeningView,
  ) => Promise<{ success: boolean; error?: string }>;
}

export function PreventiveScreenings({
  screenings,
  locale,
  onRecordCompleted,
  onMarkNotApplicable,
  onReactivate,
}: PreventiveScreeningsProps) {
  const effectiveLocale: Locale = resolveClientLocale(
    locale?.toLowerCase().startsWith('pt') ? 'pt' : locale?.toLowerCase().startsWith('es') ? 'es' : undefined,
  );
  const isPt = effectiveLocale === 'pt';
  const { dict } = getClientI18n(effectiveLocale);
  const copy = dict.patientPortal.preventive;
  const intlLocale = isPt ? 'pt-BR' : 'es-AR';

  const [editingMode, setEditingMode] = useState<{ id: string; mode: 'complete' | 'dismiss' } | null>(null);
  const [completedDate, setCompletedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [locationNotes, setLocationNotes] = useState('');
  const [resultSummary, setResultSummary] = useState('');
  const [dismissReason, setDismissReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const statusConfig = {
    overdue: {
      label: copy.statusOverdue,
      color: 'border-red-200 bg-white',
      badgeColor: 'border border-red-200 bg-red-50 text-red-700',
      icon: AlertCircle,
      iconColor: 'text-red-600',
    },
    due_soon: {
      label: isPt ? 'Agendado / Pendente' : 'Agendado / Pendiente',
      color: 'border-sky-200 bg-white',
      badgeColor: 'border border-sky-200 bg-sky-50 text-sky-700',
      icon: Clock,
      iconColor: 'text-[#0EA5E9]',
    },
    up_to_date: {
      label: isPt ? 'Realizado' : 'Realizado',
      color: 'border-sky-200 bg-white',
      badgeColor: 'border border-[#0EA5E9] bg-sky-50 text-neutral-900',
      icon: CheckCircle,
      iconColor: 'text-[#0EA5E9]',
    },
    not_applicable: {
      label: isPt ? 'Não aplicável' : 'No aplicable',
      color: 'border-neutral-200 bg-white',
      badgeColor: 'border border-neutral-200 bg-neutral-100 text-neutral-700',
      icon: Ban,
      iconColor: 'text-neutral-500',
    },
  };

  const priorityConfig = {
    high: { label: copy.priorityHigh, color: 'border border-red-200 bg-red-50 text-red-700' },
    medium: { label: copy.priorityMedium, color: 'border border-sky-200 bg-sky-50 text-sky-700' },
    low: { label: copy.priorityLow, color: 'border border-neutral-200 bg-neutral-50 text-neutral-700' },
  };

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return isPt ? 'A definir com profissional' : 'A definir con profesional';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return dateString;
    return date.toLocaleDateString(intlLocale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  function openEditor(id: string, mode: 'complete' | 'dismiss') {
    setActionError(null);
    setCompletedDate(new Date().toISOString().slice(0, 10));
    setLocationNotes('');
    setResultSummary('');
    setDismissReason('');
    setEditingMode({ id, mode });
  }

  async function submitCompleted(screening: PreventiveScreeningView) {
    if (!onRecordCompleted) return;
    setBusyId(screening.id);
    setActionError(null);
    try {
      const res = await onRecordCompleted(screening, {
        completedDate: completedDate ? new Date(`${completedDate}T12:00:00.000Z`).toISOString() : undefined,
        notes: locationNotes.trim() || undefined,
        resultSummary: resultSummary.trim() || undefined,
      });
      if (!res.success) {
        setActionError(res.error ?? copy.completeError);
      } else {
        setEditingMode(null);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function submitDismiss(screening: PreventiveScreeningView) {
    if (!onMarkNotApplicable) return;
    if (!dismissReason.trim()) {
      setActionError(
        isPt
          ? 'Informe um motivo breve para dispensar este item.'
          : 'Indicá un motivo breve para marcarlo como no aplicable.',
      );
      return;
    }
    setBusyId(screening.id);
    setActionError(null);
    try {
      const res = await onMarkNotApplicable(screening, dismissReason.trim());
      if (!res.success) {
        setActionError(res.error ?? copy.cancelError);
      } else {
        setEditingMode(null);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleReactivate(screening: PreventiveScreeningView) {
    if (!onReactivate) return;
    setBusyId(screening.id);
    setActionError(null);
    try {
      const res = await onReactivate(screening);
      if (!res.success) {
        setActionError(res.error ?? copy.cancelError);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
      {screenings.map((screening) => {
        const status = statusConfig[screening.status];
        const Icon = status.icon;
        const priority = priorityConfig[screening.priority];
        const isEditingThis = editingMode?.id === screening.id;
        const isBusy = busyId === screening.id;

        return (
          <div
            key={screening.id}
            className={`group relative overflow-hidden rounded-2xl border p-5 transition-all duration-200 hover:border-[#0EA5E9] hover:shadow-sm ${status.color}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex gap-3">
                <div className={`mt-1 rounded-full p-1 ${status.iconColor}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-neutral-900 leading-tight">
                    {screening.title === copy.fallbackTitle ? copy.fallbackTitle : patientCatalogText(screening.title, effectiveLocale)}
                  </h3>
                  <p className="mt-1 text-sm text-neutral-600 leading-relaxed">
                    {patientCatalogText(screening.description, effectiveLocale)}
                  </p>
                </div>
              </div>

              <div className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${status.badgeColor}`}>
                {status.label}
              </div>
            </div>

            {screening.status === 'up_to_date' && (screening.last_done_date || screening.notes || screening.result_summary) && (
              <div className="mt-4 rounded-xl border border-sky-100 bg-sky-50 p-3 text-xs text-neutral-800 space-y-1">
                {screening.last_done_date && (
                  <p>
                    <strong>{isPt ? 'Realizado em:' : 'Realizado el:'}</strong> {formatDate(screening.last_done_date)}
                  </p>
                )}
                {screening.notes && (
                  <p>
                    <strong>{isPt ? 'Local / observação:' : 'Lugar / nota:'}</strong> {screening.notes}
                  </p>
                )}
                {screening.result_summary && (
                  <p>
                    <strong>{isPt ? 'Resultado anotado:' : 'Resultado registrado:'}</strong> {screening.result_summary}
                  </p>
                )}
              </div>
            )}

            {screening.status === 'not_applicable' && screening.notes && (
              <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
                <strong>{isPt ? 'Motivo registrado:' : 'Motivo registrado:'}</strong> {screening.notes}
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-y-3 border-t border-sky-100 pt-4">
              <div className="w-1/2 pr-2">
                <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-medium">{copy.frequencyLabel}</p>
                <p className="mt-0.5 text-xs font-medium text-neutral-800">
                  {screeningFrequency(screening.recommended_frequency, effectiveLocale) || (isPt ? 'Conforme diretriz' : 'Según guía')}
                </p>
              </div>

              <div className="w-1/2 pl-2">
                <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-medium">{copy.nextLabel}</p>
                <p className="mt-0.5 text-xs font-semibold text-neutral-900">
                  {screening.status === 'not_applicable'
                    ? (isPt ? 'Dispensado' : 'Exceptuado')
                    : formatDate(screening.next_due_date)}
                </p>
              </div>

              {screening.guideline_source && (
                <p className="w-full text-[11px] text-neutral-500">
                  {isPt ? 'Referência:' : 'Referencia:'} {screening.guideline_source}
                </p>
              )}

              <div className="flex w-full flex-wrap items-center justify-between gap-2 mt-2">
                <div className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${priority.color}`}>
                  {copy.priorityPrefix} {priority.label}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {screening.status !== 'not_applicable' && onRecordCompleted && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditor(screening.id, 'complete')}
                      className="rounded-full border border-sky-200 bg-white px-3 py-1 text-xs font-semibold text-neutral-900 hover:border-[#0EA5E9] hover:bg-sky-50 disabled:opacity-50"
                    >
                      {isPt ? 'Registrar realizado' : 'Marcar realizado'}
                    </button>
                  )}

                  {screening.status !== 'not_applicable' && onMarkNotApplicable && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditor(screening.id, 'dismiss')}
                      className="rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:border-sky-300 hover:text-neutral-900 disabled:opacity-50"
                    >
                      {isPt ? 'Não aplicável' : 'No aplicable'}
                    </button>
                  )}

                  {screening.status === 'not_applicable' && onReactivate && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleReactivate(screening)}
                      className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white px-3 py-1 text-xs font-semibold text-neutral-900 hover:border-[#0EA5E9] hover:bg-sky-50 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {isPt ? 'Reativar' : 'Reactivar'}
                    </button>
                  )}

                  {screening.status !== 'not_applicable' && (
                    <a
                      href={PATIENT_CANONICAL_ROUTES.requestCare}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#0EA5E9] px-3 py-1 text-xs font-semibold text-[#050505] transition-colors hover:bg-[#38BDF8]"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      {copy.scheduleCta}
                    </a>
                  )}
                </div>
              </div>
            </div>

            {isEditingThis && editingMode.mode === 'complete' && (
              <div className="mt-4 space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs">
                <p className="font-semibold text-neutral-900">
                  {isPt ? 'Registrar exame já realizado' : 'Registrar control ya realizado'}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block text-neutral-700">
                    {isPt ? 'Data de realização' : 'Fecha de realización'}
                    <input
                      type="date"
                      value={completedDate}
                      onChange={(e) => setCompletedDate(e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-neutral-900"
                    />
                  </label>
                  <label className="block text-neutral-700">
                    {isPt ? 'Onde foi feito (opcional)' : 'Dónde se realizó (opcional)'}
                    <input
                      type="text"
                      value={locationNotes}
                      onChange={(e) => setLocationNotes(e.target.value)}
                      placeholder={isPt ? 'Ex.: Clínica / UBS / Laboratório' : 'Ej.: Laboratorio / Centro de salud'}
                      className="mt-1 block w-full rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-neutral-900"
                    />
                  </label>
                </div>
                <label className="block text-neutral-700">
                  {isPt ? 'Resumo do resultado (opcional e privado)' : 'Resumen del resultado (opcional y privado)'}
                  <input
                    type="text"
                    value={resultSummary}
                    onChange={(e) => setResultSummary(e.target.value)}
                    placeholder={isPt ? 'Ex.: Normal, sem alterações' : 'Ej.: Normal, sin alteraciones'}
                    className="mt-1 block w-full rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-neutral-900"
                  />
                </label>
                {actionError && <p role="alert" className="text-red-700 font-medium">{actionError}</p>}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void submitCompleted(screening)}
                    className="rounded-full bg-[#0EA5E9] px-4 py-1.5 font-semibold text-[#050505] hover:bg-[#38BDF8] disabled:opacity-50"
                  >
                    {isPt ? 'Salvar registro' : 'Guardar registro'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingMode(null)}
                    className="rounded-full border border-sky-200 bg-white px-4 py-1.5 font-medium text-neutral-700 hover:bg-sky-100"
                  >
                    {isPt ? 'Cancelar' : 'Cancelar'}
                  </button>
                </div>
              </div>
            )}

            {isEditingThis && editingMode.mode === 'dismiss' && (
              <div className="mt-4 space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs">
                <p className="font-semibold text-neutral-900">
                  {isPt ? 'Marcar como dispensado / não aplicável' : 'Marcar como exceptuado / no aplicable'}
                </p>
                <p className="text-neutral-700">
                  {isPt
                    ? 'Este item deixará de contar como pendência. Você pode reativá-lo a qualquer momento.'
                    : 'Este control dejará de sumar en tus pendientes. Podés reactivarlo cuando quieras.'}
                </p>
                <label className="block text-neutral-700">
                  {isPt ? 'Motivo' : 'Motivo'}
                  <input
                    type="text"
                    value={dismissReason}
                    onChange={(e) => setDismissReason(e.target.value)}
                    placeholder={isPt ? 'Ex.: Indicação médica diferente, não se aplica ao meu caso' : 'Ej.: Indicación médica diferente, no aplica a mi caso'}
                    className="mt-1 block w-full rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-neutral-900"
                  />
                </label>
                {actionError && <p role="alert" className="text-red-700 font-medium">{actionError}</p>}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void submitDismiss(screening)}
                    className="rounded-full bg-[#0EA5E9] px-4 py-1.5 font-semibold text-[#050505] hover:bg-[#38BDF8] disabled:opacity-50"
                  >
                    {isPt ? 'Confirmar' : 'Confirmar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingMode(null)}
                    className="rounded-full border border-sky-200 bg-white px-4 py-1.5 font-medium text-neutral-700 hover:bg-sky-100"
                  >
                    {isPt ? 'Cancelar' : 'Cancelar'}
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
