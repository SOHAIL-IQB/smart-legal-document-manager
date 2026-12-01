import type { QueryClient } from '@tanstack/react-query'
import { createBrowserRouter, type LoaderFunctionArgs, type RouteObject } from 'react-router'

import { documentQuery, membersQuery, versionsQuery } from '@/api/document'
import { RequireAuth } from '@/auth/RequireAuth'
import { sessionQuery } from '@/auth/session'
import { queryClient } from '@/lib/appQueryClient'
import { Landing } from '@/pages/Landing'
import { NotFound } from '@/pages/NotFound'

// Data-mode routes: https://reactrouter.com/start/data/routing
/** While a lazily loaded page's code arrives on a first visit: silent on screen, announced. */
const loading = (
  <p role="status" className="sr-only">
    Loading…
  </p>
)

// Requests started early, returning at once (Phase 10 V4). The session check waited for every
// lazy chunk, and a document's own requests then waited for it and for each other. Nothing waits on
// these: the pages read the same cache entries and show their own loading and failures.

/** At startup (main.tsx), in parallel with the page's code. Not a root loader: that would hold
 *  every page's first render, the landing page's too, until the router had run it. */
export function prefetchSession(client: QueryClient) {
  void client.prefetchQuery(sessionQuery)
}

/** A route loader runs in parallel with its route's `lazy` code:
 *  https://reactrouter.com/start/data/route-object#loader */
function prefetchDocument(client: QueryClient) {
  return ({ params }: LoaderFunctionArgs) => {
    const id = Number(params.documentId)
    if (Number.isInteger(id) && id > 0) {
      client
        .ensureQueryData(sessionQuery)
        .then((user) => {
          if (!user) return // signed out: nothing to ask, and a 401 would only reach the console
          void client.prefetchQuery(documentQuery(id))
          void client.prefetchQuery(versionsQuery(id))
          void client.prefetchQuery(membersQuery(id))
        })
        .catch(() => {}) // the guard shows a failed session check itself
    }
    return null
  }
}

export const createRoutes = (client: QueryClient): RouteObject[] => [
  {
    // One fallback for every lazy page opened directly:
    // https://reactrouter.com/start/data/route-object#hydratefallback
    hydrateFallbackElement: loading,
    children: [
      { path: '/', element: <Landing /> },
      // The account pages carry the form libraries, so they load when visited, not with the landing page:
      // https://reactrouter.com/start/data/route-object#lazy
      { path: '/sign-in', lazy: async () => ({ Component: (await import('@/pages/SignIn')).SignIn }) },
      { path: '/sign-up', lazy: async () => ({ Component: (await import('@/pages/SignUp')).SignUp }) },
      {
        element: <RequireAuth />,
        children: [
          {
            // The signed-in app (header, palette, dialogs) loads once someone is signed in.
            lazy: async () => ({ Component: (await import('@/app/AppLayout')).AppLayout }),
            children: [
              {
                path: '/documents',
                lazy: async () => ({ Component: (await import('@/pages/Documents')).Documents }),
              },
              {
                path: '/documents/:documentId',
                loader: prefetchDocument(client),
                lazy: async () => ({ Component: (await import('@/pages/DocumentPage')).DocumentPage }),
              },
              {
                path: '/notifications',
                lazy: async () => ({ Component: (await import('@/pages/Notifications')).Notifications }),
              },
              {
                path: '/account',
                lazy: async () => ({ Component: (await import('@/pages/Account')).Account }),
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]

export const routes = createRoutes(queryClient)

// Created once, outside the React tree, as the docs require:
// https://reactrouter.com/start/data/installation
export const router = createBrowserRouter(routes)
