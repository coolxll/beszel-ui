import type { QuotaMode } from './meta'
import type {
  Alert,
  CertInfo,
  NetworkMonitorStat,
  StatType,
  StatsRange,
  SystemDetails,
  SystemInfo,
  SystemStat,
  SystemStatPayload,
} from './types'

export const GIB = 1024 ** 3
export const MIB = 1024 ** 2

export type StatsPayload = SystemStatPayload

export interface RangeSpec {
  range: StatsRange
  label: string
  bucket: StatType
  durationMs: number
  refreshMs: number
}

export const STATS_RANGES: Record<StatsRange, RangeSpec> = {
  '1h': {
    range: '1h',
    label: '1小时',
    bucket: '1m',
    durationMs: 60 * 60_000,
    refreshMs: 15_000,
  },
  '12h': {
    range: '12h',
    label: '12小时',
    bucket: '10m',
    durationMs: 12 * 60 * 60_000,
    refreshMs: 30_000,
  },
  '24h': {
    range: '24h',
    label: '24小时',
    bucket: '20m',
    durationMs: 24 * 60 * 60_000,
    refreshMs: 60_000,
  },
  '7d': {
    range: '7d',
    label: '7天',
    bucket: '120m',
    durationMs: 7 * 24 * 60 * 60_000,
    refreshMs: 120_000,
  },
  '30d': {
    range: '30d',
    label: '30天',
    bucket: '480m',
    durationMs: 30 * 24 * 60 * 60_000,
    refreshMs: 300_000,
  },
}

export const STATS_RANGE_LIST: RangeSpec[] = [
  STATS_RANGES['1h'],
  STATS_RANGES['12h'],
  STATS_RANGES['24h'],
  STATS_RANGES['7d'],
  STATS_RANGES['30d'],
]

export function diskMetrics(info: SystemInfo, stats?: StatsPayload) {
  return {
    percent: stats?.dp ?? info.dp,
    usedBytes: stats?.du === undefined ? undefined : stats.du * GIB,
    totalBytes: stats?.d === undefined ? undefined : stats.d * GIB,
  }
}

function toBytes(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value < 0) return undefined
  return value > MIB ? value : value * GIB
}

/** Extract `[totalBytes, usedBytes, buffCacheBytes]` from `stats.mem` (Beszel 0.21 tuple or legacy object). */
export function extractMemTuple(stats?: StatsPayload): {
  totalBytes?: number
  usedBytes?: number
  buffCacheBytes?: number
} {
  const mem = stats?.mem
  if (!mem) return {}
  if (Array.isArray(mem)) {
    return {
      totalBytes: mem[0] > 0 ? mem[0] : undefined,
      usedBytes: mem[1] !== undefined && Number.isFinite(mem[1]) ? mem[1] : undefined,
      buffCacheBytes: mem[2] !== undefined && Number.isFinite(mem[2]) ? mem[2] : undefined,
    }
  }
  return {
    totalBytes: mem.total && mem.total > 0 ? toBytes(mem.total) : undefined,
    usedBytes: toBytes(mem.used),
    buffCacheBytes: toBytes(mem.buffCache ?? mem.cached),
  }
}

export function memoryMetrics(
  info: SystemInfo,
  details?: SystemDetails | null,
  stats?: StatsPayload,
) {
  const tuple = extractMemTuple(stats)
  const detailsTotalBytes =
    details?.memory !== undefined && details.memory > 0
      ? toBytes(details.memory)
      : undefined
  const statsTotalBytes =
    tuple.totalBytes ??
    (stats?.m !== undefined && stats.m > 0 ? stats.m * GIB : undefined)
  const totalBytes = detailsTotalBytes ?? statsTotalBytes

  const percent = stats?.mp ?? info.mp
  const usedBytes =
    tuple.usedBytes ??
    (stats?.mu !== undefined
      ? stats.mu * GIB
      : totalBytes !== undefined && percent !== undefined
        ? totalBytes * (percent / 100)
        : undefined)

  const buffCacheBytes =
    tuple.buffCacheBytes ?? (stats?.mb !== undefined ? stats.mb * GIB : undefined)

  return {
    percent,
    usedBytes,
    totalBytes,
    buffCacheBytes,
  }
}

/**
 * Resolve Max 1m memory percentage from Beszel 0.21 `memm` (bytes, uint64) or
 * `mm` (GiB), gracefully falling back to `mp`.
 */
