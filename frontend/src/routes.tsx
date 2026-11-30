import { createBrowserRouter, type RouteObject } from 'react-router'

import { RequireAuth } from '@/auth/RequireAuth'
import { Landing } from '@/pages/Landing'
import { NotFound } from '@/pages/NotFound'

// Data-mode routes: https://reactrouter.com/start/data/routing
/** While a lazily loaded page's code arrives on a first visit: silent on screen, announced. */
const loading = (
  <p role="status" className="sr-only">
    Loading…
  </p>
)

export const routes: RouteObject[] = [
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

// Created once, outside the React tree, as the docs require:
// https://reactrouter.com/start/data/installation
export const router = createBrowserRouter(routes)
