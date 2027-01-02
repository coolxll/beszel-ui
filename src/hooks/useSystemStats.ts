import { useEffect, useState } from 'react'
import { NO_AUTH, pb } from '../lib/pb'
import { getMockStatsForRange, startMockTicker, subscribeMock } from '../lib/mock'
import { STATS_RANGES } from '../lib/metrics'
import type { StatsRange, SystemStat } from '../lib/types'

/**
 * Fetches `system_stats` rows for a single system within `range`, strictly
 * filtered by Beszel 0.21's matching bucket `type` (`1m`/`10m`/`20m`/`120m`/`480m`).
 */
export function useSystemStats(
  systemId: string | undefined,
  range: StatsRange = '1h',
) {
  const [stats, setStats] = useState<SystemStat[]>(() =>
    NO_AUTH && systemId ? getMockStatsForRange(systemId, range) : [],
  )
  const [loading, setLoading] = useState(!NO_AUTH)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (NO_AUTH) {
      startMockTicker()
      setStats(systemId ? [...getMockStatsForRange(systemId, range)] : [])
      setLoading(false)
      const unsub = subscribeMock(() => {
        if (!systemId) return
        setStats([...getMockStatsForRange(systemId, range)])
      })
      return unsub
    }
    if (!systemId) {
      setStats([])
      setLoading(false)
      return
    }
    const spec = STATS_RANGES[range]
    let cancelled = false
    const load = async (showSpinner: boolean) => {
      if (showSpinner) setLoading(true)
      try {
        const since = new Date(Date.now() - spec.durationMs)
          .toISOString()
          .replace('T', ' ')
          .slice(0, 19)
        const list = await pb.collection('system_stats').getFullList<SystemStat>({
          filter: `system = "${systemId}" && type = "${spec.bucket}" && created > "${since}"`,
          sort: 'created',
          batch: 500,
        })
        if (!cancelled) {
          setStats(list)
          setError(null)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载失败')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load(true)

    const timer = window.setInterval(() => {
      void load(false)
    }, spec.refreshMs)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [systemId, range])

  return { stats, loading, error, bucket: STATS_RANGES[range].bucket }
}
