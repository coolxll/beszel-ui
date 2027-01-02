import { useEffect, useState } from 'react'
import { NO_AUTH, pb } from '../lib/pb'
import { getMockLive, startMockTicker, subscribeMock } from '../lib/mock'
import type { SystemdService } from '../lib/types'

export function useServices(systemId?: string) {
  const [services, setServices] = useState<SystemdService[]>(() => {
    if (!NO_AUTH) return []
    const all = getMockLive().services
    return systemId ? all.filter((s) => s.system === systemId) : all
  })
  const [loading, setLoading] = useState(!NO_AUTH)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (NO_AUTH) {
      startMockTicker()
      const update = () => {
        const all = getMockLive().services
        setServices(systemId ? all.filter((s) => s.system === systemId) : [...all])
      }
      update()
      setLoading(false)
      return subscribeMock(update)
    }

    let cancelled = false
    const load = async () => {
      try {
        const filter = systemId ? `system = "${systemId}"` : undefined
        const list = await pb.collection('systemd_services').getFullList<SystemdService>({
          sort: 'name',
          filter,
          batch: 500,
        })
        if (!cancelled) {
          setServices(list)
          setError(null)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'systemd 服务加载失败')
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

  return { services, loading, error }
}
