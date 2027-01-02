import { Link } from 'react-router'
import clsx from 'clsx'
import { AlertTriangle, ShieldAlert } from 'lucide-react'
import type { System, SystemDetails } from '../lib/types'
import { diskMetrics, networkRates, type StatsPayload } from '../lib/metrics'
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
import QuotaBar from './QuotaBar'

interface Props {
  systems: System[]
  details: Map<string, SystemDetails>
  latestStats: Map<string, StatsPayload>
  meta: Map<string, SystemMetaEntry>
  traffic: Map<string, PeriodTraffic>
}

export default function ServerTable({
  systems,
  details,
  latestStats,
  meta,
  traffic,
}: Props) {
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50">
      <table className="w-full min-w-[920px] text-xs">
        <thead className="bg-zinc-100 text-left text-[11px] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
          <tr>
            <th className="px-3 py-2">主机</th>
            <th className="px-3 py-2">系统 / 规格</th>
            <th className="px-3 py-2">运行 / 状态</th>
            <th className="px-3 py-2">Load</th>
            <th className="px-3 py-2">CPU</th>
            <th className="px-3 py-2">内存</th>
            <th className="px-3 py-2">磁盘</th>
            <th className="px-3 py-2">实时网速 ↓/↑</th>
            <th className="px-3 py-2">周期流量 / 配额</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {systems.map((sys) => {
            const isUp = sys.status === 'up'
            const isPaused = sys.status === 'paused'
            const info = sys.info ?? {}
            const det = details.get(sys.id)
            const st = latestStats.get(sys.id)
            const m = meta.get(sys.id)
            const tr = traffic.get(sys.id)
            const specs = resolveSystemSpecs(sys, det, st, m)
            const flag = flagFromMeta(sys, det, m)
            const disk = diskMetrics(info, st)
            const net = networkRates(st)
            const expDays = daysUntilExpiry(m?.expiresAt)
            const failedSvcs = isUp && info.sv && info.sv[1] > 0 ? info.sv[1] : 0
            const secUpdates = isUp && info.pu && info.pu[1] > 0 ? info.pu[1] : 0
            const load1m = isUp ? (st?.la?.[0] ?? info.la?.[0]) : undefined
            const cpuPct = isUp ? (st?.cpu ?? info.cpu) : undefined

            return (
              <tr
                key={sys.id}
                className={clsx(
                  'transition',
                  !isUp && !isPaused
                    ? 'bg-red-50/40 hover:bg-red-50/70 dark:bg-red-950/15 dark:hover:bg-red-950/25'
                    : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/70',
                )}
              >
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <StatusDot status={sys.status} />
                    {flag && <span>{flag}</span>}
                    <Link
                      to={`/servers/${sys.id}`}
                      className="font-semibold text-zinc-900 hover:text-emerald-600 dark:text-zinc-100 dark:hover:text-emerald-400"
                    >
                      {sys.name}
                    </Link>
                    {m?.alias && (
                      <span className="text-[11px] text-zinc-500">({m.alias})</span>
                    )}
                    {failedSvcs > 0 && (
                      <span
                        className="inline-flex items-center gap-0.5 rounded bg-red-500/15 px-1 py-0.5 text-[10px] text-red-700 dark:text-red-300"
                        title={`${failedSvcs} 个 systemd 服务异常`}
                      >
                        <AlertTriangle size={10} />
                        {failedSvcs}
                      </span>
                    )}
                    {secUpdates > 0 && (
                      <span
                        className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1 py-0.5 text-[10px] text-amber-700 dark:text-amber-300"
                        title={`${secUpdates} 个安全更新`}
                      >
                        <ShieldAlert size={10} />
                        {secUpdates}
                      </span>
                    )}
                    {expDays !== null && expDays < 30 && (
                      <span
                        className={clsx(
                          'rounded px-1 py-0.5 font-mono text-[10px]',
                          expDays < 7
                            ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                        )}
                      >
                        {expDays < 0 ? '过期' : `${expDays}d`}
                      </span>
                    )}
                  </div>
                  {m?.tags && m.tags.length > 0 && (
                    <div className="mt-0.5 flex flex-wrap gap-1 pl-4">
                      {m.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-emerald-500/10 px-1 py-0 text-[10px] text-emerald-700 dark:text-emerald-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400">
                  <div className="flex items-center gap-1">
                    <span>{specs.osEmoji}</span>
                    <span className="max-w-[110px] truncate" title={specs.osLabel}>
                      {specs.osShort}
                    </span>
                  </div>
                  {specs.hardwarePill && (
                    <div className="font-mono text-[10px] text-zinc-500">
                      {specs.hardwarePill}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2 font-mono">
                  {isUp ? (
                    <span className="text-zinc-700 dark:text-zinc-300">
                      {formatUptime(info.u)}
                    </span>
                  ) : (
                    <span
                      className={
                        isPaused
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                      }
                    >
                      {isPaused ? '已暂停' : formatRelativeOffline(sys.updated)}
                    </span>
                  )}
                </td>
                <td className={clsx('px-3 py-2 font-mono', !isUp && 'opacity-50')}>
                  {load1m !== undefined ? load1m.toFixed(2) : '—'}
                </td>
                <td className={clsx('px-3 py-2', !isUp && 'opacity-50')}>
                  <CompactBar
                    label={isUp ? formatPercent(cpuPct) : '—'}
                    percent={isUp ? cpuPct : 0}
                    color="bg-emerald-500"
                  />
                </td>
                <td className={clsx('px-3 py-2', !isUp && 'opacity-50')}>
                  <CompactBar
                    label={
                      isUp
                        ? formatMemorySummary(
                            specs.memUsedBytes,
                            specs.memTotalBytes,
                            specs.memPercent,
                          )
                        : '—'
                    }
                    percent={isUp ? specs.memPercent : 0}
                    color="bg-sky-500"
                  />
                </td>
                <td className={clsx('px-3 py-2', !isUp && 'opacity-50')}>
                  <CompactBar
                    label={
                      isUp
                        ? disk.usedBytes !== undefined && disk.totalBytes !== undefined
                          ? `${formatBytes(disk.usedBytes, 0)}/${formatBytes(disk.totalBytes, 0)}`
                          : formatPercent(disk.percent)
                        : '—'
                    }
                    percent={isUp ? disk.percent : 0}
                    color="bg-amber-500"
                  />
                </td>
                <td className={clsx('px-3 py-2 font-mono', !isUp && 'opacity-50')}>
                  {isUp ? (
                    <div className="space-y-0.5 whitespace-nowrap">
                      <div className="text-emerald-600 dark:text-emerald-400">
                        ↓ {formatBytesPerSec(net.recvBps)}
                      </div>
                      <div className="text-sky-600 dark:text-sky-400">
                        ↑ {formatBytesPerSec(net.sentBps)}
                      </div>
                    </div>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="px-3 py-2">
                  {tr ? (
                    m?.quotaGb !== undefined ? (
                      <QuotaBar
                        totals={tr.cycle}
                        quotaGb={m.quotaGb}
                        quotaMode={m.quotaMode}
                        resetDay={tr.resetDay}
                        compact
                      />
                    ) : (
                      <div className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                        ↓{formatBytes(tr.cycle.recvBytes, 0)} ↑
                        {formatBytes(tr.cycle.sentBytes, 0)}
                      </div>
                    )
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function CompactBar({
  label,
  percent,
  color,
}: {
  label: string
  percent?: number
  color: string
}) {
  return (
    <div className="min-w-[76px]">
      <div className="truncate font-mono text-[11px] text-zinc-800 dark:text-zinc-200">
        {label}
      </div>
      <div className="mt-0.5 h-1 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
        <div
          className={clsx('h-full transition-all', color)}
          style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }}
        />
      </div>
    </div>
  )
}
