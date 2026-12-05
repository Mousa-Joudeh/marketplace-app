import { QueryCache, QueryClient } from '@tanstack/react-query'

export function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: false,
        refetchOnWindowFocus: 'always',
      },
    },
    queryCache: new QueryCache({
      onError(error, query) {
        if (
          [401, 403].includes(error?.status) &&
          query.queryKey[0] !== 'admin-session'
        ) {
          void client.invalidateQueries({ queryKey: ['admin-session'] })
        }
      },
    }),
  })

  return client
}
