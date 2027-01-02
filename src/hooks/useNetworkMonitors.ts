import { useEffect, useState } from 'react'
import { NO_AUTH, pb } from '../lib/pb'
import { getMockLive, startMockTicker, subscribeMock } from '../lib/mock'
import { STATS_RANGES } from '../lib/metrics'
import type { NetworkMonitor, NetworkMonitorStat, StatsRange } from '../lib/types'

export function useNetworkMonitors(
  range: StatsRange = '1h',
  systemId?: string,
) {
  const [monitors, setMonitors] = useState<NetworkMonitor[]>(() => {
    if (!NO_AUTH) return []
    const all = getMockLive().monitors
    return systemId ? all.filter((m) => m.system === systemId) : all
  })
  const [statsByMonitor, setStatsByMonitor] = useState<
    Map<string, NetworkMonitorStat[]>
  >(() => {
    if (!NO_AUTH) return new Map()
    return mockStatsMap(range, systemId)
  })
  const [loading, setLoading] = useState(!NO_AUTH)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (NO_AUTH) {
      startMockTicker()
      const sync = () => {
        const all = getMockLive().monitors
        setMonitors(systemId ? all.filter((m) => m.system === systemId) : [...all])
        setStatsByMonitor(mockStatsMap(range, systemId))
      }
      sync()
      setLoading(false)
      return subscribeMock(sync)
    }

    const spec = STATS_RANGES[range]
    let cancelled = false

    const load = async (initial: boolean) => {
      if (initial) setLoading(true)
      try {
        const monFilter = systemId ? `system = "${systemId}"` : undefined
        const monList = await pb
          .collection('network_monitors')
          .getFullList<NetworkMonitor>({
            sort: 'target,port',
            filter: monFilter,
            batch: 200,
          })

        if (cancelled) return
        setMonitors(monList)

        if (monList.length === 0) {
          setStatsByMonitor(new Map())
          setError(null)
          return
        }

        const sinceMs = Date.now() - spec.durationMs
        const monitorFilter = systemId
          ? ` && (${monList.map((m) => `monitor = "${m.id}"`).join(' || ')})`
          : ''

        let rows: NetworkMonitorStat[] = []
        try {
          // Beszel 0.21 stores `network_monitor_stats.created` as a numeric Unix ms timestamp
          rows = await pb
            .collection('network_monitor_stats')
            .getFullList<NetworkMonitorStat>({
              filter: `type = "${spec.bucket}" && created > ${sinceMs}${monitorFilter}`,
              sort: 'created',
              batch: 500,
            })
        } catch {
          rows = await pb
            .collection('network_monitor_stats')
            .getFullList<NetworkMonitorStat>({
              filter: `created > ${sinceMs}${monitorFilter}`,
              sort: 'created',
              batch: 500,
            })
        }

        if (cancelled) return
        const grouped = new Map<string, NetworkMonitorStat[]>()
        for (const row of rows) {
          const mid = row.monitor ?? row.network_monitor
          if (!mid) continue
          const list = grouped.get(mid) ?? []
          list.push(row)
          grouped.set(mid, list)
        }
        setStatsByMonitor(grouped)
        setError(null)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '网络探测数据加载失败')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load(true)
    const timer = window.setInterval(() => {
      void load(false)
    }, Math.max(30_000, spec.refreshMs))
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [range, systemId])

  return { monitors, statsByMonitor, loading, error, bucket: STATS_RANGES[range].bucket }
}

function mockStatsMap(
  range: StatsRange,
  systemId?: string,
): Map<string, NetworkMonitorStat[]> {
  const live = getMockLive()
  const bucket = STATS_RANGES[range].bucket
  const allowed = systemId
    ? new Set(live.monitors.filter((m) => m.system === systemId).map((m) => m.id))
    : null
  const map = new Map<string, NetworkMonitorStat[]>()
  for (const [id, byBucket] of live.monitorStatsByBucket) {
    if (allowed && !allowed.has(id)) continue
    map.set(id, [...(byBucket[bucket] ?? [])])
  }
  return map
}
