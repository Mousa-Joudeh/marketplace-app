import { resolveDataMode } from '@/config/env.config.js'
import { ApiError, postWithCsrf, request } from '@/services/api/client'

export const mockMode = resolveDataMode() === 'mock'
const sessionKey = 'marketplace-admin:demo-session'
const demoAdmin = { id: 1, name: 'Demo Admin' }
let challenge = false

function requireDemoSession() {
  if (sessionStorage.getItem(sessionKey) !== 'active')
    throw new ApiError(401, 'Sign in to continue.')
  return demoAdmin
}

async function passwordResetUnavailable() {
  throw new ApiError(503, 'Password reset is unavailable in demo mode.')
}

export const adminAuthApi = mockMode
  ? {
      requestPasswordReset: passwordResetUnavailable,
      resetPassword: passwordResetUnavailable,
      async me() {
        return requireDemoSession()
      },
      async login({ email, password }) {
        challenge = false
        sessionStorage.removeItem(sessionKey)
        if (
          !['admin@example.test', 'admin-2fa@example.test'].includes(
            email.toLowerCase(),
          ) ||
          password !== 'demo-password'
        ) {
          throw new ApiError(422, 'Check your credentials.', {
            email: ['These credentials do not match our records.'],
          })
        }
        challenge = email.toLowerCase() === 'admin-2fa@example.test'
        if (!challenge) sessionStorage.setItem(sessionKey, 'active')
        return { two_factor: challenge }
      },
      async verify(values) {
        if (!challenge) throw new ApiError(401, 'Restart sign-in.')
        if (
          values.code !== '123456' &&
          values.recovery_code !== 'demo-recovery'
        ) {
          throw new ApiError(422, 'Invalid verification value.')
        }
        challenge = false
        sessionStorage.setItem(sessionKey, 'active')
      },
      async logout() {
        challenge = false
        sessionStorage.removeItem(sessionKey)
      },
    }
  : {
      me: (signal) => request('/api/admin/me', { signal }),
      login: (body) => postWithCsrf('/login', body, true),
      verify: (body) => postWithCsrf('/two-factor-challenge', body),
      logout: () => postWithCsrf('/logout'),
      requestPasswordReset: (body) =>
        postWithCsrf('/forgot-password', body, true),
      resetPassword: (body) => postWithCsrf('/reset-password', body, true),
    }
