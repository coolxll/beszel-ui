import { useEffect, useMemo, useState } from 'react'
import { NO_AUTH, pb } from '../lib/pb'
import { getMockLive } from '../lib/mock'
import type { SystemMetaEntry } from '../lib/meta'
import {
  billingCycleRange,
  networkTotalsBetween,
  recordTime,
  stitchNonOverlappingStats,
  type NetworkTotals,
} from '../lib/metrics'
import type { StatType, System, SystemStat } from '../lib/types'

export interface PeriodTraffic {
  today: NetworkTotals
  /** Billing-cycle totals (custom `resetDay` 1–28, defaults to 1st of month). */
  cycle: NetworkTotals
  /** Alias for `cycle` kept for convenience. */
  month: NetworkTotals
  todayComplete: boolean
  cycleComplete: boolean
  monthComplete: boolean
  resetDay: number
  nextResetMs: number
  firstSample?: string
}

const EMPTY: PeriodTraffic = {
  today: { sentBytes: 0, recvBytes: 0 },
  cycle: { sentBytes: 0, recvBytes: 0 },
  month: { sentBytes: 0, recvBytes: 0 },
  todayComplete: false,
  cycleComplete: false,
  monthComplete: false,
  resetDay: 1,
  nextResetMs: Date.now(),
}

/**
 * Compute per-host Today and Billing-Cycle traffic from Beszel `system_stats`.
 *
 * Strictly queries and stitches non-overlapping `type` buckets (`480m` -> `120m`
 * -> `20m` -> `1m` for cycle; `20m` -> `10m` -> `1m` for today) so different
 * bucket granularities are NEVER interleaved in one counter pass.
 */
