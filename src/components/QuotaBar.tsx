import clsx from 'clsx'
import { formatBytes } from '../lib/format'
import { GIB, quotaUsageBytes, type NetworkTotals } from '../lib/metrics'
import type { QuotaMode } from '../lib/meta'

interface Props {
  totals: NetworkTotals
  quotaGb: number
  quotaMode?: QuotaMode
  resetDay?: number
  compact?: boolean
}

const MODE_LABEL: Record<QuotaMode, string> = {
  both: '双向',
  out: '出站',
  in: '入站',
}

export default function QuotaBar({
  totals,
  quotaGb,
  quotaMode = 'both',
  resetDay = 1,
  compact = false,
}: Props) {
  const usedBytes = quotaUsageBytes(totals, quotaMode)
  const quotaBytes = quotaGb * GIB
  const pct = quotaBytes > 0 ? (usedBytes / quotaBytes) * 100 : 0
  const barWidth = Math.min(100, Math.max(0, pct))
  const barColor =
    pct >= 95 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'
  const textColor =
    pct >= 95
      ? 'text-red-600 dark:text-red-400'
      : pct >= 80
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-zinc-600 dark:text-zinc-400'

  if (compact) {
    return (
      <div className="min-w-[120px]">
        <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
          <span className={textColor}>
            {formatBytes(usedBytes, 0)} / {quotaGb}G
          </span>
          <span className={textColor}>{pct.toFixed(0)}%</span>
        </div>
        <div className="mt-0.5 h-1 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
          <div className={clsx('h-full transition-all', barColor)} style={{ width: `${barWidth}%` }} />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className="text-zinc-500">
          配额 ({MODE_LABEL[quotaMode]} · 每月{resetDay}日)
        </span>
        <span className={clsx('font-mono', textColor)}>
          {formatBytes(usedBytes)} / {quotaGb} GB ({pct.toFixed(1)}%)
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
        <div className={clsx('h-full transition-all', barColor)} style={{ width: `${barWidth}%` }} />
      </div>
    </div>
  )
}
