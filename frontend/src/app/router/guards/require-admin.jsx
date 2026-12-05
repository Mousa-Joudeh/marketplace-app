import { Navigate, Outlet, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ADMIN_SIGN_IN_PATH } from '@/config/admin-routes'
import { useSession } from '@/features/auth'

export function RequireAdmin() {
  const session = useSession()
  const location = useLocation()

  if (session.isPending)
    return <Skeleton className="mx-auto mt-12 h-32 w-4/5" />

  if (
    [401, 403].includes(session.error?.status) ||
    (!session.error && !session.data)
  ) {
    return (
      <Navigate
        to={ADMIN_SIGN_IN_PATH}
        replace
        state={{
          from: location.pathname + location.search + location.hash,
          denied: session.error?.status === 403,
        }}
      />
    )
  }

  if (session.isError)
    return (
      <main className="mx-auto max-w-md space-y-4 p-6">
        <p role="alert">Could not verify your admin session.</p>
        <Button onClick={() => session.refetch()}>Retry</Button>
      </main>
    )

  return <Outlet />
}
