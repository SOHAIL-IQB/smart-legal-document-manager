import { api, ApiError } from '@/api/client'

/**
 * Downloads everything the app keeps about you as the JSON file the API names
 * (`Content-Disposition`). A plain request, not `api()`: the body is a file to save, not to read.
 */
export async function downloadExport(): Promise<string> {
  let response: Response
  try {
    response = await fetch('/api/auth/me/export', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
  } catch {
    throw new ApiError(0, 'network_error', "Can't reach Inkstep. Check your connection and try again.", null)
  }
  if (!response.ok) {
    let message = `The export failed (HTTP ${response.status}). Please try again.`
    let requestId = response.headers.get('X-Request-ID')
    try {
      const body = (await response.json()) as { error?: { message?: string; request_id?: string } }
      message = body.error?.message ?? message
      requestId = body.error?.request_id ?? requestId
    } catch {
      // not JSON: keep the generic message
    }
    throw new ApiError(response.status, 'export_failed', message, requestId)
  }
  const name =
    /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? 'inkstep-export.json'
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
  return name
}

export const deleteAccount = (password: string) =>
  api<void>('/auth/me', { method: 'DELETE', body: { password } })
