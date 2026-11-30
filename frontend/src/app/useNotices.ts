import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { markAllRead, markRead, unreadCount } from '@/api/notifications'

const COUNT_EVERY = 60_000 // the header's count stays roughly current without a socket

export function useUnreadCount() {
  return useQuery({
    queryKey: ['notifications', 'count'],
    queryFn: ({ signal }) => unreadCount(signal),
    refetchInterval: COUNT_EVERY,
    meta: { silent: true },
  })
}

/** Mark one or all read; every list and the count refresh after. */
export function useMarkRead() {
  const queryClient = useQueryClient()
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['notifications'] })
  return {
    one: useMutation({ mutationFn: markRead, onSuccess: refresh }),
    all: useMutation({ mutationFn: markAllRead, onSuccess: refresh }),
  }
}
