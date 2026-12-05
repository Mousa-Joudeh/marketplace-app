export function resolveDataMode(env = import.meta.env) {
  return env.DEV &&
    !env.PROD &&
    env.MODE === 'development' &&
    env.VITE_DATA_MODE === 'mock'
    ? 'mock'
    : 'api'
}
