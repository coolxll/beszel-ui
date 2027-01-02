const KB = 1024
const MB = KB * 1024
const GB = MB * 1024
const TB = GB * 1024

export function formatBytes(n: number | undefined, digits = 1): string {
  if (n === undefined || Number.isNaN(n)) return '—'
  if (n < KB) return `${n.toFixed(0)} B`
  if (n < MB) return `${(n / KB).toFixed(digits)} KB`
  if (n < GB) return `${(n / MB).toFixed(digits)} MB`
  if (n < TB) return `${(n / GB).toFixed(digits)} GB`
  return `${(n / TB).toFixed(digits)} TB`
}

export function formatBytesPerSec(n: number | undefined): string {
  if (n === undefined || Number.isNaN(n)) return '—'
  return `${formatBytes(n)}/s`
}

export function formatPercent(n: number | undefined, digits = 1): string {
  if (n === undefined || Number.isNaN(n)) return '—'
  return `${n.toFixed(digits)}%`
}

export function formatUptime(seconds: number | undefined): string {
  if (seconds === undefined || Number.isNaN(seconds)) return '—'
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

export function formatTime(value: unknown): string {
  if (value === undefined || value === null || typeof value === 'boolean') return '—'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '—'
    const ms = value > 0 && value < 1e12 ? value * 1000 : value
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString()
  }
  if (typeof value !== 'string' || !value.trim()) return '—'
  const normalized = value.trim().replace(' ', 'T')
  const withZone = /(?:Z|[+-]\d\d:\d\d)$/.test(normalized)
    ? normalized
    : `${normalized}Z`
  const d = new Date(withZone)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString()
}

export function formatShortTime(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return '—'
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatLatency(ms: number | undefined | null): string {
  if (ms === undefined || ms === null || Number.isNaN(ms) || ms < 0) return '—'
  if (ms < 1) return `${ms.toFixed(2)} ms`
  if (ms < 100) return `${ms.toFixed(1)} ms`
  return `${Math.round(ms)} ms`
}

/**
 * Format relative offline duration from a PocketBase timestamp (`system.updated`).
 * Example: `离线于 12 分钟前`, `离线于 3 小时前`, `离线于 2 天前`.
 */
export function formatRelativeOffline(
  iso: string | undefined,
  nowMs = Date.now(),
): string {
  if (!iso) return '离线'
  const normalized = iso.replace(' ', 'T')
  const withZone = /(?:Z|[+-]\d\d:\d\d)$/.test(normalized)
    ? normalized
    : `${normalized}Z`
  const ts = Date.parse(withZone)
  if (!Number.isFinite(ts)) return '离线'
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (diffSec < 60) return '离线于刚刚'
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return `离线于 ${mins} 分钟前`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `离线于 ${hours} 小时前`
  const days = Math.floor(hours / 24)
  return `离线于 ${days} 天前`
}

/** Format memory used / total (pct) cleanly, degrading gracefully when total is unknown. */
export function formatMemorySummary(
  usedBytes: number | undefined,
  totalBytes: number | undefined,
  percent: number | undefined,
): string {
  if (usedBytes !== undefined && totalBytes !== undefined && totalBytes > 0) {
    const pct = percent ?? (usedBytes / totalBytes) * 100
    return `${formatBytes(usedBytes)} / ${formatBytes(totalBytes)} (${pct.toFixed(0)}%)`
  }
  return formatPercent(percent)
}

/** Format compact RAM capacity for hardware pills (e.g. `16G`, `3.8G`, `512M`). */
export function formatCompactMemory(totalBytes: number | undefined): string | null {
  if (totalBytes === undefined || !Number.isFinite(totalBytes) || totalBytes <= 0) {
    return null
  }
  const gib = totalBytes / GB
  if (gib >= 10) return `${Math.round(gib)}G`
  if (gib >= 1) return `${Number(gib.toFixed(1))}G`
  return `${Math.round(totalBytes / MB)}M`
}
