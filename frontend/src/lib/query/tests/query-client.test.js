import { describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '../query-client.js'

const sessionKey = ['admin-session']

describe('Admin QueryClient', () => {
  it('preserves query defaults', () => {
    expect(createQueryClient().getDefaultOptions().queries).toEqual({
      staleTime: 30_000,
      retry: false,
      refetchOnWindowFocus: 'always',
    })
  })

  it.each([401, 403])(
    'invalidates the session when a protected query returns %i',
    async (status) => {
      const client = createQueryClient()
      client.setQueryData(sessionKey, { id: 1 })
      const error = Object.assign(new Error('Access error'), { status })

      try {
        await expect(
          client.fetchQuery({
            queryKey: ['admin-records'],
            queryFn: () => Promise.reject(error),
          }),
        ).rejects.toBe(error)
        expect(client.getQueryState(sessionKey).isInvalidated).toBe(true)
      } finally {
        client.clear()
      }
    },
  )

  it.each([
    [sessionKey, 401],
    [['admin-records'], 500],
  ])(
    'does not invalidate the session for query %j with status %i',
    async (queryKey, status) => {
      const client = createQueryClient()
      const invalidate = vi.spyOn(client, 'invalidateQueries')
      client.setQueryData(sessionKey, { id: 1 })
      const error = Object.assign(new Error('Request failed'), { status })

      try {
        await expect(
          client.fetchQuery({
            queryKey,
            queryFn: () => Promise.reject(error),
            staleTime: 0,
          }),
        ).rejects.toBe(error)
        expect(invalidate).not.toHaveBeenCalled()
      } finally {
        invalidate.mockRestore()
        client.clear()
      }
    },
  )
})
