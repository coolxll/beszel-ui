import { Link } from 'react-router'
import clsx from 'clsx'
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Battery,
  Cpu,
  HardDrive,
  MemoryStick,
  ShieldAlert,
  Thermometer,
} from 'lucide-react'
import type { System, SystemDetails } from '../lib/types'
import {
  batteryPercent,
  diskMetrics,
  networkRates,
  type StatsPayload,
} from '../lib/metrics'
import {
  formatBytes,
  formatBytesPerSec,
  formatMemorySummary,
  formatPercent,
  formatRelativeOffline,
  formatUptime,
} from '../lib/format'
import { resolveSystemSpecs } from '../lib/fleet'
import { daysUntilExpiry, flagFromMeta, type SystemMetaEntry } from '../lib/meta'
import type { PeriodTraffic } from '../hooks/useNetworkTraffic'
import StatusDot from './StatusDot'
import Sparkline from './Sparkline'
import QuotaBar from './QuotaBar'

interface Props {
  system: System
  details?: SystemDetails
  stats?: StatsPayload
  cpuTrail?: number[]
  meta?: SystemMetaEntry
  traffic?: PeriodTraffic
}

export default function ServerCard({
  system,
  details,
  stats,
  cpuTrail,
  meta,
  traffic,
}: Props) {
  const info = system.info ?? {}
  const isUp = system.status === 'up'
  const isPaused = system.status === 'paused'
  const specs = resolveSystemSpecs(system, details, stats, meta)
  const flag = flagFromMeta(system, details, meta)
  const disk = diskMetrics(info, stats)
  const network = networkRates(stats)

  const expDays = daysUntilExpiry(meta?.expiresAt)
  const failedSvcs = isUp && info.sv && info.sv[1] > 0 ? info.sv[1] : 0
  const secUpdates = isUp && info.pu && info.pu[1] > 0 ? info.pu[1] : 0
  const tempC = isUp ? (info.dt ?? info.tmax) : undefined
  const batPct = isUp ? batteryPercent(info.bat ?? stats?.bat) : undefined
  const load1m = isUp ? (stats?.la?.[0] ?? info.la?.[0]) : undefined

  const diskSummary =
    disk.usedBytes !== undefined && disk.totalBytes !== undefined
      ? `${formatBytes(disk.usedBytes)} / ${formatBytes(disk.totalBytes)}${disk.percent !== undefined ? ` (${disk.percent.toFixed(0)}%)` : ''}`
      : formatPercent(disk.percent)

  const hasAnomalies =
    failedSvcs > 0 ||
    secUpdates > 0 ||
    (tempC !== undefined && tempC > 0) ||
    batPct !== undefined

  return (
    <Link
      to={`/servers/${system.id}`}
      className={clsx(
        'group flex flex-col rounded-lg border p-4 transition hover:shadow-md',
        !isUp && !isPaused
          ? 'border-red-300/80 bg-red-50/40 hover:border-red-400 dark:border-red-900/60 dark:bg-red-950/15 dark:hover:border-red-700'
          : isPaused
            ? 'border-amber-300/80 bg-amber-50/30 hover:border-amber-400 dark:border-amber-900/60 dark:bg-amber-950/15 dark:hover:border-amber-700'
            : 'border-zinc-200 bg-white hover:border-emerald-600/50 dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:bg-zinc-900',
      )}
    >
      {/* Header */}
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <StatusDot status={system.status} />
            {flag && (
              <span className="text-sm" aria-label="country flag">
                {flag}
              </span>
            )}
            <h3 className="truncate text-sm font-semibold text-zinc-900 group-hover:text-emerald-600 dark:text-zinc-100 dark:group-hover:text-emerald-300">
              {system.name}
              {meta?.alias && (
                <span className="ml-1 text-xs font-normal text-zinc-500">
                  ({meta.alias})
                </span>
              )}
            </h3>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-zinc-500">
            {specs.hostname} ·{' '}
            {isUp ? (
              <>up {formatUptime(info.u)}</>
            ) : (
              <span
                className={
                  isPaused
                    ? 'font-medium text-amber-600 dark:text-amber-400'
                    : 'font-medium text-red-600 dark:text-red-400'
                }
              >
                {isPaused ? '已暂停' : formatRelativeOffline(system.updated)}
              </span>
            )}
          </p>
        </div>
        <span
          className={clsx(
            'shrink-0 rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wide',
            !isUp && !isPaused
              ? 'border-red-300 bg-red-100/70 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300'
              : isPaused
                ? 'border-amber-300 bg-amber-100/70 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
                : 'border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400',
          )}
        >
          {system.status}
        </span>
      </div>

      {/* OS badge + hardware pill + custom tags + expiry countdown */}
      <div className="mb-2.5 flex flex-wrap items-center gap-1">
        <span
          className="inline-flex items-center gap-1 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300"
          title={specs.osLabel}
        >
          <span>{specs.osEmoji}</span>
          <span className="max-w-[110px] truncate">{specs.osShort}</span>
        </span>
        {specs.hardwarePill && (
          <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300">
            {specs.hardwarePill}
          </span>
        )}
        {meta?.tags?.map((tag) => (
          <span
            key={tag}
            className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300"
          >
            {tag}
          </span>
        ))}
        {expDays !== null && (
          <span
            className={clsx(
              'rounded px-1.5 py-0.5 font-mono text-[10px]',
              expDays < 7
                ? 'bg-red-500/15 font-medium text-red-700 dark:text-red-300'
                : expDays < 30
                  ? 'bg-amber-500/15 font-medium text-amber-700 dark:text-amber-300'
                  : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
            )}
            title={`到期日: ${meta?.expiresAt}`}
          >
            {expDays < 0 ? '已过期' : `剩 ${expDays}d`}
          </span>
        )}
      </div>

      {/* Anomaly & telemetry micro-badges */}
      {hasAnomalies && (
        <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
          {failedSvcs > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-300">
              <AlertTriangle size={10} />
              {failedSvcs} 服务异常
            </span>
          )}
          {secUpdates > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
              <ShieldAlert size={10} />
              {secUpdates} 安全更新
            </span>
          )}
          {tempC !== undefined && tempC > 0 && (
            <span
              className={clsx(
                'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px]',
                tempC >= 85
                  ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                  : tempC >= 75
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
              )}
            >
              <Thermometer size={10} />
              {Math.round(tempC)}°C
            </span>
          )}
          {batPct !== undefined && (
            <span
              className={clsx(
                'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px]',
                batPct < 15
                  ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                  : batPct < 30
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
              )}
            >
              <Battery size={10} />
              {Math.round(batPct)}%
            </span>
          )}
        </div>
      )}

      {/* CPU Sparkline (online only) */}
      {isUp && cpuTrail && cpuTrail.length >= 2 && (
        <div className="mb-2.5 -mx-1">
          <Sparkline
            values={cpuTrail}
            width={220}
            height={28}
            min={0}
            max={100}
            stroke="#10b981"
            fill="rgba(16, 185, 129, 0.12)"
          />
        </div>
      )}

      {/* Metrics — strictly dimmed with '—' and 0% bar when offline */}
      <div className={clsx('space-y-2', !isUp && 'opacity-55')}>
        <MetricRow
          icon={<Cpu size={12} />}
          label="CPU"
          value={isUp ? formatPercent(stats?.cpu ?? info.cpu) : '—'}
          percent={isUp ? (stats?.cpu ?? info.cpu) : 0}
          tone="emerald"
        />
        <MetricRow
          icon={<MemoryStick size={12} />}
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
          percent={isUp ? specs.memPercent : 0}
          tone="sky"
        />
        <MetricRow
          icon={<HardDrive size={12} />}
          label="磁盘"
          value={isUp ? diskSummary : '—'}
          percent={isUp ? disk.percent : 0}
          tone="amber"
        />
      </div>

      {/* Load 1m + realtime network */}
      <div
        className={clsx(
          'mt-3 flex items-center justify-between border-t border-zinc-200 pt-2 text-[11px] text-zinc-600 dark:border-zinc-800 dark:text-zinc-400',
          !isUp && 'opacity-55',
        )}
      >
        <span className="font-mono text-[10px] text-zinc-500">
          Load {load1m !== undefined ? load1m.toFixed(2) : '—'}
        </span>
        <div className="flex items-center gap-2.5 font-mono">
          <span className="inline-flex items-center gap-0.5">
            <ArrowDown size={11} className="text-emerald-500" />
            {isUp ? formatBytesPerSec(network.recvBps) : '—'}
          </span>
          <span className="inline-flex items-center gap-0.5">
            <ArrowUp size={11} className="text-sky-500" />
            {isUp ? formatBytesPerSec(network.sentBps) : '—'}
          </span>
        </div>
      </div>

      {/* Today & Billing-cycle traffic + optional VPS quota progress bar */}
      {traffic && (
        <div className="mt-2 space-y-1.5 border-t border-zinc-200/80 pt-2 dark:border-zinc-800/80">
          <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500">
            <span>
              今日{' '}
              <span className="font-mono text-zinc-700 dark:text-zinc-300">
                ↓{formatBytes(traffic.today.recvBytes, 0)} ↑
                {formatBytes(traffic.today.sentBytes, 0)}
              </span>
            </span>
            <span>
              周期{' '}
              <span className="font-mono text-zinc-700 dark:text-zinc-300">
                ↓{formatBytes(traffic.cycle.recvBytes, 0)} ↑
                {formatBytes(traffic.cycle.sentBytes, 0)}
              </span>
            </span>
          </div>
          {meta?.quotaGb !== undefined && (
            <QuotaBar
              totals={traffic.cycle}
              quotaGb={meta.quotaGb}
              quotaMode={meta.quotaMode}
              resetDay={traffic.resetDay}
            />
          )}
        </div>
      )}
    </Link>
  )
}

function MetricRow({
  icon,
  label,
  value,
  percent,
  tone,
}: {
  icon: React.ReactNode
  label: string
  value: string
  percent?: number
  tone: 'emerald' | 'sky' | 'amber'
}) {
  const bar =
    tone === 'emerald'
      ? 'bg-emerald-500'
      : tone === 'sky'
        ? 'bg-sky-500'
        : 'bg-amber-500'
  return (
    <div>
      <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex shrink-0 items-center gap-1 text-zinc-600 dark:text-zinc-400">
          {icon}
          {label}
        </span>
        <span className="truncate font-mono text-zinc-800 dark:text-zinc-300">
          {value}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
        <div
          className={`h-full ${bar} transition-all`}
          style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }}
        />
      </div>
    </div>
  )
}