export function maxMemoryPercent(
  stats: StatsPayload,
  totalBytesFallback?: number,
): number | undefined {
  const tuple = extractMemTuple(stats)
  const totalBytes =
    tuple.totalBytes ??
    (stats.m !== undefined && stats.m > 0 ? stats.m * GIB : totalBytesFallback)

  if (stats.memm !== undefined && Number.isFinite(stats.memm)) {
    // Beszel 0.21 stores `memm` in raw bytes (uint64)
    if (stats.memm > MIB) {
      if (totalBytes && totalBytes > 0) {
        return Math.min(100, Math.max(0, (stats.memm / totalBytes) * 100))
      }
      return stats.mp
    }
    if (
      stats.m !== undefined &&
      stats.m > 0 &&
      stats.memm <= stats.m * 1.05 &&
      stats.mu !== undefined &&
      stats.mp !== undefined &&
      Math.abs(stats.memm - stats.mu) < Math.abs(stats.memm - stats.mp)
    ) {
      return Math.min(100, Math.max(0, (stats.memm / stats.m) * 100))
    }
    return Math.min(100, Math.max(0, stats.memm))
  }

  if (stats.mm !== undefined && Number.isFinite(stats.mm)) {
    if (stats.mm > MIB) {
      if (totalBytes && totalBytes > 0) {
        return Math.min(100, Math.max(0, (stats.mm / totalBytes) * 100))
      }
      return stats.mp
    }
    if (stats.m !== undefined && stats.m > 0 && stats.mm <= stats.m * 1.05) {
      return Math.min(100, Math.max(0, (stats.mm / stats.m) * 100))
    }
    return Math.min(100, Math.max(0, stats.mm))
  }

  return stats.mp
}

/** Resolve Buff/Cache memory percentage for time-series charting. */
export function buffCachePercent(
  stats: StatsPayload,
  totalBytesFallback?: number,
): number | null {
  const tuple = extractMemTuple(stats)
  const totalBytes =
    tuple.totalBytes ??
    (stats.m !== undefined && stats.m > 0 ? stats.m * GIB : totalBytesFallback)
  const bcBytes =
    tuple.buffCacheBytes ?? (stats.mb !== undefined ? stats.mb * GIB : undefined)
  if (!totalBytes || totalBytes <= 0 || bcBytes === undefined) return null
  return Math.min(100, Math.max(0, (bcBytes / totalBytes) * 100))
}

export function networkRates(stats?: StatsPayload, useMax = false) {
  if (useMax && stats?.bm) {
    return {
      sentBps: stats.bm[0],
      recvBps: stats.bm[1],
    }
  }
  if (stats?.b) {
    return {
      sentBps: stats.b[0],
      recvBps: stats.b[1],
    }
  }

  return {
    recvBps: stats?.nr,
    sentBps: stats?.ns,
  }
}

export function diskIoRates(stats?: StatsPayload, useMax = false) {
  if (useMax && stats?.diom) {
    return {
      readBps: stats.diom[0],
      writeBps: stats.diom[1],
    }
  }
  if (stats?.dio) {
    return {
      readBps: stats.dio[0],
      writeBps: stats.dio[1],
    }
  }
  if (stats?.dr !== undefined || stats?.dw !== undefined) {
    return {
      readBps: (stats.dr ?? 0) * MIB,
      writeBps: (stats.dw ?? 0) * MIB,
    }
  }
  return { readBps: undefined, writeBps: undefined }
}

/** Extract battery percentage from `bat` (supports `[percent, state]` tuple or plain number). */
export function batteryPercent(
  bat: [number, number] | number | undefined,
): number | undefined {
  if (bat === undefined) return undefined
  if (Array.isArray(bat)) {
    const pct = bat[0]
    return typeof pct === 'number' && Number.isFinite(pct) ? pct : undefined
  }
  return typeof bat === 'number' && Number.isFinite(bat) ? bat : undefined
}

// ---------- Network interface filtering & billing-cycle traffic ----------

const VIRTUAL_IFACE_PATTERNS: RegExp[] = [
  /^lo$/i,
  /^docker/i,
  /^veth/i,
  /^br-/i,
  /^tailscale/i,
  /^wg/i,
  /^tun/i,
  /^tap/i,
  /^virbr/i,
  /^cni/i,
  /^flannel/i,
  /^cali/i,
  /^podman/i,
]

