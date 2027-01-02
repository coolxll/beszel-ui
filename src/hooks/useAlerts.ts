import { useEffect, useState } from 'react'
import { NO_AUTH, pb } from '../lib/pb'
import { getMockLive, startMockTicker, subscribeMock } from '../lib/mock'
import type { Alert, AlertHistory } from '../lib/types'

export function useAlerts(systemId?: string) {
  const [alerts, setAlerts] = useState<Alert[]>(() => {
    if (!NO_AUTH) return []
    const all = getMockLive().alerts
    return systemId ? all.filter((a) => a.system === systemId) : all
  })
  const [history, setHistory] = useState<AlertHistory[]>(() => {
    if (!NO_AUTH) return []
    const all = getMockLive().alertHistory
    return systemId ? all.filter((h) => h.system === systemId) : all
  })
  const [loading, setLoading] = useState(!NO_AUTH)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (NO_AUTH) {
      startMockTicker()
      const sync = () => {
        const live = getMockLive()
        setAlerts(
          systemId ? live.alerts.filter((a) => a.system === systemId) : [...live.alerts],
        )
        setHistory(
          systemId
            ? live.alertHistory.filter((h) => h.system === systemId)
            : [...live.alertHistory],
        )
      }
      sync()
      setLoading(false)
      return subscribeMock(sync)
    }
    let cancelled = false
    const load = async () => {
      try {
        const filter = systemId ? `system = "${systemId}"` : undefined
        const [primaryAlerts, historyResult] = await Promise.all([
          pb.collection('alerts').getFullList<Alert>({
            sort: '-triggered,-updated',
            filter,
          }),
          pb
            .collection('alerts_history')
            .getList<AlertHistory>(1, 200, {
              sort: '-created',
              filter,
            })
            .catch(() => ({ items: [] as AlertHistory[] })),
        ])
        // Optional read-only PocketBase view fallback for hubs where `alerts`
        // stays user-scoped (`user = @request.auth.id`). Silently ignored when
        // the hub does not define `alerts_readonly`.
        const alertList =
          primaryAlerts.length > 0
            ? primaryAlerts
            : await pb
                .collection('alerts_readonly')
                .getFullList<Alert>({
                  sort: '-triggered,name',
                  filter,
                })
                .catch(() => [] as Alert[])
        if (!cancelled) {
          setAlerts(alertList)
          setHistory(historyResult.items)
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
    void load()
    const timer = window.setInterval(load, 30_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [systemId])

  return { alerts, history, loading, error }
}
