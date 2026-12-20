import type { UUID } from '../contracts/common.js'

export function createId(prefix = 'id'): UUID {
  return `${prefix}_${crypto.randomUUID()}`
}

export function nowIso(): string {
  return new Date().toISOString()
}
