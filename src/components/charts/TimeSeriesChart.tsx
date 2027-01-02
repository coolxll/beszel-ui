import { useMemo, useRef, useState } from 'react'
import { formatShortTime } from '../../lib/format'

export interface ChartSeries {
  label: string
  color: string
  values: (number | null | undefined)[]
  /** Optional subtle area fill (used in stacked mode or single-line highlights). */
  fillOpacity?: number
}

export interface ChartMarker {
  index: number
  color?: string
  label?: string
}

export interface ThresholdLine {
  value: number
  color?: string
  label?: string
}

interface Props {
  series: ChartSeries[]
  timestamps?: number[]
  height?: number
  min?: number
  max?: number
  /** Controlled shared crosshair index across sibling charts. */
  hoverIndex?: number | null
  onHoverIndexChange?: (index: number | null) => void
  /** Render series as stacked area (e.g. CPU breakdown: user/sys/iowait/steal). */
  stacked?: boolean
  /** Vertical event markers (e.g. packet-loss intervals on network charts). */
  markers?: ChartMarker[]
  /** Optional horizontal warning threshold line (e.g. steal = 5%). */
  thresholdLine?: ThresholdLine
  /** PeakCut note shown when Y-axis is capped. */
  peakCutNote?: string
  /** Formatter applied to values; defaults to toFixed(1). */
  format?: (v: number) => string
}

/**
 * Multi-series SVG line / stacked-area chart with synchronized crosshair,
 * interactive tooltip, vertical event markers, and PeakCut clamping.
 */
