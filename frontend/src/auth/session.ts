import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query'

import { api, ApiError } from '@/api/client'
import type { components } from '@/api/schema'

export type SessionUser = components['schemas']['UserResponse']

export const sessionKey = ['session'] as const

type SessionResponse = components['schemas']['SessionResponse']

/** The signed-in user, or null when signed out. The endpoint answers 200 either way, so a
 *  signed-out visit logs no failed request; a 401 (say, from an older API) still means signed out. */
export async function fetchSession(signal?: AbortSignal): Promise<SessionUser | null> {
  try {
    const { user } = await api<SessionResponse>('/auth/session', { signal })
    return user ?? null
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

const notSession = { predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[0] !== sessionKey[0] }

/** Someone is signed in, maybe someone new: nothing cached for whoever came before may show. */
export function startSession(client: QueryClient, user: SessionUser) {
  client.removeQueries(notSession)
  client.setQueryData(sessionKey, user)
}

/** Signed out, deleted or lapsed: drop everything cached for them, then the session itself. Callers
 *  leaving a signed-in page navigate away first (see AccountMenu), or its guard redirects to sign-in. */
export function endSession(client: QueryClient) {
  client.removeQueries(notSession)
  client.setQueryData(sessionKey, null)
}

/** Shared by useSession and the routes' prefetch (routes.tsx). */
export const sessionQuery = queryOptions({
  queryKey: sessionKey,
  queryFn: ({ signal }) => fetchSession(signal),
  staleTime: 60_000,
  retry: false,
  meta: { silent: true }, // the guard shows its own state; no toast for a signed-out visitor
})

export function useSession() {
  return useQuery(sessionQuery)
}
