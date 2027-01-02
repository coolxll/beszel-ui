import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import clsx from 'clsx'
import { useServices } from '../hooks/useServices'
import { useSystems } from '../hooks/SystemsContext'
import { formatBytes, formatPercent } from '../lib/format'
import { normalizeServiceState, normalizeServiceSub } from '../lib/metrics'

type StateFilter = 'all' | 'active' | 'failed' | 'other'

export default function ServicesPage() {
  const { services, loading, error } = useServices()
  const { systems } = useSystems()
  const [hostFilter, setHostFilter] = useState<string>('all')
  const [stateFilter, setStateFilter] = useState<StateFilter>('all')
  const [query, setQuery] = useState('')

  const systemMap = useMemo(
    () => new Map(systems.map((s) => [s.id, s])),
    [systems],
  )

  const counts = useMemo(() => {
    let active = 0
    let failed = 0
    let other = 0
    for (const s of services) {
      if (hostFilter !== 'all' && s.system !== hostFilter) continue
      const st = normalizeServiceState(s.state)
      if (st === 'active') active++
      else if (st === 'failed') failed++
      else other++
    }
    return { total: active + failed + other, active, failed, other }
  }, [services, hostFilter])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return services
      .filter((svc) => {
        if (hostFilter !== 'all' && svc.system !== hostFilter) return false
        const st = normalizeServiceState(svc.state)
        if (stateFilter === 'active' && st !== 'active') return false
        if (stateFilter === 'failed' && st !== 'failed') return false
        if (stateFilter === 'other' && (st === 'active' || st === 'failed')) {
          return false
        }
        if (!q) return true
        const hostName = systemMap.get(svc.system)?.name ?? svc.system
        return (
          svc.name.toLowerCase().includes(q) ||
          hostName.toLowerCase().includes(q) ||
          st.includes(q) ||
          normalizeServiceSub(svc.sub).toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        const rank = (s: string) =>
          s === 'failed' ? 0 : s === 'active' ? 1 : 2
        const ra = rank(normalizeServiceState(a.state))
        const rb = rank(normalizeServiceState(b.state))
        if (ra !== rb) return ra - rb
        return a.name.localeCompare(b.name)
      })
  }, [services, hostFilter, stateFilter, query, systemMap])

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Systemd 服务</h1>
          <p className="text-xs text-zinc-500">
            跨主机 <code>systemd_services</code> 状态与 CPU / 内存峰值（异常服务默认置顶）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="筛选主机"
            value={hostFilter}
            onChange={(e) => setHostFilter(e.target.value)}
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <option value="all">全部主机</option>
            {systems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            {(
              [
                ['all', `全部 (${counts.total})`],
                ['active', `active (${counts.active})`],
                ['failed', `failed (${counts.failed})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStateFilter(k)}
                className={clsx(
                  'rounded px-2.5 py-1 transition',
                  stateFilter === k
                    ? k === 'failed'
                      ? 'bg-red-500/15 font-medium text-red-700 dark:text-red-300'
                      : 'bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            type="search"
            placeholder="搜索服务名或主机…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-56 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900"
          />
        </div>
      </header>

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-sm text-zinc-500">加载中…</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 p-12 text-center text-sm text-zinc-500 dark:border-zinc-800">
          没有匹配的 systemd 服务
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-zinc-100 text-left text-xs text-zinc-600 dark:bg-zinc-900/60 dark:text-zinc-500">
              <tr>
                <th className="px-3 py-2">主机</th>
                <th className="px-3 py-2">服务名</th>
                <th className="px-3 py-2">状态</th>
                <th className="px-3 py-2">子状态</th>
                <th className="px-3 py-2">CPU / 峰值</th>
                <th className="px-3 py-2">内存 / 峰值</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {filtered.map((svc) => {
                const st = normalizeServiceState(svc.state)
                const sub = normalizeServiceSub(svc.sub)
                const hostName = systemMap.get(svc.system)?.name ?? svc.system
                return (
                  <tr
                    key={svc.id}
                    className={clsx(
                      'hover:bg-zinc-50 dark:hover:bg-zinc-900/40',
                      st === 'failed' && 'bg-red-50/40 dark:bg-red-950/15',
                    )}
                  >
                    <td className="px-3 py-2">
                      <Link
                        to={`/servers/${svc.system}`}
                        className="text-zinc-700 hover:text-emerald-600 dark:text-zinc-300 dark:hover:text-emerald-400"
                      >
                        {hostName}
                      </Link>
                    </td>
                    <td className="px-3 py-2 font-mono text-zinc-900 dark:text-zinc-100">
                      {svc.name}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={clsx(
                          'rounded px-1.5 py-0.5 text-xs font-medium',
                          st === 'active'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : st === 'failed'
                              ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                              : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
                        )}
                      >
                        {st}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-zinc-600 dark:text-zinc-400">
                      {sub}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-zinc-800 dark:text-zinc-300">
                      {formatPercent(svc.cpu)}
                      {svc.cpuPeak !== undefined && (
                        <span className="ml-1.5 text-zinc-500">
                          (峰值 {formatPercent(svc.cpuPeak)})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-zinc-800 dark:text-zinc-300">
                      {formatBytes(svc.memory)}
                      {svc.memPeak !== undefined && (
                        <span className="ml-1.5 text-zinc-500">
                          (峰值 {formatBytes(svc.memPeak)})
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
