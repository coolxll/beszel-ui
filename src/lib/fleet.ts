import { formatCompactMemory } from './format.ts'
import { diskMetrics, memoryMetrics, networkRates, type StatsPayload } from './metrics.ts'
import type { SystemMetaEntry } from './meta'
import type { System, SystemDetails } from './types'

/** Beszel `info.os` / `system_details.os` enum → display metadata (Beszel `entities/system`). */
export const OS_META: Record<number, { label: string; emoji: string }> = {
  0: { label: 'Linux', emoji: '🐧' },
  1: { label: 'macOS', emoji: '🍎' },
  2: { label: 'Windows', emoji: '🪟' },
  3: { label: 'FreeBSD', emoji: '😈' },
  4: { label: 'OpenBSD', emoji: '🐡' },
  5: { label: 'NetBSD', emoji: '🚩' },
  6: { label: 'Solaris', emoji: '☀️' },
}

export function osMeta(os: number | undefined) {
  return OS_META[os ?? -1] ?? { label: 'OS', emoji: '💻' }
}

/** Shorten verbose OS names (e.g. "Ubuntu 24.04.1 LTS" -> "Ubuntu 24.04"). */
export function shortOsName(osName: string | undefined, osEnum: number | undefined): string {
  if (!osName) return osMeta(osEnum).label
  return osName
    .replace(/\s+GNU\/Linux/i, '')
    .replace(/\s+LTS$/i, '')
    .replace(/^(\S+\s+\d+\.\d+)\.\d+/, '$1')
    .trim()
}

export interface ResolvedSystemSpecs {
  hostname: string
  os: number | undefined
  osLabel: string
  osShort: string
  osEmoji: string
  kernel?: string
  arch?: string
  cpuModel?: string
  cores?: number
  threads?: number
  sockets?: number
  podman: boolean
  agentVersion?: string
  memTotalBytes?: number
  memUsedBytes?: number
  memPercent?: number
  memBuffCacheBytes?: number
  hardwarePill: string | null
  hwSummary?: string
}

/**
 * Resolve hardware & OS specs preferring Beszel 0.21 `system_details`,
 * falling back to legacy `systems.info`, `system_stats`, and `VITE_SYSTEM_META.hw`.
 */
export function resolveSystemSpecs(
  system: System,
  details?: SystemDetails | null,
  latestStats?: StatsPayload,
  meta?: SystemMetaEntry,
): ResolvedSystemSpecs {
  const info = system.info ?? {}
  const os = details?.os ?? info.os
  const baseOs = osMeta(os)
  const osLabel = details?.os_name || baseOs.label
  const osShort = shortOsName(details?.os_name, os)
  const cores = details?.cores ?? info.c
  const threads = details?.threads ?? info.t
  const mem = memoryMetrics(info, details, latestStats)
  const compactRam = formatCompactMemory(mem.totalBytes)

  const pillParts: string[] = []
  if (cores !== undefined && cores > 0) pillParts.push(`${cores}C`)
  if (compactRam) pillParts.push(compactRam)

  return {
    hostname: details?.hostname || info.h || system.host,
    os,
    osLabel,
    osShort,
    osEmoji: baseOs.emoji,
    kernel: details?.kernel || info.k,
    arch: details?.arch,
    cpuModel: details?.cpu || info.m,
    cores,
    threads,
    sockets: details?.sockets,
    podman: Boolean(details?.podman),
    agentVersion: info.v,
    memTotalBytes: mem.totalBytes,
    memUsedBytes: mem.usedBytes,
    memPercent: mem.percent,
    memBuffCacheBytes: mem.buffCacheBytes,
    hardwarePill: pillParts.length > 0 ? pillParts.join(' · ') : null,
    hwSummary: meta?.hw,
  }
}

/** Aggregate top-level stats across all systems for the dashboard header. */
export interface FleetStats {
  total: number
  up: number
  down: number
  paused: number
  /** aggregate current throughput, bytes/s */
  recvBps: number
  sentBps: number
  diskUsedBytes: number
  diskTotalBytes: number
}

export function aggregateFleet(
  systems: System[],
  latestStats: Map<string, StatsPayload>,
): FleetStats {
  let up = 0
  let down = 0
  let paused = 0
  let recvBps = 0
  let sentBps = 0
  let diskUsedBytes = 0
  let diskTotalBytes = 0
  for (const s of systems) {
    if (s.status === 'up') {
      up++
      const rates = networkRates(latestStats.get(s.id))
      recvBps += rates.recvBps ?? 0
      sentBps += rates.sentBps ?? 0
      const disk = diskMetrics(s.info ?? {}, latestStats.get(s.id))
      diskUsedBytes += disk.usedBytes ?? 0
      diskTotalBytes += disk.totalBytes ?? 0
    } else if (s.status === 'paused') {
      paused++
    } else {
      down++
    }
  }
  return {
    total: systems.length,
    up,
    down,
    paused,
    recvBps,
    sentBps,
    diskUsedBytes,
    diskTotalBytes,
  }
}
