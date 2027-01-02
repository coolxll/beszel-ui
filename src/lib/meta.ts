/**
 * Unified system metadata lookup (`VITE_SYSTEM_META`) with full backward
 * compatibility for legacy `VITE_SYSTEM_FLAGS`.
 *
 * All personal host groups, country flags, traffic quotas, custom billing
 * reset days, interface overrides, tags, and expiry dates live in env config
 * so the repository stays 100% generic.
 */

import type { SystemDetails } from './types'

export type QuotaMode = 'both' | 'out' | 'in'

export interface SystemMetaEntry {
  group?: string
  alias?: string
  flag?: string
  iface?: string | string[]
  quotaGb?: number
  resetDay?: number
  quotaMode?: QuotaMode
  tags?: string[]
  expiresAt?: string
  price?: string
  hw?: string
}

export type SystemMetaMap = Record<string, SystemMetaEntry>

const COUNTRY_CODE_ALIASES: Readonly<Record<string, string>> = {
  uk: 'gb',
}

/**
 * Normalize either a 2-letter ISO code ("US", "jp", "uk") or a 2-codepoint
 * regional-indicator flag emoji ("🇺🇸") into a lowercase ISO 3166-1 alpha-2 code.
 */
export function normalizeCountryCode(raw: string | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  if (/^[a-zA-Z]{2}$/.test(trimmed)) {
    const lower = trimmed.toLowerCase()
    return COUNTRY_CODE_ALIASES[lower] ?? lower
  }

  const chars = [...trimmed]
  if (chars.length === 2) {
    const cp0 = chars[0]!.codePointAt(0) ?? 0
    const cp1 = chars[1]!.codePointAt(0) ?? 0
    const A = 0x1f1e6
    const Z = 0x1f1ff
    if (cp0 >= A && cp0 <= Z && cp1 >= A && cp1 <= Z) {
      const lower =
        String.fromCharCode(97 + (cp0 - A)) + String.fromCharCode(97 + (cp1 - A))
      return COUNTRY_CODE_ALIASES[lower] ?? lower
    }
  }

  return null
}

/** Convert a 2-letter ISO code to its regional-indicator emoji (or pass through emoji). */
export function countryCodeToFlag(code: string | undefined): string | null {
  if (!code) return null
  const trimmed = code.trim()
  if (trimmed.length !== 2) {
    // Allow users to supply a literal flag emoji directly.
    return [...trimmed].length === 2 ? trimmed : null
  }
  const lower = trimmed.toLowerCase()
  const A = 0x1f1e6
  const a = 'a'.charCodeAt(0)
  const c0 = lower.charCodeAt(0)
  const c1 = lower.charCodeAt(1)
  if (c0 < a || c0 > a + 25 || c1 < a || c1 > a + 25) return null
  return String.fromCodePoint(A + (c0 - a), A + (c1 - a))
}

function normalizeResetDay(v: unknown): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined
  const rounded = Math.trunc(v)
  if (rounded < 1 || rounded > 28) return Math.min(28, Math.max(1, rounded))
  return rounded
}

function normalizeQuotaMode(v: unknown): QuotaMode | undefined {
  if (v === 'both' || v === 'out' || v === 'in') return v
  return undefined
}

function normalizeIface(v: unknown): string | string[] | undefined {
  if (typeof v === 'string') {
    const parts = v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (parts.length === 0) return undefined
    return parts.length === 1 ? parts[0] : parts
  }
  if (Array.isArray(v)) {
    const parts = v
      .filter((s): s is string => typeof s === 'string')
      .map((s) => s.trim())
      .filter(Boolean)
    return parts.length > 0 ? parts : undefined
  }
  return undefined
}