export default function TimeSeriesChart({
  series,
  timestamps,
  height = 180,
  min,
  max,
  hoverIndex,
  onHoverIndexChange,
  stacked = false,
  markers,
  thresholdLine,
  peakCutNote,
  format,
}: Props) {
  const width = 800
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [localHover, setLocalHover] = useState<number | null>(null)

  const activeIndex = hoverIndex !== undefined ? hoverIndex : localHover
  const setHover = (idx: number | null) => {
    if (onHoverIndexChange) onHoverIndexChange(idx)
    else setLocalHover(idx)
  }

  const maxLen = useMemo(
    () => Math.max(0, ...series.map((s) => s.values.length)),
    [series],
  )

  const finiteValues = useMemo(() => {
    if (stacked && maxLen > 0) {
      const totals: number[] = []
      for (let i = 0; i < maxLen; i++) {
        let sum = 0
        let has = false
        for (const s of series) {
          const v = s.values[i]
          if (typeof v === 'number' && Number.isFinite(v)) {
            sum += v
            has = true
          }
        }
        if (has) totals.push(sum)
      }
      return totals
    }
    const vals: number[] = []
    for (const s of series) {
      for (const v of s.values) {
        if (typeof v === 'number' && Number.isFinite(v)) vals.push(v)
      }
    }
    return vals
  }, [series, stacked, maxLen])

  // Precompute stacked cumulative bands before any early return (Rules of Hooks).
  const stackedPolygons = useMemo(() => {
    if (!stacked || maxLen === 0) return null
    const cum: number[][] = []
    for (let sIdx = 0; sIdx < series.length; sIdx++) {
      const prev = sIdx > 0 ? cum[sIdx - 1] : null
      const row: number[] = []
      for (let i = 0; i < maxLen; i++) {
        const raw = series[sIdx].values[i]
        const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0
        row.push((prev ? prev[i] : 0) + v)
      }
      cum.push(row)
    }
    return cum
  }, [stacked, series, maxLen])

  if (finiteValues.length === 0 || maxLen === 0) {
    return (
      <div
        className="flex items-center justify-center rounded border border-zinc-200 bg-zinc-100 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/30"
        style={{ height }}
      >
        暂无数据
      </div>
    )
  }

  const rawMin = Math.min(...finiteValues)
  const rawMax = Math.max(...finiteValues)
  const lo = min !== undefined ? min : Math.min(0, rawMin)
  const hi = max !== undefined ? max : rawMax === lo ? lo + 1 : rawMax
  const span = hi - lo || 1
  const step = maxLen > 1 ? width / (maxLen - 1) : width

  const xOf = (i: number) => (maxLen > 1 ? i * step : width / 2)
  const yOf = (v: number) => {
    const clamped = Math.min(hi, Math.max(lo, v))
    return height - ((clamped - lo) / span) * height
  }

  const clampedHover =
    activeIndex !== null && activeIndex >= 0 && activeIndex < maxLen
      ? activeIndex
      : null

  const onMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || maxLen === 0) return
    const relX = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
    const idx =
      maxLen > 1 ? Math.round((relX / rect.width) * (maxLen - 1)) : 0
    setHover(idx)
  }

  const fmt = (v: number | null | undefined) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—'
    return format ? format(v) : v.toFixed(1)
  }

  const hoverTimestamp =
    clampedHover !== null && timestamps ? timestamps[clampedHover] : undefined
  const hoverMarker =
    clampedHover !== null && markers
      ? markers.find((m) => m.index === clampedHover)
      : undefined
  const hoverPctX =
    clampedHover !== null && maxLen > 1
      ? (clampedHover / (maxLen - 1)) * 100
      : 50

  return (
    <div className="relative select-none">
      {/* Hover tooltip */}
      {clampedHover !== null && (
        <div
          className="pointer-events-none absolute top-1 z-20 min-w-[140px] rounded-md border border-zinc-200 bg-white/95 px-2.5 py-1.5 text-[11px] shadow-md backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/95"
          style={
            hoverPctX > 62
              ? { right: `${Math.max(2, 100 - hoverPctX + 2)}%` }
              : { left: `${Math.min(72, hoverPctX + 2)}%` }
          }
        >
          {hoverTimestamp !== undefined && (
            <div className="mb-1 border-b border-zinc-200 pb-0.5 font-mono text-[10px] text-zinc-500 dark:border-zinc-800">
              {formatShortTime(hoverTimestamp)}
            </div>
          )}
          <div className="space-y-0.5">
            {series.map((s) => {
              const v = s.values[clampedHover]
              return (
                <div key={s.label} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300">
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    {s.label}
                  </span>
                  <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                    {fmt(v)}
                  </span>
                </div>
              )
            })}
            {hoverMarker?.label && (
              <div className="mt-0.5 border-t border-zinc-200 pt-0.5 font-mono text-[10px] text-red-600 dark:border-zinc-800 dark:text-red-400">
                {hoverMarker.label}
              </div>
            )}
          </div>
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="block w-full cursor-crosshair"
        style={{ height }}
        onMouseMove={onMouseMove}
        onMouseLeave={() => setHover(null)}
      >
        {/* horizontal gridlines */}
        {[0.25, 0.5, 0.75].map((r) => (
          <line
            key={r}
            x1={0}
            x2={width}
            y1={height * r}
            y2={height * r}
            className="stroke-zinc-200 dark:stroke-zinc-800"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {/* vertical markers (e.g. packet loss) */}
        {markers?.map((m, idx) => {
          if (m.index < 0 || m.index >= maxLen) return null
          const x = xOf(m.index)
          return (
            <line
              key={`${m.index}-${idx}`}
              x1={x}
              x2={x}
              y1={0}
              y2={height}
              stroke={m.color ?? 'rgba(239, 68, 68, 0.65)'}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          )
        })}

        {/* optional horizontal threshold line */}
        {thresholdLine && thresholdLine.value >= lo && thresholdLine.value <= hi && (
          <line
            x1={0}
            x2={width}
            y1={yOf(thresholdLine.value)}
            y2={yOf(thresholdLine.value)}
            stroke={thresholdLine.color ?? '#f59e0b'}
            strokeWidth={1}
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* series paths */}
        {stacked && stackedPolygons
          ? series.map((s, sIdx) => {
              const top = stackedPolygons[sIdx]
              const bottom = sIdx > 0 ? stackedPolygons[sIdx - 1] : null
              const topPts = top.map((v, i) => `${xOf(i)},${yOf(v)}`)
              const bottomPts = [...top]
                .map((_, i) => `${xOf(i)},${bottom ? yOf(bottom[i]) : height}`)
                .reverse()
              const areaD = `M${topPts[0]} ${topPts.slice(1).map((p) => `L${p}`).join(' ')} L${bottomPts.join(' L')} Z`
              const lineD = topPts
                .map((p, i) => `${i === 0 ? 'M' : 'L'}${p}`)
                .join(' ')
              return (
                <g key={s.label}>
                  <path
                    d={areaD}
                    fill={s.color}
                    fillOpacity={s.fillOpacity ?? 0.25}
                    stroke="none"
                  />
                  <path
                    d={lineD}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={1.25}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              )
            })
          : series.map((s) => {
              const segments: string[] = []
              let started = false
              for (let i = 0; i < s.values.length; i++) {
                const v = s.values[i]
                if (typeof v !== 'number' || !Number.isFinite(v)) {
                  started = false
                  continue
                }
                segments.push(`${started ? 'L' : 'M'}${xOf(i)},${yOf(v)}`)
                started = true
              }
              if (segments.length === 0) return null
              return (
                <path
                  key={s.label}
                  d={segments.join(' ')}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={1.6}
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}

        {/* active crosshair */}
        {clampedHover !== null && (
          <g>
            <line
              x1={xOf(clampedHover)}
              x2={xOf(clampedHover)}
              y1={0}
              y2={height}
              className="stroke-zinc-400 dark:stroke-zinc-500"
              strokeWidth={1}
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
            {series.map((s, sIdx) => {
              const v = stacked && stackedPolygons
                ? stackedPolygons[sIdx]?.[clampedHover]
                : s.values[clampedHover]
              if (typeof v !== 'number' || !Number.isFinite(v)) return null
              return (
                <circle
                  key={s.label}
                  cx={xOf(clampedHover)}
                  cy={yOf(v)}
                  r={3.5}
                  fill={s.color}
                  stroke="#ffffff"
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}
          </g>
        )}
      </svg>

      {/* Legend & range footer */}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
        {series.map((s) => {
          const val =
            clampedHover !== null
              ? s.values[clampedHover]
              : [...s.values].reverse().find((v) => typeof v === 'number' && Number.isFinite(v))
          return (
            <span key={s.label} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              {s.label}
              <span className="font-mono text-zinc-800 dark:text-zinc-200">
                {fmt(val)}
              </span>
            </span>
          )
        })}
        {peakCutNote && (
          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-300">
            {peakCutNote}
          </span>
        )}
        <span className="ml-auto font-mono text-[10px] text-zinc-500">
          {fmt(lo)} – {fmt(hi)}
        </span>
      </div>
    </div>
  )
}
