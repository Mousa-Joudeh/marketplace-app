import { adminAuthApi } from '../api/admin-auth.api.js'
import { useRefreshAdminSession } from './use-admin-session.js'

export function useAdminSignIn() {
  const refreshAdminSession = useRefreshAdminSession()

  return async function signIn(credentials) {
    const result = await adminAuthApi.login(credentials)
    if (!result.two_factor) await refreshAdminSession()
    return result
  }
}
