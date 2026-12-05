import { adminAuthApi } from '../api/admin-auth.api.js'
import { useRefreshAdminSession } from './use-admin-session.js'

export function useAdminMfa() {
  const refreshAdminSession = useRefreshAdminSession()

  return async function verify(values) {
    await adminAuthApi.verify(values)
    await refreshAdminSession()
  }
}
