import { describe, expect, it } from 'vitest'
import { resolveDataMode } from '../env.config.js'

const development = { DEV: true, PROD: false, MODE: 'development' }

describe('data mode', () => {
  it('uses API mode when the development setting is absent or unrecognized', () => {
    expect(resolveDataMode(development)).toBe('api')
    expect(resolveDataMode({ ...development, VITE_DATA_MODE: 'unknown' })).toBe(
      'api',
    )
    expect(resolveDataMode({ ...development, VITE_DATA_MODE: 'api' })).toBe(
      'api',
    )
  })

  it('allows explicit mock mode in local Vite development', () => {
    expect(resolveDataMode({ ...development, VITE_DATA_MODE: 'mock' })).toBe(
      'mock',
    )
  })

  it('keeps production and non-development modes on the API', () => {
    expect(
      resolveDataMode({
        DEV: false,
        PROD: true,
        MODE: 'development',
        VITE_DATA_MODE: 'mock',
      }),
    ).toBe('api')
    expect(
      resolveDataMode({
        ...development,
        MODE: 'production',
        VITE_DATA_MODE: 'mock',
      }),
    ).toBe('api')
  })
})
