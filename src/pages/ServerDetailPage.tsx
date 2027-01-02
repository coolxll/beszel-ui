import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import clsx from 'clsx'
import { AlertTriangle, ArrowLeft, Cpu, Globe, Cog } from 'lucide-react'
import { useSystems } from '../hooks/SystemsContext'
import { useSystemStats } from '../hooks/useSystemStats'
import { useContainers } from '../hooks/useContainers'
import { useServices } from '../hooks/useServices'
import { useNetworkMonitors } from '../hooks/useNetworkMonitors'
import { useLocalStorage } from '../hooks/useLocalStorage'
import { emptyPeriodTraffic, useNetworkTraffic } from '../hooks/useNetworkTraffic'
import StatusDot from '../components/StatusDot'
import QuotaBar from '../components/QuotaBar'
import TimeSeriesChart from '../components/charts/TimeSeriesChart'
import { resolveSystemSpecs } from '../lib/fleet'
import { daysUntilExpiry, flagFromMeta } from '../lib/meta'
import {
  STATS_RANGE_LIST,
  batteryPercent,
  buffCachePercent,
  diskIoRates,
  diskMetrics,
  maxMemoryPercent,
  networkRates,
  normalizeServiceState,
  normalizeServiceSub,
  recordTime,
  shouldIncludeInterface,
  usToMs,
} from '../lib/metrics'
import {
  formatBytes,
  formatBytesPerSec,
  formatLatency,
  formatMemorySummary,
  formatPercent,
  formatRelativeOffline,
  formatUptime,
} from '../lib/format'
import type { StatsRange } from '../lib/types'

