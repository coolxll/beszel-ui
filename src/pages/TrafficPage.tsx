import { useMemo } from 'react'
import { Link } from 'react-router'
import { useNetworkTraffic } from '../hooks/useNetworkTraffic'
import { useSystems } from '../hooks/SystemsContext'
import { formatBytes } from '../lib/format'
import { flagFromMeta } from '../lib/meta'
import type { NetworkTotals } from '../lib/metrics'
import QuotaBar from '../components/QuotaBar'
import StatusDot from '../components/StatusDot'

export default function TrafficPage() {
  const { systems, details, meta, loading: systemsLoading } = useSystems()
  const { traffic, loading, error } = useNetworkTraffic(systems, meta)

  const totals = useMemo(() => {
    const today = { sentBytes: 0, recvBytes: 0 }
    const cycle = { sentBytes: 0, recvBytes: 0 }
    let todayComplete = systems.length > 0 && traffic.size === systems.length
    let cycleComplete = systems.length > 0 && traffic.size === systems.length
    for (const value of traffic.values()) {
      today.sentBytes += value.today.sentBytes
      today.recvBytes += value.today.recvBytes
      cycle.sentBytes += value.cycle.sentBytes
      cycle.recvBytes += value.cycle.recvBytes
      todayComplete &&= value.todayComplete
      cycleComplete &&= value.cycleComplete
    }
    return { today, cycle, todayComplete, cycleComplete }
  }, [systems.length, traffic])

  if (systemsLoading) return <div className="text-sm text-zinc-500">加载中…</div>

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold">累计流量</h1>
        <p className="text-xs text-zinc-500">
          按非重叠时间粒度（480m → 120m → 20m → 1m）独立累加 Beszel agent 网卡计数器，默认排除虚拟网卡（docker/veth/tailscale/tun 等），支持自定义计费周期与单向/双向配额。
        </p>
      </header>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TotalCard
          label="全主机今日总流量"
          totals={totals.today}
          complete={totals.todayComplete}
        />
        <TotalCard
          label="全主机当前周期总流量"
          totals={totals.cycle}
          complete={totals.cycleComplete}
        />
      </section>

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-zinc-100 text-left text-xs text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
            <tr>
              <th className="px-3 py-2">主机</th>
              <th className="px-3 py-2">网卡 / 周期</th>
              <th className="px-3 py-2">今日下载</th>
              <th className="px-3 py-2">今日上传</th>
              <th className="px-3 py-2">周期下载</th>
              <th className="px-3 py-2">周期上传</th>
              <th className="px-3 py-2">VPS 配额</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {systems.map((system) => {
              const value = traffic.get(system.id)
              const m = meta.get(system.id)
              const det = details.get(system.id)
              const flag = flagFromMeta(system, det, m)
              const ifaceLabel = m?.iface
                ? Array.isArray(m.iface)
                  ? m.iface.join(', ')
                  : m.iface
                : '物理网卡 (自动)'

              return (
                <tr
                  key={system.id}
                  className="hover:bg-zinc-50 dark:hover:bg-zinc-900/70"
                >
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <StatusDot status={system.status} />
                      {flag && <span>{flag}</span>}
                      <Link
                        className="font-medium hover:text-emerald-600"
                        to={`/servers/${system.id}`}
                      >
                        {system.name}
                      </Link>
                      {m?.alias && (
                        <span className="text-xs text-zinc-500">({m.alias})</span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs text-zinc-500">
                    <div className="font-mono text-zinc-700 dark:text-zinc-300">
                      {ifaceLabel}
                    </div>
                    <div className="text-[10px]">
                      每月 {value?.resetDay ?? m?.resetDay ?? 1} 日重置
                    </div>
                  </td>
                  <TrafficCell
                    value={value?.today.recvBytes}
                    loading={loading}
                    complete={value?.todayComplete}
                  />
                  <TrafficCell
                    value={value?.today.sentBytes}
                    loading={loading}
                    complete={value?.todayComplete}
                  />
                  <TrafficCell
                    value={value?.cycle.recvBytes}
                    loading={loading}
                    complete={value?.cycleComplete}
                  />
                  <TrafficCell
                    value={value?.cycle.sentBytes}
                    loading={loading}
                    complete={value?.cycleComplete}
                  />
                  <td className="min-w-[180px] px-3 py-2">
                    {m?.quotaGb !== undefined && value ? (
                      <QuotaBar
                        totals={value.cycle}
                        quotaGb={m.quotaGb}
                        quotaMode={m.quotaMode}
                        resetDay={value.resetDay}
                      />
                    ) : (
                      <span className="text-xs text-zinc-400">未配置</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-zinc-500">
        自然日与账单周期按浏览器本地时区计算；通过 <code>VITE_SYSTEM_META</code>{' '}
        可为每台主机配置 <code>iface</code>、<code>quotaGb</code>、<code>resetDay</code>（1–28）与{' '}
        <code>quotaMode</code>（<code>both</code> / <code>out</code> / <code>in</code>）。
      </p>
    </div>
  )
}

function TotalCard({
  label,
  totals,
  complete,
}: {
  label: string
  totals: NetworkTotals
  complete: boolean
}) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="text-xs text-zinc-500">
        {label}
        {!complete && (
          <span className="ml-1 text-amber-600 dark:text-amber-400">（部分数据）</span>
        )}
      </div>
      <div className="mt-1 font-mono text-xl">
        {formatBytes(totals.recvBytes + totals.sentBytes)}
      </div>
      <div className="mt-2 flex gap-4 text-xs text-zinc-500">
        <span>↓ {formatBytes(totals.recvBytes)}</span>
        <span>↑ {formatBytes(totals.sentBytes)}</span>
      </div>
    </div>
  )
}

function TrafficCell({
  value,
  loading,
  complete,
}: {
  value?: number
  loading: boolean
  complete?: boolean
}) {
  return (
    <td className="px-3 py-2 font-mono text-zinc-700 dark:text-zinc-300">
      {value === undefined && loading ? '加载中…' : formatBytes(value)}
      {value !== undefined && complete === false && (
        <span className="ml-1 font-sans text-[10px] text-amber-600 dark:text-amber-400">
          部分
        </span>
      )}
    </td>
  )
}
