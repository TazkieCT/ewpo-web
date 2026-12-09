export function newId(): string {
  return crypto.randomUUID()
}

export function newToken(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function nowTs(): string {
  return new Date().toISOString()
}
