import { t } from '@/store/i18nStore'
import { API_ERROR_CATALOG } from '@/api/apiErrorCatalog'

/**
 * Turn a failed API response into the message the user should see.
 *
 * The backend wraps every error as `{ data: null, error: "<message>" }`
 * (validation errors add `detail: [{ msg }]`). The server's own message is
 * always preferred; a status-based fallback is used only when it sends none.
 */

interface ErrorBody {
  detail?: unknown
  error?: unknown
}

/** Codes the backend sends in `error` instead of a readable sentence. */
const ERROR_CODES = new Set(['validation_error', 'internal_server_error'])

/** Translate a known backend sentence, keeping a trailing ": detail" only where the catalog says so. */
function localize(message: string): string {
  const lower = message.toLowerCase()
  const hit = API_ERROR_CATALOG.find(([prefix]) => lower.startsWith(prefix.toLowerCase()))
  if (!hit) return message
  const [prefix, key, keepDetail] = hit
  const rest = message.slice(prefix.length)
  return t(`api_error.${key}`) + (keepDetail && rest.startsWith(':') ? rest : '')
}

function validationMessages(detail: unknown): string | null {
  if (!Array.isArray(detail)) return null
  const msgs = detail
    .map((d) => (typeof d === 'object' && d && 'msg' in d ? String((d as { msg: unknown }).msg) : null))
    .filter((m): m is string => Boolean(m))
    .map((m) => m.replace(/^Value error, /, ''))
  return msgs.length ? msgs.join('; ') : null
}

function readable(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text && !ERROR_CODES.has(text) ? text : null
}

function statusFallback(status: number): string {
  if (status >= 500) return t('api_error.server')
  const known = [400, 401, 403, 404, 409, 413, 422, 429]
  return known.includes(status) ? t(`api_error.${status}`) : t('api_error.generic')
}

/** Message for an already-parsed error body. */
export function apiErrorMessage(body: unknown, status: number): string {
  const json = (body && typeof body === 'object' ? body : {}) as ErrorBody
  const message = validationMessages(json.detail) ?? readable(json.detail) ?? readable(json.error)
  return message ? localize(message) : statusFallback(status)
}

/** Message for a failed `Response` whose body has not been read yet. */
export async function readApiError(res: Response): Promise<string> {
  const body = await res.json().catch(() => ({}))
  return apiErrorMessage(body, res.status)
}
