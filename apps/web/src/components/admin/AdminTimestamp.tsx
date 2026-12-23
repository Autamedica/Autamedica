'use client';

import { useAdminPreferences } from '../../hooks/admin/useAdminPreferences';
import type { Locale } from '../../i18n/index';

export interface AdminTimestampProps {
  value: Date | string | number | null | undefined;
  recordTimeZone?: string | null;
  recordCountry?: string | null;
  mode?: 'datetime' | 'date' | 'time';
  includeSeconds?: boolean;
  showDual?: boolean;
  emptyLabel?: string;
  className?: string;
  initialLocale?: Locale;
}

/**
 * Single canonical timestamp display component for the entire Admin surface (Issue #1072).
 *
 * - Always renders UTC instants in the operator's active IANA timezone with explicit offset label.
 * - Shows exact UTC ISO in the tooltip (`title`) and `<time dateTime={...}>`.
 * - When `recordTimeZone` or `recordCountry` belongs to a different UTC offset (or calendar day),
 *   displays the record's local time alongside the operator's time.
 */
export function AdminTimestamp({
  value,
  recordTimeZone = null,
  recordCountry = null,
  mode = 'datetime',
  includeSeconds = false,
  showDual = true,
  emptyLabel = '—',
  className = '',
  initialLocale,
}: AdminTimestampProps) {
  const { dict, formatDate, formatTime, formatDualDateTime } = useAdminPreferences({
    initialLocale,
  });

  if (value === null || value === undefined || value === '') {
    return <span className={className}>{emptyLabel}</span>;
  }

  const dual = formatDualDateTime(value, {
    timeZone: recordTimeZone,
    country: recordCountry,
    includeSeconds,
  });

  if (!dual.valid) {
    return <span className={className}>{emptyLabel}</span>;
  }

  const primaryText =
    mode === 'date'
      ? formatDate(value, { emptyLabel })
      : mode === 'time'
        ? formatTime(value, { includeSeconds, emptyLabel })
        : dual.operatorText;

  const tooltip = [
    `${dict.admin.preferencesBar.operatorTimeLabel}: ${dual.operatorText} [${dual.operatorTimeZone}]`,
    dual.differs && dual.recordText
      ? `${dict.admin.preferencesBar.recordTimeLabel}: ${dual.recordText} [${dual.recordTimeZone}]`
      : null,
    `${dict.admin.preferencesBar.utcReference}: ${dual.utcIso}`,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <span className={`inline-flex flex-col ${className}`}>
      <time dateTime={dual.utcIso} title={tooltip} className="tabular-nums">
        {primaryText}
      </time>
      {showDual && mode === 'datetime' && dual.differs && dual.recordText && (
        <span className="text-[11px] leading-4 text-slate-500 tabular-nums">
          {dict.admin.preferencesBar.recordTimeLabel}: {dual.recordText}
        </span>
      )}
    </span>
  );
}