export function isVirtualInterface(name: string): boolean {
  return VIRTUAL_IFACE_PATTERNS.some((re) => re.test(name))
}

export function normalizeAllowedIfaces(
  iface?: string | string[],
): Set<string> | null {
  if (!iface) return null
  const list = Array.isArray(iface)
    ? iface
    : iface
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
  if (list.length === 0) return null
  return new Set(list.map((s) => s.toLowerCase()))
}

/**
 * Determine whether a network interface should be counted in traffic totals.
 * Explicit per-host `iface` overrides the default virtual-interface exclusion.
 */
export function shouldIncludeInterface(
  name: string,
  ifaceOverride?: string | string[],
): boolean {
  const allowed = normalizeAllowedIfaces(ifaceOverride)
  if (allowed) return allowed.has(name.toLowerCase())
  return !isVirtualInterface(name)
}

export interface NetworkTotals {
  sentBytes: number
  recvBytes: number
}

export interface TrafficCalcOptions {
  iface?: string | string[]
}

const BUCKET_ORDER: StatType[] = ['480m', '120m', '20m', '10m', '1m']

/**
 * Stitch multiple bucket series (coarsest -> finest) into a single strictly
 * non-overlapping, time-ordered sequence. Coarser buckets cover history; each
 * finer bucket only contributes rows strictly AFTER the last timestamp already
 * emitted by coarser buckets. Never interleaves different bucket types.
 */
export function stitchNonOverlappingStats(
  rows: SystemStat[],
  order: StatType[] = BUCKET_ORDER,
): SystemStat[] {
  if (rows.length <= 1) return [...rows]

  const byType = new Map<string, SystemStat[]>()
  for (const row of rows) {
    const key = row.type ?? '1m'
    const list = byType.get(key) ?? []
    list.push(row)
    byType.set(key, list)
  }

  // If all rows share one bucket type, just sort them.
  if (byType.size <= 1) {
    return [...rows].sort((a, b) => recordTime(a.created) - recordTime(b.created))
  }

  const orderedTypes: string[] = [
    ...order.filter((t) => byType.has(t)),
    ...[...byType.keys()].filter((t) => !order.includes(t as StatType)),
  ]

  const stitched: SystemStat[] = []
  let cursorMs = Number.NEGATIVE_INFINITY

  for (const type of orderedTypes) {
    const bucketRows = (byType.get(type) ?? []).sort(
      (a, b) => recordTime(a.created) - recordTime(b.created),
    )
    for (const row of bucketRows) {
      const t = recordTime(row.created)
      if (!Number.isFinite(t)) continue
      if (t > cursorMs) {
        stitched.push(row)
        cursorMs = t
      }
    }
  }

  return stitched
}

/**
 * Sum network traffic from Beszel's per-interface cumulative byte counters.
 *
 * - Automatically stitches non-overlapping bucket types if mixed rows are passed,
 *   guaranteeing different `type` buckets are never interleaved.
 * - Excludes virtual interfaces by default (or respects explicit `iface` override).
 * - Handles interface/host counter resets within the same bucket cleanly.
 * - Across a bucket-type boundary, ignores small negative jitter (>50% of previous)
 *   so boundary rounding can never trigger a false counter-reset spike.
 */
export function networkTotalsBetween(
  rows: SystemStat[],
  startMs: number,
  endMs = Date.now(),
  options?: TrafficCalcOptions,
): NetworkTotals {
  const previous = new Map<
    string,
    { sent: number; recv: number; type: string }
  >()
  let sentBytes = 0
  let recvBytes = 0

  const series = stitchNonOverlappingStats(rows)

  for (const row of series) {
    const time = recordTime(row.created)
    if (!Number.isFinite(time) || time > endMs) continue
    const rowType = row.type ?? '1m'

    for (const [name, counters] of Object.entries(row.stats.ni ?? {})) {
      if (!shouldIncludeInterface(name, options?.iface)) continue
      const current = { sent: counters[2], recv: counters[3], type: rowType }
      const prev = previous.get(name)

      if (time >= startMs && prev) {
        const sameBucket = prev.type === rowType
        sentBytes += counterDelta(prev.sent, current.sent, sameBucket)
        recvBytes += counterDelta(prev.recv, current.recv, sameBucket)
      }

      previous.set(name, current)
    }
  }

  return { sentBytes, recvBytes }
}

