import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'

import { openDemoWorkspace } from '@/api/demo'

import { startSession } from './session'

/** Creates the visitor's private demo workspace, signs them in and opens `to`. */
export function useOpenDemo(to = '/documents') {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: openDemoWorkspace,
    onSuccess: (workspace) => {
      startSession(queryClient, workspace.user)
      navigate(to)
    },
  })
}