export default function ServerDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { systems, details, latestStats: fleetLatestStats, meta, loading: systemsLoading } =
    useSystems()
  const [range, setRange] = useLocalStorage<StatsRange>('beszel-ui:detail-range', '1h')
  const [useMax, setUseMax] = useLocalStorage<boolean>('beszel-ui:detail-max', false)
  const [cpuBreakdown, setCpuBreakdown] = useState(false)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)

  const system = useMemo(() => systems.find((s) => s.id === id), [systems, id])
  const systemDetails = id ? details.get(id) : undefined
  const systemMeta = id ? meta.get(id) : undefined

  const { stats, loading: statsLoading, bucket } = useSystemStats(id, range)
  const { containers, loading: containersLoading } = useContainers(id)
  const { services, loading: servicesLoading } = useServices(id)
  const { monitors } = useNetworkMonitors('1h', id)
  const { traffic, loading: trafficLoading } = useNetworkTraffic(
    system ? [system] : [],
    meta,
  )

  const timestamps = useMemo(
    () => stats.map((s) => recordTime(s.created)),
    [stats],
  )

  const hasCpub = useMemo(
    () => stats.some((s) => Array.isArray(s.stats.cpub) && s.stats.cpub.length >= 4),
    [stats],
  )

  const maxSteal = useMemo(() => {
    let hi = 0
    for (const s of stats) {
      const st = s.stats.cpub?.[3]
      if (typeof st === 'number' && st > hi) hi = st
    }
    return hi
  }, [stats])

  const hasSwap = useMemo(
    () => stats.some((s) => (s.stats.s ?? 0) > 0),
    [stats],
  )

  const hasLoad = useMemo(
    () => stats.some((s) => Array.isArray(s.stats.la) && s.stats.la.length >= 3),
    [stats],
  )

  const hasDiskIo = useMemo(
    () =>
      stats.some(
        (s) =>
          s.stats.dio !== undefined ||
          s.stats.diom !== undefined ||
          s.stats.dr !== undefined ||
          s.stats.dw !== undefined,
      ),
    [stats],
  )

  const hasBattery = useMemo(
    () =>
      batteryPercent(system?.info?.bat) !== undefined ||
      stats.some((s) => batteryPercent(s.stats.bat) !== undefined),
    [system, stats],
  )

  const hasBuffCache = useMemo(
    () =>
      stats.some((s) => buffCachePercent(s.stats) !== null),
    [stats],
  )

  if (systemsLoading) return <div className="text-sm text-zinc-500">加载中…</div>
  if (!system) {
    return (
      <div className="space-y-3">
        <BackLink />
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          未找到该系统
        </div>
      </div>
    )
  }

  const isUp = system.status === 'up'
  const info = system.info ?? {}
  const latestRowStats =
    stats[stats.length - 1]?.stats ?? fleetLatestStats.get(system.id)
  const specs = resolveSystemSpecs(system, systemDetails, latestRowStats, systemMeta)
  const flag = flagFromMeta(system, systemDetails, systemMeta)
  const disk = diskMetrics(info, latestRowStats)
  const network = networkRates(latestRowStats)
  const periodTraffic = traffic.get(system.id) ?? emptyPeriodTraffic()
  const expDays = daysUntilExpiry(systemMeta?.expiresAt)

  const isAggBucket = range !== '1h'
  const effectiveMax = isAggBucket && useMax

  const interfaces = Object.entries(latestRowStats?.ni ?? {}).sort(([a], [b]) =>
    a.localeCompare(b),
  )

  const failedServices = services.filter(
    (s) => normalizeServiceState(s.state) === 'failed',
  )

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <BackLink />
            <StatusDot status={system.status} size={10} />
            {flag && <span className="text-base">{flag}</span>}
            <h1 className="text-xl font-semibold">
              {system.name}
              {systemMeta?.alias && (
                <span className="ml-2 text-base font-normal text-zinc-500">
                  ({systemMeta.alias})
                </span>
              )}
            </h1>
            <span
              className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
              title={specs.osLabel}
            >
              <span>{specs.osEmoji}</span>
              <span>{specs.osLabel}</span>
            </span>
            {specs.podman && (
              <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-medium text-purple-700 dark:text-purple-300">
                Podman
              </span>
            )}
            {specs.agentVersion && (
              <span className="rounded border border-zinc-200 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:border-zinc-800">
                agent v{specs.agentVersion}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
            <span className="font-mono">{specs.hostname}</span>
            {specs.kernel && <span className="font-mono">kernel {specs.kernel}</span>}
            {specs.arch && <span className="font-mono">{specs.arch}</span>}
            <span>
              {isUp ? (
                <>运行 {formatUptime(info.u)}</>
              ) : (
                <span className="font-medium text-red-600 dark:text-red-400">
                  {formatRelativeOffline(system.updated)}
                </span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
            {specs.cpuModel && (
              <span className="inline-flex items-center gap-1">
                <Cpu size={12} className="text-zinc-400" />
                {specs.cpuModel}
                {specs.cores !== undefined && (
                  <span className="font-mono text-zinc-500">
                    ({specs.cores}C
                    {specs.threads ? `/${specs.threads}T` : ''}
                    {specs.sockets && specs.sockets > 1 ? ` · ${specs.sockets}S` : ''})
                  </span>
                )}
              </span>
            )}
            {specs.memTotalBytes !== undefined && (
              <span className="font-mono text-zinc-500">
                · RAM {formatBytes(specs.memTotalBytes)}
              </span>
            )}
            {systemMeta?.hw && !specs.cpuModel && <span>{systemMeta.hw}</span>}
            {systemMeta?.tags?.map((tag) => (
              <span
                key={tag}
                className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300"
              >
                {tag}
              </span>
            ))}
            {systemMeta?.price && (
              <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] dark:bg-zinc-800">
                {systemMeta.price}
              </span>
            )}
            {expDays !== null && (
              <span
                className={clsx(
                  'rounded px-1.5 py-0.5 font-mono text-[10px]',
                  expDays < 7
                    ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                    : expDays < 30
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
                )}
              >
                到期 {systemMeta?.expiresAt} ({expDays < 0 ? '已过期' : `剩 ${expDays} 天`})
              </span>
            )}
          </div>
        </div>

        {/* Range switcher + Avg / Max 1m toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            {STATS_RANGE_LIST.map((r) => (
              <button
                key={r.range}
                type="button"
                onClick={() => {
                  setRange(r.range)
                  setHoverIndex(null)
                }}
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

          <div
            className="inline-flex items-center rounded-md border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900"
            title={
              isAggBucket
                ? `当前聚合粒度 ${bucket}，可切换均值 / 1m 峰值`
                : '1小时视图为 1m 原生采样点，切换至 12h+ 可对比 Max 1m 峰值'
            }
          >
            <button
              type="button"
              onClick={() => setUseMax(false)}
              className={clsx(
                'rounded px-2 py-1 transition',
                !effectiveMax
                  ? 'bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200',
              )}
            >
              Avg
            </button>
            <button
              type="button"
              disabled={!isAggBucket}
              onClick={() => setUseMax(true)}
              className={clsx(
                'rounded px-2 py-1 transition',
                effectiveMax
                  ? 'bg-amber-500/15 font-medium text-amber-700 dark:text-amber-300'
                  : 'text-zinc-500 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:text-zinc-200',
              )}
            >
              Max 1m
            </button>
          </div>
        </div>
      </div>

      {/* Offline warning banner */}
      {!isUp && (
        <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <AlertTriangle size={14} />
          <span>
            主机当前处于 <strong>{system.status}</strong> 状态（
            {formatRelativeOffline(system.updated)}）。实时指标已置空，下方图表展示历史记录。
          </span>
        </div>
      )}

      {/* Top KPI cards */}
      <section className={clsx('grid grid-cols-2 gap-3 sm:grid-cols-4', !isUp && 'opacity-60')}>
        <StatCard
          label="CPU"
          value={isUp ? formatPercent(latestRowStats?.cpu ?? info.cpu) : '—'}
          sub={
            isUp && info.la
              ? `Load ${info.la.map((n) => n.toFixed(2)).join(' / ')}`
              : undefined
          }
        />
        <StatCard
          label="内存"
          value={
            isUp
              ? formatMemorySummary(
                  specs.memUsedBytes,
                  specs.memTotalBytes,
                  specs.memPercent,
                )
              : '—'
          }
          sub={
            isUp && specs.memBuffCacheBytes !== undefined
              ? `Buff/Cache ${formatBytes(specs.memBuffCacheBytes)}`
              : undefined
          }
        />
        <StatCard
          label="磁盘"
          value={
            isUp
              ? disk.usedBytes !== undefined && disk.totalBytes !== undefined
                ? `${formatBytes(disk.usedBytes)} / ${formatBytes(disk.totalBytes)}`
                : formatPercent(disk.percent)
              : '—'
          }
          sub={isUp && disk.percent !== undefined ? `${disk.percent.toFixed(1)}%` : undefined}
        />
        <StatCard
          label="实时网络"
          value={
            isUp
              ? `↓ ${formatBytesPerSec(network.recvBps)} ↑ ${formatBytesPerSec(network.sentBps)}`
              : '—'
          }
        />
      </section>

      {/* Traffic & Quota summary */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TrafficSummaryCard
          label="今日累计"
          totals={periodTraffic.today}
          loading={trafficLoading}
          complete={periodTraffic.todayComplete}
        />
        <div className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>
              本周期累计（每月 {periodTraffic.resetDay} 日重置）
              {!trafficLoading && !periodTraffic.cycleComplete && (
                <span className="ml-1 text-amber-600 dark:text-amber-400">（部分数据）</span>
              )}
            </span>
            {systemMeta?.iface && (
              <span className="font-mono text-[10px]">
                iface: {Array.isArray(systemMeta.iface) ? systemMeta.iface.join(',') : systemMeta.iface}
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-lg text-zinc-900 dark:text-zinc-100">
            {trafficLoading
              ? '加载中…'
              : formatBytes(periodTraffic.cycle.recvBytes + periodTraffic.cycle.sentBytes)}
          </div>
          <div className="mt-1 flex gap-4 font-mono text-xs text-zinc-500">
            <span>↓ {trafficLoading ? '—' : formatBytes(periodTraffic.cycle.recvBytes)}</span>
            <span>↑ {trafficLoading ? '—' : formatBytes(periodTraffic.cycle.sentBytes)}</span>
          </div>
          {systemMeta?.quotaGb !== undefined && !trafficLoading && (
            <div className="mt-2">
              <QuotaBar
                totals={periodTraffic.cycle}
                quotaGb={systemMeta.quotaGb}
                quotaMode={systemMeta.quotaMode}
                resetDay={periodTraffic.resetDay}
              />
            </div>
          )}
        </div>
      </section>

      {/* Time-series charts (all crosshair-synchronized) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* CPU % + toggleable cpub breakdown */}
        <ChartCard
          title={
            effectiveMax && !cpuBreakdown
              ? `CPU % (Max 1m · ${bucket})`
              : cpuBreakdown
                ? `CPU 分项 (cpub · ${bucket})`
                : `CPU % (${bucket})`
          }
          loading={statsLoading}
          extra={
            <div className="flex items-center gap-2">
              {maxSteal > 5 && (
                <span className="rounded bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-red-700 dark:text-red-300">
                  Steal 峰值 {maxSteal.toFixed(1)}% (&gt;5%)
                </span>
              )}
              {hasCpub && (
                <button
                  type="button"
                  onClick={() => setCpuBreakdown((v) => !v)}
                  className={clsx(
                    'rounded border px-2 py-0.5 text-[10px] transition',
                    cpuBreakdown
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800',
                  )}
                >
                  {cpuBreakdown ? '总览视图' : '分项 (cpub)'}
                </button>
              )}
            </div>
          }
        >
          {cpuBreakdown && hasCpub ? (
            <TimeSeriesChart
              min={0}
              max={100}
              stacked
              timestamps={timestamps}
              hoverIndex={hoverIndex}
              onHoverIndexChange={setHoverIndex}
              thresholdLine={
                maxSteal > 5
                  ? { value: 5, color: '#ef4444', label: 'Steal 5%' }
                  : undefined
              }
              series={[
                {
                  label: 'User',
                  color: '#10b981',
                  values: stats.map((s) => s.stats.cpub?.[0] ?? 0),
                },
                {
                  label: 'Sys',
                  color: '#38bdf8',
                  values: stats.map((s) => s.stats.cpub?.[1] ?? 0),
                },
                {
                  label: 'IOwait',
                  color: '#f59e0b',
                  values: stats.map((s) => s.stats.cpub?.[2] ?? 0),
                },
                {
                  label: 'Steal',
                  color: '#ef4444',
                  values: stats.map((s) => s.stats.cpub?.[3] ?? 0),
                },
              ]}
              format={(v) => `${v.toFixed(1)}%`}
            />
          ) : (
            <TimeSeriesChart
              min={0}
              max={100}
              timestamps={timestamps}
              hoverIndex={hoverIndex}
              onHoverIndexChange={setHoverIndex}
              series={[
                {
                  label: effectiveMax ? 'CPU Max 1m' : 'CPU',
                  color: effectiveMax ? '#f59e0b' : '#34d399',
                  values: stats.map((s) =>
                    effectiveMax ? (s.stats.cpum ?? s.stats.cpu ?? 0) : (s.stats.cpu ?? 0),
                  ),
                },
                ...(effectiveMax
                  ? [
                      {
                        label: 'CPU Avg',
                        color: '#34d399',
                        values: stats.map((s) => s.stats.cpu ?? 0),
                      },
                    ]
                  : []),
              ]}
              format={(v) => `${v.toFixed(1)}%`}
            />
          )}
        </ChartCard>

        {/* Memory % */}
        <ChartCard
          title={effectiveMax ? `内存 % (Max 1m · ${bucket})` : `内存 % (${bucket})`}
          loading={statsLoading}
          extra={
            specs.memTotalBytes !== undefined ? (
              <span className="font-mono text-[10px] text-zinc-500">
                {formatMemorySummary(
                  specs.memUsedBytes,
                  specs.memTotalBytes,
                  specs.memPercent,
                )}
              </span>
            ) : undefined
          }
        >
          <TimeSeriesChart
            min={0}
            max={100}
            timestamps={timestamps}
            hoverIndex={hoverIndex}
            onHoverIndexChange={setHoverIndex}
            series={[
              {
                label: effectiveMax ? '内存 Max 1m' : '已用内存',
                color: effectiveMax ? '#f59e0b' : '#38bdf8',
                values: stats.map((s) =>
                  effectiveMax
                    ? (maxMemoryPercent(s.stats, specs.memTotalBytes) ?? 0)
                    : (s.stats.mp ?? 0),
                ),
              },
              ...(effectiveMax
                ? [
                    {
                      label: '内存 Avg',
                      color: '#38bdf8',
                      values: stats.map((s) => s.stats.mp ?? 0),
                    },
                  ]
                : []),
              ...(hasBuffCache
                ? [
                    {
                      label: 'Buff/Cache',
                      color: '#a78bfa',
                      values: stats.map((s) =>
                        buffCachePercent(s.stats, specs.memTotalBytes),
                      ),
                    },
                  ]
                : []),
            ]}
            format={(v) => `${v.toFixed(1)}%`}
          />
        </ChartCard>

        {/* Swap % (conditional) */}
        {hasSwap && (
          <ChartCard title={`Swap % (${bucket})`} loading={statsLoading}>
            <TimeSeriesChart
              min={0}
              max={100}
              timestamps={timestamps}
              hoverIndex={hoverIndex}
              onHoverIndexChange={setHoverIndex}
              series={[
                {
                  label: 'Swap 已用',
                  color: '#c084fc',
                  values: stats.map((s) =>
                    s.stats.s && s.stats.s > 0
                      ? ((s.stats.su ?? 0) / s.stats.s) * 100
                      : 0,
                  ),
                },
              ]}
              format={(v) => `${v.toFixed(1)}%`}
            />
          </ChartCard>
        )}

        {/* Load Average */}
        {hasLoad && (
          <ChartCard title={`Load Average (${bucket})`} loading={statsLoading}>
            <TimeSeriesChart
              min={0}
              timestamps={timestamps}
              hoverIndex={hoverIndex}
              onHoverIndexChange={setHoverIndex}
              series={[
                {
                  label: '1m',
                  color: '#34d399',
                  values: stats.map((s) => s.stats.la?.[0] ?? null),
                },
                {
                  label: '5m',
                  color: '#38bdf8',
                  values: stats.map((s) => s.stats.la?.[1] ?? null),
                },
                {
                  label: '15m',
                  color: '#a78bfa',
                  values: stats.map((s) => s.stats.la?.[2] ?? null),
                },
              ]}
              format={(v) => v.toFixed(2)}
            />
          </ChartCard>
        )}

        {/* Disk % */}
        <ChartCard title={`磁盘占用 % (${bucket})`} loading={statsLoading}>
          <TimeSeriesChart
            min={0}
            max={100}
            timestamps={timestamps}
            hoverIndex={hoverIndex}
            onHoverIndexChange={setHoverIndex}
            series={[
              {
                label: '磁盘',
                color: '#fbbf24',
                values: stats.map((s) => s.stats.dp ?? 0),
              },
            ]}
            format={(v) => `${v.toFixed(1)}%`}
          />
        </ChartCard>

        {/* Disk IO */}
        {hasDiskIo && (
          <ChartCard
            title={effectiveMax ? `磁盘 IO (Max 1m · ${bucket})` : `磁盘 IO (${bucket})`}
            loading={statsLoading}
          >
            <TimeSeriesChart
              min={0}
              timestamps={timestamps}
              hoverIndex={hoverIndex}
              onHoverIndexChange={setHoverIndex}
              series={[
                {
                  label: '读取',
                  color: '#34d399',
                  values: stats.map((s) => diskIoRates(s.stats, effectiveMax).readBps ?? 0),
                },
                {
                  label: '写入',
                  color: '#f97316',
                  values: stats.map((s) => diskIoRates(s.stats, effectiveMax).writeBps ?? 0),
                },
              ]}
              format={(v) => formatBytesPerSec(v)}
            />
          </ChartCard>
        )}

        {/* Network B/s */}
        <ChartCard
          title={effectiveMax ? `网络 B/s (Max 1m · ${bucket})` : `网络 B/s (${bucket})`}
          loading={statsLoading}
        >
          <TimeSeriesChart
            min={0}
            timestamps={timestamps}
            hoverIndex={hoverIndex}
            onHoverIndexChange={setHoverIndex}
            series={[
              {
                label: '接收 ↓',
                color: '#34d399',
                values: stats.map((s) => networkRates(s.stats, effectiveMax).recvBps ?? 0),
              },
              {
                label: '发送 ↑',
                color: '#38bdf8',
                values: stats.map((s) => networkRates(s.stats, effectiveMax).sentBps ?? 0),
              },
            ]}
            format={(v) => formatBytesPerSec(v)}
          />
        </ChartCard>

        {/* Battery % (conditional) */}
        {hasBattery && (
          <ChartCard title={`电池电量 % (${bucket})`} loading={statsLoading}>
            <TimeSeriesChart
              min={0}
              max={100}
              timestamps={timestamps}
              hoverIndex={hoverIndex}
              onHoverIndexChange={setHoverIndex}
              series={[
                {
                  label: '电量',
                  color: '#22c55e',
                  values: stats.map((s) => batteryPercent(s.stats.bat) ?? null),
                },
              ]}
              format={(v) => `${v.toFixed(0)}%`}
            />
          </ChartCard>
        )}
      </section>

      {/* Per-interface traffic table (`ni`) */}
      {interfaces.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-300">
            网卡明细 ({interfaces.length})
          </h2>
          <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50">
            <table className="w-full text-xs">
              <thead className="bg-zinc-100 text-left text-[11px] text-zinc-600 dark:bg-zinc-900/60 dark:text-zinc-500">
                <tr>
                  <th className="px-3 py-2">接口</th>
                  <th className="px-3 py-2">统计策略</th>
                  <th className="px-3 py-2">当前下载</th>
                  <th className="px-3 py-2">当前上传</th>
                  <th className="px-3 py-2">累计下载 (计数器)</th>
                  <th className="px-3 py-2">累计上传 (计数器)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {interfaces.map(([iface, [sentBps, recvBps, sentTot, recvTot]]) => {
                  const included = shouldIncludeInterface(iface, systemMeta?.iface)
                  return (
                    <tr
                      key={iface}
                      className={clsx(
                        'hover:bg-zinc-50 dark:hover:bg-zinc-900/40',
                        !included && 'opacity-55',
                      )}
                    >
                      <td className="px-3 py-2 font-mono font-medium text-zinc-800 dark:text-zinc-200">
                        {iface}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={clsx(
                            'rounded px-1.5 py-0.5 text-[10px]',
                            included
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-zinc-200/80 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
                          )}
                        >
                          {included ? '计入流量' : '已过滤'}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-emerald-600 dark:text-emerald-400">
                        {isUp ? formatBytesPerSec(recvBps) : '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-sky-600 dark:text-sky-400">
                        {isUp ? formatBytesPerSec(sentBps) : '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-zinc-700 dark:text-zinc-300">
                        {formatBytes(recvTot)}
                      </td>
                      <td className="px-3 py-2 font-mono text-zinc-700 dark:text-zinc-300">
                        {formatBytes(sentTot)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Host systemd_services & network_monitors summaries */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-800 dark:text-zinc-300">
              <Cog size={14} />
              Systemd 服务 ({services.length})
              {failedServices.length > 0 && (
                <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] text-red-700 dark:text-red-300">
                  {failedServices.length} 异常
                </span>
              )}
            </h2>
            <Link
              to="/services"
              className="text-xs text-emerald-600 hover:underline dark:text-emerald-400"
            >
              全部服务 →
            </Link>
          </div>
          {servicesLoading ? (
            <div className="text-xs text-zinc-500">加载中…</div>
          ) : services.length === 0 ? (
            <div className="text-xs text-zinc-500">暂无 systemd 服务上报</div>
          ) : (
            <div className="divide-y divide-zinc-200 text-xs dark:divide-zinc-800">
              {[...services]
                .sort((a, b) => {
                  const af = normalizeServiceState(a.state) === 'failed' ? 0 : 1
                  const bf = normalizeServiceState(b.state) === 'failed' ? 0 : 1
                  return af - bf || a.name.localeCompare(b.name)
                })
                .slice(0, 8)
                .map((svc) => {
                  const st = normalizeServiceState(svc.state)
                  return (
                    <div
                      key={svc.id}
                      className="flex items-center justify-between gap-2 py-1.5"
                    >
                      <div className="min-w-0 truncate font-mono text-zinc-800 dark:text-zinc-200">
                        {svc.name}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[11px] text-zinc-500">
                          {formatBytes(svc.memory)}
                        </span>
                        <span
                          className={clsx(
                            'rounded px-1.5 py-0.5 text-[10px]',
                            st === 'active'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : st === 'failed'
                                ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
                          )}
                        >
                          {st}/{normalizeServiceSub(svc.sub)}
                        </span>
                      </div>
                    </div>
                  )
                })}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-800 dark:text-zinc-300">
              <Globe size={14} />
              网络探测 ({monitors.length})
            </h2>
            <Link
              to="/network"
              className="text-xs text-emerald-600 hover:underline dark:text-emerald-400"
            >
              全部探测 →
            </Link>
          </div>
          {monitors.length === 0 ? (
            <div className="text-xs text-zinc-500">该主机未配置网络探测任务</div>
          ) : (
            <div className="divide-y divide-zinc-200 text-xs dark:divide-zinc-800">
              {monitors.map((mon) => (
                <div
                  key={mon.id}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                      {mon.name || mon.target}
                    </div>
                    <div className="truncate font-mono text-[10px] text-zinc-500">
                      {(mon.protocol ?? 'tcp').toUpperCase()} {mon.target}
                      {mon.port && mon.port > 0 ? `:${mon.port}` : ''}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono">
                    <div className="text-zinc-800 dark:text-zinc-200">
                      {formatLatency(usToMs(mon.res ?? mon.resAvg1h))}
                    </div>
                    <div
                      className={clsx(
                        'text-[10px]',
                        (mon.loss1h ?? 0) > 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-zinc-500',
                      )}
                    >
                      丢包 {(mon.loss1h ?? 0).toFixed(1)}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Containers */}
      <section>
        <h2 className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-300">
          容器 ({containers.length})
        </h2>
        {containersLoading ? (
          <div className="text-sm text-zinc-500">加载中…</div>
        ) : containers.length === 0 ? (
          <div className="rounded-md border border-zinc-200 p-4 text-sm text-zinc-500 dark:border-zinc-800">
            该主机暂无容器数据
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
            <table className="w-full text-sm">
              <thead className="bg-zinc-100 text-left text-xs text-zinc-600 dark:bg-zinc-900/60 dark:text-zinc-500">
                <tr>
                  <th className="px-3 py-2">名称</th>
                  <th className="px-3 py-2">状态</th>
                  <th className="px-3 py-2">CPU</th>
                  <th className="px-3 py-2">内存</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {containers.map((c) => (
                  <tr key={c.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/40">
                    <td className="px-3 py-2 font-mono text-zinc-800 dark:text-zinc-200">
                      {c.name}
                    </td>
                    <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400">
                      {c.status ?? '—'}
                    </td>
                    <td className="px-3 py-2 font-mono text-zinc-800 dark:text-zinc-300">
                      {formatPercent(c.cpu)}
                    </td>
                    <td className="px-3 py-2 font-mono text-zinc-800 dark:text-zinc-300">
                      {formatBytes(c.memory)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function TrafficSummaryCard({
  label,
  totals,
  loading,
  complete,
}: {
  label: string
  totals: { recvBytes: number; sentBytes: number }
  loading: boolean
  complete: boolean
}) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="text-xs text-zinc-500">
        {label}
        {!loading && !complete && (
          <span className="ml-1 text-amber-600 dark:text-amber-400">（部分数据）</span>
        )}
      </div>
      <div className="mt-1 font-mono text-lg text-zinc-900 dark:text-zinc-100">
        {loading ? '加载中…' : formatBytes(totals.recvBytes + totals.sentBytes)}
      </div>
      <div className="mt-1 flex gap-4 font-mono text-xs text-zinc-500">
        <span>↓ {loading ? '—' : formatBytes(totals.recvBytes)}</span>
        <span>↑ {loading ? '—' : formatBytes(totals.sentBytes)}</span>
      </div>
    </div>
  )
}

function BackLink() {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-1 text-xs text-zinc-500 transition hover:text-zinc-800 dark:hover:text-zinc-200"
    >
      <ArrowLeft size={12} />
      返回
    </Link>
  )
}

function StatCard({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub?: string
}) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="mt-1 font-mono text-base text-zinc-900 dark:text-zinc-100">
        {value}
      </div>
      {sub && <div className="mt-0.5 font-mono text-[10px] text-zinc-500">{sub}</div>}
    </div>
  )
}

function ChartCard({
  title,
  loading,
  extra,
  children,
}: {
  title: string
  loading: boolean
  extra?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-zinc-800 dark:text-zinc-300">
          {title}
        </h3>
        <div className="flex items-center gap-2">
          {extra}
          {loading && <span className="text-[10px] text-zinc-500">加载中…</span>}
        </div>
      </div>
      {children}
    </div>
  )
}
