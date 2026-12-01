import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { Toaster } from 'sonner'

import './index.css'

import { queryClient } from '@/lib/appQueryClient'
import { prefetchSession, router } from '@/routes'

prefetchSession(queryClient) // alongside the page's code, not after it

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster
        containerAriaLabel="Messages" // "Notifications" is the inbox and its page
        toastOptions={{
          // A washi slip: the grain and a paper shadow (colours come from index.css).
          style: {
            backgroundImage: 'var(--grain-ground)',
            boxShadow: '0 2px 4px rgb(var(--paper-shadow) / 0.18), 0 14px 30px -10px rgb(var(--paper-shadow) / 0.4)',
            fontSize: '0.9375rem',
          },
        }}
      />
    </QueryClientProvider>
  </StrictMode>,
)