function normalizeEntry(raw: unknown): SystemMetaEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  const entry: SystemMetaEntry = {}
  if (typeof obj.group === 'string' && obj.group.trim()) entry.group = obj.group.trim()
  if (typeof obj.alias === 'string' && obj.alias.trim()) entry.alias = obj.alias.trim()
  if (typeof obj.flag === 'string' && obj.flag.trim()) entry.flag = obj.flag.trim()
  const iface = normalizeIface(obj.iface)
  if (iface) entry.iface = iface
  if (typeof obj.quotaGb === 'number' && Number.isFinite(obj.quotaGb) && obj.quotaGb > 0) {
    entry.quotaGb = obj.quotaGb
  }
  const resetDay = normalizeResetDay(obj.resetDay)
  if (resetDay !== undefined) entry.resetDay = resetDay
  const quotaMode = normalizeQuotaMode(obj.quotaMode)
  if (quotaMode) entry.quotaMode = quotaMode
  if (Array.isArray(obj.tags)) {
    const tags = obj.tags
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.trim())
      .filter(Boolean)
    if (tags.length > 0) entry.tags = tags
  }
  if (typeof obj.expiresAt === 'string' && obj.expiresAt.trim()) {
    entry.expiresAt = obj.expiresAt.trim()
  }
  if (typeof obj.price === 'string' && obj.price.trim()) entry.price = obj.price.trim()
  if (typeof obj.hw === 'string' && obj.hw.trim()) entry.hw = obj.hw.trim()
  return entry
}

/**
 * Pure parser for `VITE_SYSTEM_META` and legacy `VITE_SYSTEM_FLAGS`.
 * Keys are normalized to lowercase for case-insensitive host matching.
 */
export function parseSystemMeta(
  rawMeta?: string,
  rawFlags?: string,
): SystemMetaMap {
  const map: SystemMetaMap = {}

  if (rawFlags) {
    try {
      const parsed = JSON.parse(rawFlags) as Record<string, unknown>
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.trim()) {
            map[k.toLowerCase()] = { flag: v.trim().toLowerCase() }
          }
        }
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[beszel-ui] VITE_SYSTEM_FLAGS is not valid JSON:', err)
    }
  }

  if (rawMeta) {
    try {
      const parsed = JSON.parse(rawMeta) as Record<string, unknown>
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          const entry = normalizeEntry(v)
          if (!entry) continue
          const key = k.toLowerCase()
          map[key] = { ...map[key], ...entry }
        }
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[beszel-ui] VITE_SYSTEM_META is not valid JSON:', err)
    }
  }

  return map
}

const ENV_META_MAP: SystemMetaMap = parseSystemMeta(
  typeof import.meta !== 'undefined'
    ? ((import.meta.env as Record<string, string | undefined> | undefined)?.VITE_SYSTEM_META)
    : undefined,
  typeof import.meta !== 'undefined'
    ? ((import.meta.env as Record<string, string | undefined> | undefined)?.VITE_SYSTEM_FLAGS)
    : undefined,
)

export interface SystemLookupLike {
  name?: string
  host?: string
  info?: { h?: string }
}

/**
 * Resolve metadata for a system by matching `name`, `host`, `details.hostname`,
 * or `info.h` (case-insensitive). Optional `fallback` (e.g. mock metadata in
 * demo mode) fills any unset fields.
 */
export function resolveSystemMeta(
  sys: SystemLookupLike,
  details?: Pick<SystemDetails, 'hostname'> | null,
  map: SystemMetaMap = ENV_META_MAP,
  fallback?: SystemMetaEntry,
): SystemMetaEntry {
  const candidates = [sys.name, sys.host, details?.hostname, sys.info?.h]
  let matched: SystemMetaEntry | undefined
  for (const c of candidates) {
    if (!c) continue
    const found = map[c.toLowerCase()]
    if (found) {
      matched = found
      break
    }
  }
  if (!matched && !fallback) return {}
  if (!matched) return { ...fallback }
  if (!fallback) return { ...matched }
  return { ...fallback, ...matched }
}

export function flagFromMeta(
  sys: SystemLookupLike,
  details?: Pick<SystemDetails, 'hostname'> | null,
  fallback?: SystemMetaEntry,
  map: SystemMetaMap = ENV_META_MAP,
): string | null {
  const entry = resolveSystemMeta(sys, details, map, fallback)
  return countryCodeToFlag(entry.flag)
}

export function getEnvMetaMap(): SystemMetaMap {
  return ENV_META_MAP
}

/** Parse `expiresAt` ISO date and return days remaining (negative when expired). */
export function daysUntilExpiry(expiresAt: string | undefined, nowMs = Date.now()): number | null {
  if (!expiresAt) return null
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(expiresAt)
    ? `${expiresAt}T23:59:59`
    : expiresAt
  const target = Date.parse(normalized)
  if (!Number.isFinite(target)) return null
  return Math.ceil((target - nowMs) / 86_400_000)
}
