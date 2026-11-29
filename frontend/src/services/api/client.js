export class ApiError extends Error {
  constructor(status, message, errors = {}) {
    super(message)
    this.status = status
    this.errors = errors
  }
}

const messages = {
  401: 'Your session has expired. Sign in again.',
  403: 'This account does not have active administrator access.',
  404: 'The requested record could not be found.',
  409: 'The requested change conflicts with the current record state.',
  419: 'Your session needs to be refreshed. Please try again.',
  429: 'Too many attempts. Please try again later.',
  502: 'The AI service could not complete the request.',
  503: 'The AI service is unavailable.',
}

export async function request(path, { method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET') {
    const token = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)?.[1]
    if (token) headers['X-XSRF-TOKEN'] = decodeURIComponent(token)
  }
  const response = await fetch(path, {
    method, signal, headers, credentials: 'include', cache: 'no-store',
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = response.headers.get('content-type')?.includes('application/json')
  const data = json ? await response.json() : null
  if (!response.ok) {
    const retryAfter = response.headers.get('retry-after')
    const retryAt = retryAfter && (/^\d+$/.test(retryAfter) ? Date.now() + Number(retryAfter) * 1000 : Date.parse(retryAfter))
    const wait = Number.isFinite(retryAt) ? Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)) : 0
    if (response.status === 429 && wait > 0) {
      const error = new ApiError(429, 'Too many attempts. Try again in ' + wait + ' seconds.')
      error.retryAt = retryAt
      throw error
    }
    throw new ApiError(response.status, messages[response.status] ||
      (response.status === 422 ? 'Check the highlighted fields.' : 'The request could not be completed.'),
    data?.errors)
  }
  if (response.status !== 204 && !json) throw new Error('The server returned an unexpected response.')
  return data
}