function counterDelta(previous: number, current: number, sameBucket: boolean) {
  if (!Number.isFinite(previous) || !Number.isFinite(current)) return 0
  if (current >= previous) return current - previous
  // Within the same bucket, a decrease means counter reset (reboot / iface reload).
  // Across a bucket transition, only treat a sharp drop (<50%) as a real reset;
  // minor rollup rounding differences contribute 0 instead of overcounting.
  if (!sameBucket && current > previous * 0.5) return 0
  return current
}

/**
 * Compute billing cycle start & next reset timestamps (local timezone) for a
 * given `resetDay` (1–28, default 1).
 */
export function billingCycleRange(
  now: Date = new Date(),
  resetDay = 1,
): { startMs: number; nextResetMs: number; resetDay: number } {
  const day = Math.min(28, Math.max(1, Math.trunc(resetDay || 1)))
  const y = now.getFullYear()
  const m = now.getMonth()
  if (now.getDate() >= day) {
    return {
      startMs: new Date(y, m, day, 0, 0, 0, 0).getTime(),
      nextResetMs: new Date(y, m + 1, day, 0, 0, 0, 0).getTime(),
      resetDay: day,
    }
  }
  return {
    startMs: new Date(y, m - 1, day, 0, 0, 0, 0).getTime(),
    nextResetMs: new Date(y, m, day, 0, 0, 0, 0).getTime(),
    resetDay: day,
  }
}

export function quotaUsageBytes(
  totals: NetworkTotals,
  mode: QuotaMode = 'both',
): number {
  if (mode === 'out') return totals.sentBytes
  if (mode === 'in') return totals.recvBytes
  return totals.recvBytes + totals.sentBytes
}

export function recordTime(value: string | number | undefined | null): number {
  if (value === undefined || value === null) return Number.NaN
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return Number.NaN
    // Normalize Unix seconds (< 1e12) vs Unix milliseconds (>= 1e12)
    return value > 0 && value < 1e12 ? value * 1000 : value
  }
  const trimmed = value.trim()
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed)
    return num > 0 && num < 1e12 ? num * 1000 : num
  }
  const normalized = trimmed.replace(' ', 'T')
  const withZone = /(?:Z|[+-]\d\d:\d\d)$/.test(normalized)
    ? normalized
    : `${normalized}Z`
  return Date.parse(withZone)
}

/** Convert Beszel 0.21 network monitor latency from microseconds (µs) to milliseconds (ms). */
export function usToMs(us: number | undefined | null): number | undefined {
  if (us === undefined || us === null || !Number.isFinite(us) || us < 0) {
    return undefined
  }
  return us / 1000
}

/** Compute bucket average latency in milliseconds from a `network_monitor_stats` row (µs wire units). */
export function monitorStatAvgMs(row: NetworkMonitorStat): number | null {
  const success = row.success_count ?? 0
  if (success <= 0 || row.res_sum === undefined || !Number.isFinite(row.res_sum)) {
    return null
  }
  return row.res_sum / success / 1000
}

/** Compute bucket packet loss percentage (0–100) from a `network_monitor_stats` row. */
export function monitorStatLossPct(row: NetworkMonitorStat): number {
  const total = row.total_count ?? 0
  if (total <= 0) return 0
  const success = Math.min(total, Math.max(0, row.success_count ?? 0))
  return ((total - success) / total) * 100
}

// ---------- Network Monitor analytics (Jitter, PeakCut, TLS Cert) ----------

/** Compute latency jitter (mean absolute successive difference) in ms. */
export function computeJitter(values: (number | null | undefined)[]): number | null {
  const valid = values.filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0,
  )
  if (valid.length < 2) return null
  let sum = 0
  for (let i = 1; i < valid.length; i++) {
    sum += Math.abs(valid[i] - valid[i - 1])
  }
  return sum / (valid.length - 1)
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const idx = (sorted.length - 1) * p
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  if (lo === hi) return sorted[lo]
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
}

export interface PeakCutResult {
  cap: number | undefined
  clippedCount: number
  maxRaw: number
}

/**
 * Compute PeakCut (削峰) Y-axis cap using P95 / IQR fence so single network
 * latency spikes don't crush normal baseline curves to the floor.
 */
