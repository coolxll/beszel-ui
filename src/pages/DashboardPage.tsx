import { Suspense, lazy, useMemo, useState } from 'react'
import clsx from 'clsx'
import { LayoutGrid, Table2 } from 'lucide-react'
import { useSystems } from '../hooks/SystemsContext'
import { useNetworkTraffic } from '../hooks/useNetworkTraffic'
import { useLocalStorage } from '../hooks/useLocalStorage'
import { aggregateFleet } from '../lib/fleet'
import { normalizeCountryCode } from '../lib/meta'
import ServerCard from '../components/ServerCard'
import ServerTable from '../components/ServerTable'
import FleetStatsBar from '../components/FleetStatsBar'

const GlobalMap = lazy(() => import('../components/GlobalMap'))

type StatusFilter = 'all' | 'up' | 'down'
type SortKey = 'default' | 'name' | 'cpu' | 'mem' | 'traffic'
type ViewMode = 'card' | 'table'

const UNGROUPED = '__ungrouped__'

export default function DashboardPage() {
  const { systems, details, cpuTrail, latestStats, meta, loading, error } =
    useSystems()
  const { traffic } = useNetworkTraffic(systems, meta)
  const [query, setQuery] = useState('')
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null)
  const [group, setGroup] = useLocalStorage<string>('beszel-ui:group', 'all')
  const [statusFilter, setStatusFilter] = useLocalStorage<StatusFilter>(
    'beszel-ui:status-filter',
    'all',
  )
  const [sortKey, setSortKey] = useLocalStorage<SortKey>(
    'beszel-ui:sort',
    'default',
  )
  const [viewMode, setViewMode] = useLocalStorage<ViewMode>(
    'beszel-ui:view',
    'card',
  )

  // Dynamic group list derived from VITE_SYSTEM_META (preserving appearance order)
  const groups = useMemo(() => {
    const seen: string[] = []
    let hasUngrouped = false
    for (const s of systems) {
      const g = meta.get(s.id)?.group
      if (g) {
        if (!seen.includes(g)) seen.push(g)
      } else {
        hasUngrouped = true
      }
    }
    return { list: seen, hasUngrouped: seen.length > 0 && hasUngrouped }
  }, [systems, meta])

  // If saved group no longer exists in current fleet, gracefully fall back to 'all'
  const activeGroup =
    group === 'all' ||
    groups.list.includes(group) ||
    (group === UNGROUPED && groups.hasUngrouped)
      ? group
      : 'all'

  const fleet = useMemo(
    () => aggregateFleet(systems, latestStats),
    [systems, latestStats],
  )

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase()

    const list = systems.filter((s) => {
      const m = meta.get(s.id)
      const det = details.get(s.id)

      if (activeGroup !== 'all') {
        if (activeGroup === UNGROUPED) {
          if (m?.group) return false
        } else if (m?.group !== activeGroup) {
          return false
        }
      }

      if (selectedRegion && normalizeCountryCode(m?.flag) !== selectedRegion) {
        return false
      }

      if (statusFilter === 'up' && s.status !== 'up') return false
      if (statusFilter === 'down' && s.status === 'up') return false

      if (!q) return true
      return (
        s.name.toLowerCase().includes(q) ||
        s.host.toLowerCase().includes(q) ||
        (det?.hostname ?? '').toLowerCase().includes(q) ||
        (s.info?.h ?? '').toLowerCase().includes(q) ||
        (m?.alias ?? '').toLowerCase().includes(q) ||
        (m?.group ?? '').toLowerCase().includes(q) ||
        (m?.tags ?? []).some((t) => t.toLowerCase().includes(q))
      )
    })

    const statusRank = (status: string) =>
      status === 'up' ? 2 : status === 'paused' ? 1 : 0

    return [...list].sort((a, b) => {
      if (sortKey === 'default') {
        const sr = statusRank(a.status) - statusRank(b.status)
        if (sr !== 0) return sr
        return a.name.localeCompare(b.name)
      }
      if (sortKey === 'name') {
        return a.name.localeCompare(b.name)
      }
      if (sortKey === 'cpu') {
        const aVal = a.status === 'up' ? (latestStats.get(a.id)?.cpu ?? a.info?.cpu ?? -1) : -1
        const bVal = b.status === 'up' ? (latestStats.get(b.id)?.cpu ?? b.info?.cpu ?? -1) : -1
        return bVal - aVal || a.name.localeCompare(b.name)
      }
      if (sortKey === 'mem') {
        const aVal = a.status === 'up' ? (latestStats.get(a.id)?.mp ?? a.info?.mp ?? -1) : -1
        const bVal = b.status === 'up' ? (latestStats.get(b.id)?.mp ?? b.info?.mp ?? -1) : -1
        return bVal - aVal || a.name.localeCompare(b.name)
      }
      // traffic (cycle total)
      const at = traffic.get(a.id)?.cycle
      const bt = traffic.get(b.id)?.cycle
      const aVal = at ? at.recvBytes + at.sentBytes : -1
      const bVal = bt ? bt.recvBytes + bt.sentBytes : -1
      return bVal - aVal || a.name.localeCompare(b.name)
    })
  }, [
    systems,
    details,
    meta,
    latestStats,
    traffic,
    activeGroup,
    selectedRegion,
    statusFilter,
    sortKey,
    query,
  ])

  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>()
    let ungrouped = 0
    for (const s of systems) {
      const g = meta.get(s.id)?.group
      if (g) counts.set(g, (counts.get(g) ?? 0) + 1)
      else ungrouped++
    }
    return { counts, ungrouped }
  }, [systems, meta])

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">总览</h1>
          <p className="text-xs text-zinc-500">
            {fleet.total} 台主机 · {fleet.up} 在线 · {fleet.down} 离线
            {fleet.paused > 0 && ` · ${fleet.paused} 暂停`}
          </p>
        </div>
        <input
          type="search"
          placeholder="搜索主机、别名、标签…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-64 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900"
        />
      </header>

      <FleetStatsBar stats={fleet} />

      <Suspense
        fallback={
          <div className="h-11 rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50">
            全球节点分布 · 加载地图…
          </div>
        }
      >
        <GlobalMap
          systems={systems}
          meta={meta}
          latestStats={latestStats}
          selectedRegion={selectedRegion}
          onSelectRegion={setSelectedRegion}
        />
      </Suspense>

      {/* Group tabs + status filter + sort + view toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {groups.list.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            <TabButton
              active={activeGroup === 'all'}
              onClick={() => setGroup('all')}
              label="全部"
              count={systems.length}
            />
            {groups.list.map((g) => (
              <TabButton
                key={g}
                active={activeGroup === g}
                onClick={() => setGroup(g)}
                label={g}
                count={groupCounts.counts.get(g) ?? 0}
              />
            ))}
            {groups.hasUngrouped && (
              <TabButton
                active={activeGroup === UNGROUPED}
                onClick={() => setGroup(UNGROUPED)}
                label="未分组"
                count={groupCounts.ungrouped}
              />
            )}
          </div>
        ) : (
          <div />
        )}

        <div className="flex flex-wrap items-center gap-2">
          {/* Online / Offline filter */}
          <div className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            {(
              [
                ['all', `全部 (${fleet.total})`],
                ['up', `在线 (${fleet.up})`],
                ['down', `离线 (${fleet.down + fleet.paused})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={clsx(
                  'rounded px-2 py-1 transition',
                  statusFilter === k
                    ? 'bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Sort selector */}
          <select
            aria-label="排序方式"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <option value="default">默认 (离线置顶)</option>
            <option value="name">按名称</option>
            <option value="cpu">按 CPU</option>
            <option value="mem">按内存</option>
            <option value="traffic">按周期流量</option>
          </select>

          {/* Card / Compact Table view toggle */}
          <div className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setViewMode('card')}
              title="卡片视图"
              className={clsx(
                'rounded p-1.5 transition',
                viewMode === 'card'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200',
              )}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              title="紧凑表格视图"
              className={clsx(
                'rounded p-1.5 transition',
                viewMode === 'table'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200',
              )}
            >
              <Table2 size={14} />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-sm text-zinc-500">加载中…</div>
      ) : filteredAndSorted.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 p-12 text-center text-sm text-zinc-500 dark:border-zinc-800">
          <div>没有匹配的主机</div>
          {selectedRegion && (
            <button
              type="button"
              onClick={() => setSelectedRegion(null)}
              className="mt-2 inline-flex items-center rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              清除地区筛选
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <ServerTable
          systems={filteredAndSorted}
          details={details}
          latestStats={latestStats}
          meta={meta}
          traffic={traffic}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {filteredAndSorted.map((s) => (
            <ServerCard
              key={s.id}
              system={s}
              details={details.get(s.id)}
              stats={latestStats.get(s.id)}
              cpuTrail={cpuTrail.get(s.id)}
              meta={meta.get(s.id)}
              traffic={traffic.get(s.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function TabButton({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean
  onClick: () => void
  label: string
  count: number
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition',
        active
          ? 'border-emerald-500/50 bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300'
          : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800',
      )}
    >
      <span>{label}</span>
      <span className="font-mono text-[10px] opacity-75">{count}</span>
    </button>
  )
}
