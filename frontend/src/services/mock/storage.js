const key = name => 'marketplace-admin:demo-records:' + name

export function readMockRecords(name, fallback) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(name)))
    return Array.isArray(saved) ? saved : fallback
  } catch {
    return fallback
  }
}

export function saveMockRecords(name, records) {
  try {
    sessionStorage.setItem(key(name), JSON.stringify(records))
  } catch {
    // Records remain available in memory when storage is unavailable.
  }
}
