import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { router } from './app/App.jsx'
import { PreferencesProvider } from './app/providers/Preferences'
import { brand } from './config/brand'
import './styles/globals.css'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: 'always' } },
  queryCache: new QueryCache({
    onError(error, query) {
      if ([401, 403].includes(error.status) && query.queryKey[0] !== 'admin-session') {
        void queryClient.invalidateQueries({ queryKey: ['admin-session'] })
      }
    },
  }),
})

document.title = brand.name

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PreferencesProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </PreferencesProvider>
  </StrictMode>,
)
