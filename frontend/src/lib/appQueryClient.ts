import { createQueryClient } from './queryClient'

/** The app's one query client: main.tsx provides it to the tree, and the routes' loaders
 *  (routes.tsx) prefetch into it before the pages they lead to have loaded. */
export const queryClient = createQueryClient()
