import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNotifications } from '@/store/notifications'
import { adminAuthApi } from '../api/admin-auth.api.js'

const sessionKey = ['admin-session']

export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) => adminAuthApi.me(signal),
    retry: false,
    staleTime: 15_000,
  })
}

export function useRefreshAdminSession() {
  const queryClient = useQueryClient()

  return async function refreshAdminSession() {
    const user = await adminAuthApi.me()
    const previous = queryClient.getQueryState(sessionKey)

    if (previous?.status !== 'success' || previous.data?.id !== user.id) {
      await queryClient.cancelQueries()
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== sessionKey[0],
      })
      useNotifications.getState().clear()
    }

    queryClient.setQueryData(sessionKey, user)
  }
}