export function useNetworkTraffic(
  systems: System[],
  metaMap?: Map<string, SystemMetaEntry>,
) {
  const [traffic, setTraffic] = useState<Map<string, PeriodTraffic>>(new Map())
  const [loading, setLoading] = useState(!NO_AUTH)
  const [error, setError] = useState<string | null>(null)

  const systemIds = useMemo(() => systems.map((s) => s.id).sort(), [systems])
  const idsKey = systemIds.join(',')

  // Stable serialization of per-host traffic config (iface + resetDay)
  const configKey = useMemo(() => {
    return systemIds
      .map((id) => {
        const m = metaMap?.get(id)
        const iface = Array.isArray(m?.iface) ? m.iface.join(',') : (m?.iface ?? '')
        return `${id}:${m?.resetDay ?? 1}:${iface}`
      })
      .join('|')
  }, [systemIds, metaMap])

  useEffect(() => {
    if (systemIds.length === 0) {
      setTraffic(new Map())
      setLoading(false)
      return
    }

    if (NO_AUTH) {
      const live = getMockLive()
      const nowDate = new Date()
      const todayStart = startOfLocalDay(nowDate)
      const map = new Map<string, PeriodTraffic>()

      for (const id of systemIds) {
        const buckets = live.statsByBucket.get(id)
        const hostMeta = metaMap?.get(id) ?? live.meta.get(id)
        const cycleRows = buckets
          ? [
              ...(buckets['480m'] ?? []),
              ...(buckets['120m'] ?? []),
              ...(buckets['20m'] ?? []),
              ...(buckets['1m'] ?? []),
            ]
          : []
        const todayRows = buckets
          ? [...(buckets['20m'] ?? []), ...(buckets['10m'] ?? []), ...(buckets['1m'] ?? [])]
          : []
        map.set(
          id,
          computeHostTraffic(cycleRows, todayRows, nowDate, todayStart, hostMeta),
        )
      }

      setTraffic(map)
      setLoading(false)
      return
    }

    let cancelled = false
    const bucketCache: Record<StatType, SystemStat[]> = {
      '480m': [],
      '120m': [],
      '20m': [],
      '10m': [],
      '1m': [],
    }
    const lastCreatedByBucket: Partial<Record<StatType, string>> = {}

    const systemsClause = `(${systemIds.map((id) => `system = "${id}"`).join(' || ')})`

    const fetchBucket = async (bucket: StatType, sinceMs: number) => {
      const last = lastCreatedByBucket[bucket]
      const timeClause = last
        ? `created > "${last}"`
        : `created >= "${toPocketBaseDate(new Date(sinceMs))}"`
      const rows = await pb.collection('system_stats').getFullList<SystemStat>({
        filter: `type = "${bucket}" && ${timeClause} && ${systemsClause}`,
        sort: 'created',
        fields: 'system,type,stats,created',
        batch: 500,
      })
      if (rows.length > 0) {
        bucketCache[bucket].push(...rows)
        lastCreatedByBucket[bucket] = rows[rows.length - 1]?.created ?? last
      }
      // Trim old rows outside the lookback window
      bucketCache[bucket] = bucketCache[bucket].filter(
        (r) => recordTime(r.created) >= sinceMs,
      )
    }

    const load = async () => {
      try {
        const nowDate = new Date()
        const nowMs = nowDate.getTime()
        const todayStart = startOfLocalDay(nowDate)

        // Earliest billing cycle start across all hosts (up to 31 days + 16h baseline)
        let earliestCycleStart = nowMs
        for (const id of systemIds) {
          const resetDay = metaMap?.get(id)?.resetDay ?? 1
          const { startMs } = billingCycleRange(nowDate, resetDay)
          if (startMs < earliestCycleStart) earliestCycleStart = startMs
        }

        const since480 = earliestCycleStart - 16 * 3600_000
        const since120 = nowMs - 48 * 3600_000
        const since20 = todayStart - 2 * 3600_000
        const since1m = nowMs - 45 * 60_000

        // Fetch 4 non-overlapping bucket scopes concurrently.
        await Promise.all([
          fetchBucket('480m', since480),
          fetchBucket('120m', since120),
          fetchBucket('20m', since20),
          fetchBucket('1m', since1m),
        ])

        if (cancelled) return

        const cycleByHost = groupBySystem([
          ...bucketCache['480m'],
          ...bucketCache['120m'],
          ...bucketCache['20m'],
          ...bucketCache['1m'],
        ])
        const todayByHost = groupBySystem([
          ...bucketCache['20m'],
          ...bucketCache['1m'],
        ])

        const next = new Map<string, PeriodTraffic>()
        for (const id of systemIds) {
          next.set(
            id,
            computeHostTraffic(
              cycleByHost.get(id) ?? [],
              todayByHost.get(id) ?? [],
              nowDate,
              todayStart,
              metaMap?.get(id),
            ),
          )
        }
        setTraffic(next)
        setError(null)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '累计流量加载失败')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    setLoading(true)
    void load()
    const timer = window.setInterval(load, 60_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [idsKey, configKey])

  return { traffic, loading, error }
}

export function emptyPeriodTraffic() {
  return EMPTY
}

function groupBySystem(rows: SystemStat[]): Map<string, SystemStat[]> {
  const map = new Map<string, SystemStat[]>()
  for (const row of rows) {
    const list = map.get(row.system) ?? []
    list.push(row)
    map.set(row.system, list)
  }
  return map
}

function computeHostTraffic(
  cycleRows: SystemStat[],
  todayRows: SystemStat[],
  nowDate: Date,
  todayStartMs: number,
  hostMeta?: SystemMetaEntry,
): PeriodTraffic {
  const nowMs = nowDate.getTime()
  const { startMs: cycleStartMs, nextResetMs, resetDay } = billingCycleRange(
    nowDate,
    hostMeta?.resetDay ?? 1,
  )
  const opts = hostMeta?.iface ? { iface: hostMeta.iface } : undefined

  const stitchedCycle = stitchNonOverlappingStats(cycleRows)
  const stitchedToday =
    todayRows.length > 0
      ? stitchNonOverlappingStats(todayRows, ['20m', '10m', '1m'])
      : stitchedCycle

  const firstCycleSample = stitchedCycle.find(
    (row) => Object.keys(row.stats.ni ?? {}).length > 0,
  )
  const firstTodaySample = stitchedToday.find(
    (row) => Object.keys(row.stats.ni ?? {}).length > 0,
  )
  const firstCycleMs = firstCycleSample
    ? recordTime(firstCycleSample.created)
    : Number.POSITIVE_INFINITY
  const firstTodayMs = firstTodaySample
    ? recordTime(firstTodaySample.created)
    : Number.POSITIVE_INFINITY

  const today = networkTotalsBetween(stitchedToday, todayStartMs, nowMs, opts)
  const cycle = networkTotalsBetween(stitchedCycle, cycleStartMs, nowMs, opts)

  // Allow 1 bucket tolerance (20m for today, 8h for 480m cycle) for completeness badge
  const todayComplete = firstTodayMs <= todayStartMs + 25 * 60_000
  const cycleComplete = firstCycleMs <= cycleStartMs + 9 * 3600_000

  return {
    today,
    cycle,
    month: cycle,
    todayComplete,
    cycleComplete,
    monthComplete: cycleComplete,
    resetDay,
    nextResetMs,
    firstSample: firstCycleSample?.created,
  }
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function toPocketBaseDate(date: Date) {
  return date.toISOString().replace('T', ' ').slice(0, 19)
}
