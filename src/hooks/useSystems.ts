import { useEffect, useMemo, useRef, useState } from 'react'
import { NO_AUTH, pb } from '../lib/pb'
import { getMockLive, startMockTicker, subscribeMock } from '../lib/mock'
import { resolveSystemMeta, type SystemMetaEntry } from '../lib/meta'
import type { System, SystemDetails, SystemStat } from '../lib/types'

const TRAIL_LEN = 20

function latestMockStats() {
  return new Map<string, SystemStat['stats']>(
    [...getMockLive().statsByBucket].flatMap(([id, buckets]) => {
      const rows = buckets['1m'] ?? []
      const latest = rows[rows.length - 1]
      return latest ? [[id, latest.stats] as const] : []
    }),
  )
}

export type SystemMeta = SystemMetaEntry

export function useSystems() {
  const [systems, setSystems] = useState<System[]>(() =>
    NO_AUTH ? getMockLive().systems : [],
  )
  const [details, setDetails] = useState<Map<string, SystemDetails>>(() =>
    NO_AUTH ? new Map(getMockLive().details) : new Map(),
  )
  const [cpuTrail, setCpuTrail] = useState<Map<string, number[]>>(() =>
    NO_AUTH ? new Map(getMockLive().cpuTrail) : new Map(),
  )
  const [latestStats, setLatestStats] = useState<Map<string, SystemStat['stats']>>(
    () => (NO_AUTH ? latestMockStats() : new Map()),
  )
  const [mockMeta, setMockMeta] = useState<Map<string, SystemMetaEntry>>(() =>
    NO_AUTH ? new Map(getMockLive().meta) : new Map(),
  )
  const [loading, setLoading] = useState(!NO_AUTH)
  const [error, setError] = useState<string | null>(null)
  const trailRef = useRef(new Map<string, number[]>())

  useEffect(() => {
    if (NO_AUTH) {
      startMockTicker()
      const unsub = subscribeMock(() => {
        const live = getMockLive()
        setSystems([...live.systems])
        setDetails(new Map(live.details))
        setCpuTrail(new Map(live.cpuTrail))
        setLatestStats(latestMockStats())
        setMockMeta(new Map(live.meta))
      })
      return unsub
    }
    let cancelled = false

    const pushTrail = (id: string, cpu: number | undefined) => {
      if (cpu === undefined) return
      const t = trailRef.current.get(id) ?? []
      t.push(cpu)
      if (t.length > TRAIL_LEN) t.shift()
      trailRef.current.set(id, t)
    }

    const loadSystems = async () => {
      try {
        const list = await pb.collection('systems').getFullList<System>({
          sort: 'name',
        })
        if (!cancelled) {
          setSystems(list)
          for (const s of list) {
            if (s.status === 'up') pushTrail(s.id, s.info?.cpu)
          }
          setCpuTrail(new Map(trailRef.current))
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
    void loadSystems()

    const loadDetails = async () => {
      try {
        const list = await pb.collection('system_details').getFullList<SystemDetails>()
        if (cancelled) return
        const next = new Map<string, SystemDetails>()
        for (const item of list) {
          if (item.system) next.set(item.system, item)
        }
        setDetails(next)
      } catch {
        // Older Beszel hubs without `system_details` fall back gracefully to `systems.info`.
      }
    }
    void loadDetails()
    const detailsTimer = window.setInterval(loadDetails, 5 * 60_000)

    const loadLatestStats = async () => {
      try {
        const since = new Date(Date.now() - 30 * 60_000)
          .toISOString()
          .replace('T', ' ')
          .slice(0, 19)
        // Strict `type = "1m"` filter so aggregated buckets never overwrite live stats or sparklines.
        const rows = await pb.collection('system_stats').getFullList<SystemStat>({
          filter: `type = "1m" && created > "${since}"`,
          sort: '-created',
          fields: 'system,type,stats,created',
        })
        if (cancelled) return
        const next = new Map<string, SystemStat['stats']>()
        const groupedTrail = new Map<string, number[]>()
        for (const row of rows) {
          if (!next.has(row.system)) next.set(row.system, row.stats)
          if (row.stats.cpu !== undefined) {
            const list = groupedTrail.get(row.system) ?? []
            if (list.length < TRAIL_LEN) list.push(row.stats.cpu)
            groupedTrail.set(row.system, list)
          }
        }
        // Seed sparklines chronologically (oldest -> newest) when not yet populated.
        for (const [sysId, descValues] of groupedTrail) {
          const existing = trailRef.current.get(sysId) ?? []
          if (existing.length < 2 && descValues.length >= 2) {
            trailRef.current.set(sysId, [...descValues].reverse())
          }
        }
        setCpuTrail(new Map(trailRef.current))
        setLatestStats(next)
      } catch {
        // Keep system status usable if the stats collection is temporarily unavailable.
      }
    }
    void loadLatestStats()
    const statsTimer = window.setInterval(loadLatestStats, 15_000)

    let unsub: (() => void) | undefined
    pb.collection('systems')
      .subscribe<System>('*', (e) => {
        setSystems((prev) => {
          if (e.action === 'delete') {
            trailRef.current.delete(e.record.id)
            setCpuTrail(new Map(trailRef.current))
            return prev.filter((s) => s.id !== e.record.id)
          }
          if (e.record.status === 'up') {
            pushTrail(e.record.id, e.record.info?.cpu)
            setCpuTrail(new Map(trailRef.current))
          }
          const idx = prev.findIndex((s) => s.id === e.record.id)
          if (idx === -1) return [...prev, e.record].sort((a, b) => a.name.localeCompare(b.name))
          const next = [...prev]
          next[idx] = e.record
          return next
        })
      })
      .then((u) => {
        unsub = u
      })
      .catch(() => {
        // Subscription fallback not required; polling keeps metrics current.
      })

    return () => {
      cancelled = true
      window.clearInterval(statsTimer)
      window.clearInterval(detailsTimer)
      unsub?.()
    }
  }, [])

  // Merge VITE_SYSTEM_META (and legacy VITE_SYSTEM_FLAGS) with mock metadata fallback.
  const meta = useMemo(() => {
    const resolved = new Map<string, SystemMetaEntry>()
    for (const sys of systems) {
      const entry = resolveSystemMeta(
        sys,
        details.get(sys.id),
        undefined,
        NO_AUTH ? mockMeta.get(sys.id) : undefined,
      )
      resolved.set(sys.id, entry)
    }
    return resolved
  }, [systems, details, mockMeta])

  return { systems, details, cpuTrail, latestStats, meta, loading, error }
}
