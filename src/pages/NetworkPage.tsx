import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import clsx from 'clsx'
import { ShieldCheck, ShieldAlert, Scissors } from 'lucide-react'
import { useSystems } from '../hooks/SystemsContext'
import { useNetworkMonitors } from '../hooks/useNetworkMonitors'
import { useLocalStorage } from '../hooks/useLocalStorage'
import TimeSeriesChart, {
  type ChartMarker,
  type ChartSeries,
} from '../components/charts/TimeSeriesChart'
import {
  STATS_RANGE_LIST,
  computeJitter,
  computePeakCutCap,
  monitorStatAvgMs,
  monitorStatLossPct,
  parseCertInfo,
  recordTime,
  usToMs,
} from '../lib/metrics'
import { formatLatency } from '../lib/format'
import { flagFromMeta } from '../lib/meta'
import type { NetworkMonitor, NetworkMonitorStat, StatsRange } from '../lib/types'

const SERIES_COLORS = [
  '#10b981',
  '#38bdf8',
  '#f59e0b',
  '#a78bfa',
  '#f43f5e',
  '#14b8a6',
  '#fb923c',
  '#60a5fa',
]

const BUCKET_STEP_MS: Record<StatsRange, number> = {
  '1h': 60_000,
  '12h': 10 * 60_000,
  '24h': 20 * 60_000,
  '7d': 120 * 60_000,
  '30d': 480 * 60_000,
}

interface TargetGroup {
  key: string
  protocol: string
  target: string
  port?: number
  displayTarget: string
  monitors: NetworkMonitor[]
}

function targetGroupKey(mon: NetworkMonitor): string {
  const proto = (mon.protocol ?? 'tcp').toLowerCase()
  const port = mon.port && mon.port > 0 ? mon.port : 0
  return `${proto}|${mon.target.toLowerCase()}|${port}`
}

function formatTargetLabel(mon: NetworkMonitor): string {
  const proto = (mon.protocol ?? 'tcp').toUpperCase()
  const portPart = mon.port && mon.port > 0 ? `:${mon.port}` : ''
  return `${proto} · ${mon.target}${portPart}`
}

