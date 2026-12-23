import { useCallback, useEffect, useState } from 'react'
import type { Locale } from '@/i18n'
import { fetchApi } from '@/lib/api-client'
import {
  hasPermission, PRIVACY_VERSION,
  type ConsentReceipt, type PrivacySnapshot, type PrivacyScope,
} from '@/lib/patients/data/portal-privacy'

export const PRIVACY_API = '/api/patients/profile/privacy'

export function usePortalPrivacy(locale: Locale) {
  const [snapshot, setSnapshot] = useState<PrivacySnapshot | null>(null)
  const [saving, setSaving] = useState<PrivacyScope | null>(null)
  const [failed, setFailed] = useState(false)
  const refresh = useCallback(async () => {
    try {
      const data = await fetchApi<PrivacySnapshot>(PRIVACY_API)
      setSnapshot(data)
      setFailed(false)
    } catch {
      setSnapshot(null)
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
    function onVisible() {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  async function setPermission(scope: PrivacyScope, granted: boolean) {
    if (saving) return
    setSaving(scope)
    try {
      const { receipts } = await fetchApi<{ receipts: ConsentReceipt[] }>(PRIVACY_API, {
        method: 'PATCH', body: { scope, granted, version: PRIVACY_VERSION, locale },
      })
      setSnapshot(current => current && { ...current, receipts })
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setSaving(null)
    }
  }

  return {
    snapshot, failed, saving, refresh, setPermission,
    allowed: (scope: PrivacyScope) => hasPermission(snapshot?.receipts ?? [], scope),
  }
}
