export interface AdminApiResult<T> {
  success: boolean
  data?: T
  error?: unknown
}

/** Extract a human-readable error message from varied admin JSON payloads. */
export function extractAdminErrorMessage(err: unknown, fallback = 'No se pudo completar la operación'): string {
  if (typeof err === 'string' && err.trim()) return err
  if (err && typeof err === 'object') {
    const value = err as { message?: unknown; code?: unknown; error?: unknown }
    if (typeof value.message === 'string' && value.message.trim()) return value.message
    if (typeof value.code === 'string' && value.code.trim()) return value.code
    if (typeof value.error === 'string' && value.error.trim()) return value.error
    if (value.error && typeof value.error === 'object') {
      const nested = value.error as { message?: unknown; code?: unknown }
      if (typeof nested.message === 'string' && nested.message.trim()) return nested.message
      if (typeof nested.code === 'string' && nested.code.trim()) return nested.code
    }
  }
  return fallback
}

/** Perform an authenticated cookie-bound admin JSON request and unwrap `{ success, data }`. */
export async function fetchAdminJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  })
  const payload = await response.json().catch(() => null) as AdminApiResult<T> | null
  if (!response.ok || !payload?.success) {
    throw new Error(extractAdminErrorMessage(payload?.error ?? payload ?? `HTTP ${response.status}`))
  }
  return (payload.data as T)
}