export default function NetworkPage() {
  const { systems, details, meta } = useSystems()
  const [range, setRange] = useLocalStorage<StatsRange>('beszel-ui:net-range', '1h')
  const [peakCut, setPeakCut] = useLocalStorage<boolean>('beszel-ui:peakcut', true)
  const [hostFilter, setHostFilter] = useState<string>('all')
  const [query, setQuery] = useState('')

  const { monitors, statsByMonitor, loading, error, bucket } =
    useNetworkMonitors(range)

  const systemMap = useMemo(
    () => new Map(systems.map((s) => [s.id, s])),
    [systems],
  )

  const hostLabel = (systemId?: string) => {
    if (!systemId) return '未知主机'
    const sys = systemMap.get(systemId)
    if (!sys) return systemId
    const m = meta.get(systemId)
    const flag = flagFromMeta(sys, details.get(systemId), m)
    return `${flag ? `${flag} ` : ''}${sys.name}${m?.alias ? ` (${m.alias})` : ''}`
  }

  const probeHosts = useMemo(() => {
    const ids = new Set<string>()
    for (const m of monitors) {
      if (m.system) ids.add(m.system)
    }
    return [...ids]
  }, [monitors])

  const groups = useMemo<TargetGroup[]>(() => {
    const q = query.trim().toLowerCase()
    const map = new Map<string, TargetGroup>()

    for (const mon of monitors) {
      if (hostFilter !== 'all' && mon.system !== hostFilter) continue
      const sys = mon.system ? systemMap.get(mon.system) : undefined
      if (q) {
        const hit =
          mon.target.toLowerCase().includes(q) ||
          (mon.name ?? '').toLowerCase().includes(q) ||
          (mon.protocol ?? '').toLowerCase().includes(q) ||
          (sys?.name.toLowerCase().includes(q) ?? false)
        if (!hit) continue
      }

      const key = targetGroupKey(mon)
      const existing = map.get(key)
      if (existing) {
        existing.monitors.push(mon)
      } else {
        map.set(key, {
          key,
          protocol: (mon.protocol ?? 'tcp').toUpperCase(),
          target: mon.target,
          port: mon.port && mon.port > 0 ? mon.port : undefined,
          displayTarget: formatTargetLabel(mon),
          monitors: [mon],
        })
      }
    }

    // Sort multi-host targets first, then alphabetically
    return [...map.values()].sort(
      (a, b) =>
        b.monitors.length - a.monitors.length ||
        a.displayTarget.localeCompare(b.displayTarget),
    )
  }, [monitors, hostFilter, query, systemMap])

  const certMonitors = useMemo(() => {
    const seen = new Map<string, { target: string; cert: ReturnType<typeof parseCertInfo> }>()
    for (const mon of monitors) {
      const cert = parseCertInfo(mon.certInfo)
      if (!cert) continue
      const key = mon.target.toLowerCase()
      if (!seen.has(key)) seen.set(key, { target: mon.target, cert })
    }
    return [...seen.values()].sort(
      (a, b) => (a.cert?.daysLeft ?? 9999) - (b.cert?.daysLeft ?? 9999),
    )
  }, [monitors])

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">网络探测</h1>
          <p className="text-xs text-zinc-500">
            Beszel 0.21 <code>network_monitors</code> 延迟、抖动（Jitter）、丢包标记、多节点对比与 TLS 证书到期监控
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Range switcher */}
          <div className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            {STATS_RANGE_LIST.map((r) => (
              <button
                key={r.range}
                type="button"
                onClick={() => setRange(r.range)}
                className={clsx(
                  'rounded px-2.5 py-1 transition',
                  range === r.range
                    ? 'bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200',
                )}
              >
                {r.label}
              </button>
            ))}
          </div>

          {/* PeakCut toggle */}
          <button
            type="button"
            onClick={() => setPeakCut((v) => !v)}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition',
              peakCut
                ? 'border-amber-500/60 bg-amber-500/15 font-medium text-amber-700 dark:text-amber-300'
                : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400',
            )}
            title="开启后使用 P95 / IQR 削峰上限，防止单次毛刺压扁正常延迟曲线"
          >
            <Scissors size={12} />
            削峰 (PeakCut) {peakCut ? '开' : '关'}
          </button>
        </div>
      </header>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          placeholder="搜索目标域名 / IP / 主机…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-64 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900"
        />
        {probeHosts.length > 1 && (
          <select
            aria-label="筛选探测节点"
            value={hostFilter}
            onChange={(e) => setHostFilter(e.target.value)}
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <option value="all">全部探测节点 ({probeHosts.length})</option>
            {probeHosts.map((id) => (
              <option key={id} value={id}>
                {systemMap.get(id)?.name ?? id}
              </option>
            ))}
          </select>
        )}
        <span className="ml-auto text-xs text-zinc-500">
          {groups.length} 个目标 · {monitors.length} 条探测 · 粒度 {bucket}
        </span>
      </div>

      {/* HTTPS Certificate summary strip */}
      {certMonitors.length > 0 && (
        <section className="rounded-lg border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            <ShieldCheck size={14} className="text-emerald-500" />
            HTTPS 证书状态 ({certMonitors.length})
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {certMonitors.map(({ target, cert }) => {
              if (!cert) return null
              const days = cert.daysLeft
              const isDanger = days !== null && days < 7
              const isWarn = days !== null && days >= 7 && days < 14
              return (
                <div
                  key={target}
                  className={clsx(
                    'flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs',
                    isDanger
                      ? 'border-red-300 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/25'
                      : isWarn
                        ? 'border-amber-300 bg-amber-50/60 dark:border-amber-900/60 dark:bg-amber-950/25'
                        : 'border-zinc-200 bg-zinc-50/60 dark:border-zinc-800 dark:bg-zinc-900/40',
                  )}
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono font-medium text-zinc-800 dark:text-zinc-200">
                      {target}
                    </div>
                    <div className="truncate text-[10px] text-zinc-500">
                      签发者: {cert.issuer ?? '—'}
                    </div>
                  </div>
                  <span
                    className={clsx(
                      'inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-medium',
                      isDanger
                        ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                        : isWarn
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                    )}
                  >
                    {(isDanger || isWarn) && <ShieldAlert size={11} />}
                    {days === null
                      ? '有效'
                      : days < 0
                        ? `已过期 ${Math.abs(days)}d`
                        : `剩 ${days} 天`}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-sm text-zinc-500">加载中…</div>
      ) : groups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 p-12 text-center text-sm text-zinc-500 dark:border-zinc-800">
          暂无网络探测任务。请在 Beszel 中添加 <code>network_monitors</code> 探测配置。
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((grp) => (
            <TargetGroupCard
              key={grp.key}
              group={grp}
              statsByMonitor={statsByMonitor}
              stepMs={BUCKET_STEP_MS[range]}
              peakCut={peakCut}
              hostLabel={hostLabel}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function TargetGroupCard({
  group,
  statsByMonitor,
  stepMs,
  peakCut,
  hostLabel,
}: {
  group: TargetGroup
  statsByMonitor: Map<string, NetworkMonitorStat[]>
  stepMs: number
  peakCut: boolean
  hostLabel: (systemId?: string) => string
}) {
  // Align all monitors in this target group onto a shared bucketed timeline
  const chartData = useMemo(() => {
    const slotSet = new Set<number>()
    const perMonitorSlot = new Map<
      string,
      Map<number, { avgMs: number | null; lossPct: number }>
    >()

    for (const mon of group.monitors) {
      const rows = statsByMonitor.get(mon.id) ?? []
      const slotMap = new Map<number, { avgMs: number | null; lossPct: number }>()
      for (const row of rows) {
        const ts = recordTime(row.created)
        if (!Number.isFinite(ts)) continue
        const slot = Math.round(ts / stepMs) * stepMs
        slotSet.add(slot)
        slotMap.set(slot, {
          avgMs: monitorStatAvgMs(row),
          lossPct: monitorStatLossPct(row),
        })
      }
      perMonitorSlot.set(mon.id, slotMap)
    }

    const timestamps = [...slotSet].sort((a, b) => a - b)
    const markers: ChartMarker[] = []
    const allValues: number[] = []

    const series: ChartSeries[] = group.monitors.map((mon, idx) => {
      const slotMap = perMonitorSlot.get(mon.id)
      const values = timestamps.map((ts, tIdx) => {
        const cell = slotMap?.get(ts)
        if (!cell) return null
        if (cell.lossPct > 0) {
          markers.push({
            index: tIdx,
            color: 'rgba(239, 68, 68, 0.7)',
            label: `${hostLabel(mon.system)} 丢包 ${cell.lossPct.toFixed(0)}%`,
          })
        }
        if (cell.avgMs !== null) allValues.push(cell.avgMs)
        return cell.avgMs
      })

      return {
        label: hostLabel(mon.system),
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
        values,
      }
    })

    const peakResult = peakCut ? computePeakCutCap(allValues) : null
    return { timestamps, series, markers, peakResult }
  }, [group.monitors, statsByMonitor, stepMs, peakCut])

  const sharedCert = useMemo(() => {
    for (const mon of group.monitors) {
      const parsed = parseCertInfo(mon.certInfo)
      if (parsed) return parsed
    }
    return null
  }, [group.monitors])

  const peakCutNote =
    peakCut && chartData.peakResult?.cap !== undefined && chartData.peakResult.clippedCount > 0
      ? `削峰上限 ${formatLatency(chartData.peakResult.cap)} (原始峰值 ${formatLatency(chartData.peakResult.maxRaw)}, 已裁剪 ${chartData.peakResult.clippedCount} 点)`
      : undefined

  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
            {group.protocol}
          </span>
          <h2 className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {group.target}
            {group.port ? `:${group.port}` : ''}
          </h2>
          {group.monitors.length > 1 && (
            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-700 dark:text-sky-300">
              {group.monitors.length} 节点对比
            </span>
          )}
        </div>

        {sharedCert && (
          <div className="flex items-center gap-2 text-[11px]">
            {sharedCert.issuer && (
              <span className="text-zinc-500">CA: {sharedCert.issuer}</span>
            )}
            {sharedCert.daysLeft !== null && (
              <span
                className={clsx(
                  'rounded px-1.5 py-0.5 font-mono font-medium',
                  sharedCert.daysLeft < 7
                    ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                    : sharedCert.daysLeft < 14
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                )}
              >
                TLS {sharedCert.daysLeft < 0 ? '已过期' : `剩 ${sharedCert.daysLeft} 天`}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Multi-host comparison chart */}
      <TimeSeriesChart
        min={0}
        max={peakCut ? chartData.peakResult?.cap : undefined}
        timestamps={chartData.timestamps}
        series={chartData.series}
        markers={chartData.markers}
        peakCutNote={peakCutNote}
        format={(v) => formatLatency(v)}
        height={190}
      />

      {/* Per-host monitor summary cards */}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {group.monitors.map((mon, idx) => {
          const rows = statsByMonitor.get(mon.id) ?? []
          const avgSeries = rows.map(monitorStatAvgMs)
          const jitter = computeJitter(avgSeries)
          const liveMs = usToMs(mon.res)
          const avg1hMs = usToMs(mon.resAvg1h)
          const min1hMs = usToMs(mon.resMin1h)
          const max1hMs = usToMs(mon.resMax1h)
          const loss1h = mon.loss1h ?? 0

          return (
            <div
              key={mon.id}
              className="rounded-md border border-zinc-200 bg-zinc-50/60 p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/60"
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200">
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length],
                    }}
                  />
                  {mon.system ? (
                    <Link
                      to={`/servers/${mon.system}`}
                      className="truncate hover:text-emerald-600 dark:hover:text-emerald-400"
                    >
                      {hostLabel(mon.system)}
                    </Link>
                  ) : (
                    <span className="truncate">{mon.name || '默认探针'}</span>
                  )}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                  {mon.interval ? `${mon.interval}s` : '—'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                <div>
                  <div className="text-[10px] text-zinc-500">最新</div>
                  <div className="text-zinc-900 dark:text-zinc-100">
                    {formatLatency(liveMs)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">1h 均值</div>
                  <div className="text-zinc-900 dark:text-zinc-100">
                    {formatLatency(avg1hMs)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">抖动</div>
                  <div className="text-zinc-900 dark:text-zinc-100">
                    {formatLatency(jitter)}
                  </div>
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between border-t border-zinc-200/80 pt-1.5 font-mono text-[10px] text-zinc-500 dark:border-zinc-800/80">
                <span>
                  min {formatLatency(min1hMs)} / max {formatLatency(max1hMs)}
                </span>
                <span
                  className={clsx(
                    loss1h > 0
                      ? 'font-medium text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400',
                  )}
                >
                  丢包 {loss1h.toFixed(1)}%
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