export function computePeakCutCap(
  values: (number | null | undefined)[],
): PeakCutResult {
  const valid = values
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b)

  if (valid.length < 5) {
    const maxRaw = valid[valid.length - 1] ?? 0
    return { cap: undefined, clippedCount: 0, maxRaw }
  }

  const maxRaw = valid[valid.length - 1]
  const q1 = percentile(valid, 0.25)
  const q3 = percentile(valid, 0.75)
  const p95 = percentile(valid, 0.95)
  const iqrFence = q3 + 1.5 * (q3 - q1)

  // Pick the tighter positive ceiling between IQR fence and P95*1.15 when there
  // are real outliers, while never clipping below P95.
  const baseCap = Math.max(p95, Math.min(iqrFence, p95 * 1.25))
  const cap = baseCap > 0 ? baseCap * 1.1 : maxRaw

  if (cap >= maxRaw) {
    return { cap: undefined, clippedCount: 0, maxRaw }
  }
  const clippedCount = valid.filter((v) => v > cap).length
  return { cap, clippedCount, maxRaw }
}

export interface ParsedCertInfo {
  issuer?: string
  subject?: string
  expiresAt?: string
  daysLeft: number | null
  error?: string
}

export function parseCertInfo(
  raw: CertInfo | string | null | undefined,
  nowMs = Date.now(),
): ParsedCertInfo | null {
  if (!raw) return null
  let obj: CertInfo | null = null
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return null
    try {
      obj = JSON.parse(trimmed) as CertInfo
    } catch {
      return null
    }
  } else {
    obj = raw
  }
  if (!obj || typeof obj !== 'object') return null

  const expiresRaw =
    obj.notAfter ??
    obj.not_after ??
    obj.expires ??
    obj.expiry ??
    obj.validTo ??
    obj.valid_to

  let daysLeft: number | null =
    typeof obj.daysRemaining === 'number' && Number.isFinite(obj.daysRemaining)
      ? Math.ceil(obj.daysRemaining)
      : null

  if (daysLeft === null && expiresRaw !== undefined) {
    const ts = recordTime(expiresRaw)
    if (Number.isFinite(ts)) {
      daysLeft = Math.ceil((ts - nowMs) / 86_400_000)
    }
  }

  if (!obj.issuer && !obj.subject && daysLeft === null && !obj.error) {
    return null
  }

  return {
    issuer: obj.issuer,
    subject: obj.subject,
    expiresAt:
      expiresRaw !== undefined
        ? new Date(recordTime(expiresRaw)).toISOString()
        : undefined,
    daysLeft,
    error: obj.error,
  }
}

/**
 * Normalize Beszel 0.21 `systemd_services.state` (`internal/entities/systemd/systemd.go`).
 * ServiceStatus enum: 0=active, 1=inactive, 2=failed, 3=activating, 4=deactivating, 5=reloading.
 */
const SYSTEMD_STATE_MAP: Record<number, string> = {
  0: 'active',
  1: 'inactive',
  2: 'failed',
  3: 'activating',
  4: 'deactivating',
  5: 'reloading',
}

export function normalizeServiceState(state: number | string | undefined): string {
  if (state === undefined || state === null) return 'unknown'
  if (typeof state === 'number') return SYSTEMD_STATE_MAP[state] ?? String(state)
  return state.toLowerCase()
}

/**
 * Normalize Beszel 0.21 `systemd_services.sub` (`internal/entities/systemd/systemd.go`).
 * ServiceSubState enum: 0=dead, 1=running, 2=exited, 3=failed, 4=unknown, 5=waiting, 6=elapsed.
 */
const SYSTEMD_SUB_MAP: Record<number, string> = {
  0: 'dead',
  1: 'running',
  2: 'exited',
  3: 'failed',
  4: 'unknown',
  5: 'waiting',
  6: 'elapsed',
}

export function normalizeServiceSub(sub: number | string | undefined): string {
  if (sub === undefined || sub === null) return '—'
  if (typeof sub === 'number') return SYSTEMD_SUB_MAP[sub] ?? String(sub)
  return sub || '—'
}

/** Derive whether a Beszel 0.21 `alerts` record is currently triggered. */
export function isAlertTriggered(
  alert: Pick<Alert, 'triggered' | 'active'>,
): boolean {
  if (typeof alert.triggered === 'boolean') return alert.triggered
  return Boolean(alert.active)
}
