import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'

import { ApiError } from '@/api/client'
import { endSession, sessionKey } from '@/auth/session'

import { notifyError } from './errors'

// Every failed query or mutation is shown once, the same way (Phase 9 F3). A request opts out with
// `meta: { silent: true }` when its screen shows the failure itself.
export function createQueryClient(): QueryClient {
  // A 401 while signed in means the session lapsed on the server: end it here too, so the guard
  // sends the visitor to sign in (with the way back) instead of each page showing "not signed in".
  // Signed out, a 401 is an answer to a sign-in attempt, and the form shows it.
  const lapsed = (error: unknown) =>
    error instanceof ApiError && error.status === 401 && Boolean(client.getQueryData(sessionKey))

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (lapsed(error)) return endSession(client)
        if (!query.meta?.silent) notifyError(error)
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        if (lapsed(error)) return endSession(client)
        if (!mutation.meta?.silent) notifyError(error)
      },
    }),
    defaultOptions: {
      queries: {
        // Retry only what might succeed next time: network trouble and server errors, twice.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ApiError && error.status > 0 && error.status < 500),
      },
    },
  })
  return client
}
