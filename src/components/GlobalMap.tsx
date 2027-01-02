import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { ChevronDown, ChevronUp, Globe, X } from 'lucide-react'
import { useLocalStorage } from '../hooks/useLocalStorage'
import type { SystemMetaEntry } from '../lib/meta'
import type { StatsPayload } from '../lib/metrics'
import type { System } from '../lib/types'
import {
  aggregateRegions,
  type RegionHealth,
  type RegionSummary,
} from '../lib/worldMap'
import {
  WORLD_COUNTRIES,
  WORLD_MAP_HEIGHT,
  WORLD_MAP_WIDTH,
} from '../lib/worldMapData'
import StatusDot from './StatusDot'

interface Props {
  systems: readonly System[]
  meta: ReadonlyMap<string, SystemMetaEntry>
  latestStats: ReadonlyMap<string, StatsPayload>
  selectedRegion: string | null
  onSelectRegion: (code: string | null) => void
}

function countryFillClasses(
  health: RegionHealth,
  active: boolean,
  hovered: boolean,
): string {
  if (health === 'down') {
    return clsx(
      'stroke-red-500 dark:stroke-red-400',
      active
        ? 'fill-red-500/70 dark:fill-red-500/60'
        : hovered
          ? 'fill-red-500/60 dark:fill-red-500/50'
          : 'fill-red-500/40 dark:fill-red-500/35',
    )
  }
  if (health === 'degraded') {
    return clsx(
      'stroke-amber-500 dark:stroke-amber-400',
      active
        ? 'fill-amber-500/70 dark:fill-amber-500/60'
        : hovered
          ? 'fill-amber-500/60 dark:fill-amber-500/50'
          : 'fill-amber-500/40 dark:fill-amber-500/35',
    )
  }
  return clsx(
    'stroke-emerald-500 dark:stroke-emerald-400',
    active
      ? 'fill-emerald-500/70 dark:fill-emerald-400/60'
      : hovered
        ? 'fill-emerald-500/60 dark:fill-emerald-400/50'
        : 'fill-emerald-500/40 dark:fill-emerald-500/35',
  )
}

function pinColors(health: RegionHealth): {
  core: string
  ring: string
  dot: string
} {
  if (health === 'down') {
    return {
      core: 'fill-red-500 dark:fill-red-400',
      ring: 'fill-red-500/75 dark:fill-red-400/75',
      dot: 'bg-red-500',
    }
  }
  if (health === 'degraded') {
    return {
      core: 'fill-amber-500 dark:fill-amber-400',
      ring: 'fill-amber-500/75 dark:fill-amber-400/75',
      dot: 'bg-amber-500',
    }
  }
  return {
    core: 'fill-emerald-500 dark:fill-emerald-400',
    ring: 'fill-emerald-500/75 dark:fill-emerald-400/75',
    dot: 'bg-emerald-500',
  }
}

function glowFilterId(health: RegionHealth): string {
  if (health === 'down') return 'url(#global-map-glow-down)'
  if (health === 'degraded') return 'url(#global-map-glow-warn)'
  return 'url(#global-map-glow-up)'
}

export default function GlobalMap({
  systems,
  meta,
  latestStats,
  selectedRegion,
  onSelectRegion,
}: Props) {
  const [expanded, setExpanded] = useLocalStorage<boolean>(
    'beszel-ui:map-expanded',
    true,
  )
  const [hoveredCode, setHoveredCode] = useState<string | null>(null)

  const regions = useMemo(
    () => aggregateRegions(systems, meta, latestStats),
    [systems, meta, latestStats],
  )

  const sortedRegions = useMemo(
    () =>
      [...regions.values()].sort(
        (a, b) =>
          b.hosts.length - a.hosts.length || a.code.localeCompare(b.code),
      ),
    [regions],
  )

  const selectedSummary = selectedRegion
    ? regions.get(selectedRegion) ?? null
    : null

  const hoveredSummary = hoveredCode ? regions.get(hoveredCode) ?? null : null

  const handleToggleRegion = (code: string) => {
    onSelectRegion(selectedRegion === code ? null : code)
  }

  return (
    <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200">
            <Globe size={14} className="text-emerald-500" />
            <span>全球节点分布</span>
            <span className="text-zinc-400 dark:text-zinc-600">·</span>
            <span className="font-normal text-zinc-500 dark:text-zinc-400">
              {regions.size > 0
                ? `已点亮 ${regions.size} 个地区`
                : '暂未配置地区标记'}
            </span>
          </div>

          {selectedSummary && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <span>{selectedSummary.flag}</span>
              <span>{selectedSummary.name}</span>
              <span className="font-mono text-[10px] opacity-80">
                ({selectedSummary.hosts.length})
              </span>
              <button
                type="button"
                onClick={() => onSelectRegion(null)}
                className="ml-0.5 inline-flex items-center gap-0.5 rounded-full px-1 py-0.5 text-[10px] text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-200"
                title="清除地区筛选"
              >
                <X size={11} />
                <span>清除地区筛选</span>
              </button>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          {expanded ? (
            <>
              <ChevronUp size={12} />
              <span>收起</span>
            </>
          ) : (
            <>
              <ChevronDown size={12} />
              <span>展开地图</span>
            </>
          )}
        </button>
      </div>

      {/* Collapsible map body */}
      {expanded && (
        <div className="border-t border-zinc-200/80 dark:border-zinc-800/80">
          <div
            className="relative overflow-hidden bg-zinc-50/70 px-2 py-2 dark:bg-zinc-950/60"
            onMouseLeave={() => setHoveredCode(null)}
          >
            <svg
              viewBox={`0 0 ${WORLD_MAP_WIDTH} ${WORLD_MAP_HEIGHT}`}
              role="img"
              aria-label={`全球节点分布地图，已点亮 ${regions.size} 个地区`}
              className="mx-auto block h-auto max-h-[340px] w-full select-none"
            >
              <defs>
                <pattern
                  id="global-map-dots"
                  width="18"
                  height="18"
                  patternUnits="userSpaceOnUse"
                >
                  <circle
                    cx="1.5"
                    cy="1.5"
                    r="0.8"
                    className="fill-zinc-300/60 dark:fill-zinc-800/70"
                  />
                </pattern>
                <filter
                  id="global-map-glow-up"
                  x="-25%"
                  y="-25%"
                  width="150%"
                  height="150%"
                >
                  <feDropShadow
                    dx="0"
                    dy="0"
                    stdDeviation="2.5"
                    floodColor="#10b981"
                    floodOpacity="0.45"
                  />
                </filter>
                <filter
                  id="global-map-glow-warn"
                  x="-25%"
                  y="-25%"
                  width="150%"
                  height="150%"
                >
                  <feDropShadow
                    dx="0"
                    dy="0"
                    stdDeviation="2.5"
                    floodColor="#f59e0b"
                    floodOpacity="0.5"
                  />
                </filter>
                <filter
                  id="global-map-glow-down"
                  x="-25%"
                  y="-25%"
                  width="150%"
                  height="150%"
                >
                  <feDropShadow
                    dx="0"
                    dy="0"
                    stdDeviation="2.5"
                    floodColor="#ef4444"
                    floodOpacity="0.55"
                  />
                </filter>
              </defs>

              {/* Subtle dot-grid ocean backdrop */}
              <rect
                x="0"
                y="0"
                width={WORLD_MAP_WIDTH}
                height={WORLD_MAP_HEIGHT}
                fill="url(#global-map-dots)"
              />

              {/* Base & lit country silhouettes */}
              <g>
                {WORLD_COUNTRIES.map((country) => {
                  const summary = regions.get(country.code)
                  if (!summary) {
                    return (
                      <path
                        key={country.code}
                        d={country.d}
                        strokeWidth={0.55}
                        className="fill-zinc-200/95 stroke-white transition-colors duration-150 dark:fill-zinc-800/85 dark:stroke-zinc-950"
                      />
                    )
                  }

                  const isActive = selectedRegion === country.code
                  const isHovered = hoveredCode === country.code

                  return (
                    <path
                      key={country.code}
                      d={country.d}
                      role="button"
                      tabIndex={0}
                      aria-label={`${summary.name}：${summary.hosts.length} 台主机`}
                      aria-pressed={isActive}
                      strokeWidth={isActive ? 1.35 : isHovered ? 1.15 : 0.9}
                      filter={
                        isActive || isHovered
                          ? glowFilterId(summary.health)
                          : undefined
                      }
                      className={clsx(
                        'cursor-pointer outline-none transition-colors duration-150',
                        countryFillClasses(
                          summary.health,
                          isActive,
                          isHovered,
                        ),
                      )}
                      onMouseEnter={() => setHoveredCode(country.code)}
                      onFocus={() => setHoveredCode(country.code)}
                      onBlur={() =>
                        setHoveredCode((cur) =>
                          cur === country.code ? null : cur,
                        )
                      }
                      onClick={() => handleToggleRegion(country.code)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          handleToggleRegion(country.code)
                        }
                      }}
                    />
                  )
                })}
              </g>

              {/* Animated pulse pins for all lit regions (also covers city-states like HK/SG) */}
              <g>
                {sortedRegions.map((summary) => {
                  if (!summary.pin) return null
                  const [x, y] = summary.pin
                  const colors = pinColors(summary.health)
                  const isActive = selectedRegion === summary.code
                  const isHovered = hoveredCode === summary.code

                  return (
                    <g
                      key={`pin-${summary.code}`}
                      transform={`translate(${x}, ${y})`}
                      role="button"
                      tabIndex={0}
                      aria-label={`${summary.name} 节点标记，${summary.hosts.length} 台主机`}
                      aria-pressed={isActive}
                      className="cursor-pointer outline-none"
                      onMouseEnter={() => setHoveredCode(summary.code)}
                      onFocus={() => setHoveredCode(summary.code)}
                      onBlur={() =>
                        setHoveredCode((cur) =>
                          cur === summary.code ? null : cur,
                        )
                      }
                      onClick={() => handleToggleRegion(summary.code)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          handleToggleRegion(summary.code)
                        }
                      }}
                    >
                      {/* Generous invisible hit area for small islands / city-states */}
                      <circle r={12} fill="transparent" />
                      {/* Animated pulse halo */}
                      <circle
                        r={4.2}
                        className={clsx('map-pin-pulse', colors.ring)}
                      />
                      {/* Active selection ring */}
                      {isActive && (
                        <circle
                          r={8.5}
                          fill="none"
                          strokeWidth={1.4}
                          className="stroke-emerald-600 dark:stroke-emerald-300"
                        />
                      )}
                      {/* Soft static glow halo */}
                      <circle
                        r={isHovered || isActive ? 6.2 : 5}
                        className={colors.core}
                        opacity={0.28}
                      />
                      {/* Crisp center pin dot */}
                      <circle
                        r={isHovered || isActive ? 3.8 : 3}
                        filter={glowFilterId(summary.health)}
                        strokeWidth={1.1}
                        className={clsx(
                          colors.core,
                          'stroke-white dark:stroke-zinc-950',
                        )}
                      />
                    </g>
                  )
                })}
              </g>
            </svg>

            {/* Floating tooltip */}
            {hoveredSummary && hoveredSummary.pin && (
              <RegionTooltip
                region={hoveredSummary}
                isSelected={selectedRegion === hoveredSummary.code}
              />
            )}
          </div>

          {/* Interactive region chips + legend */}
          {sortedRegions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 px-3.5 py-2 dark:border-zinc-800/80">
              <div className="flex flex-wrap items-center gap-1.5">
                {sortedRegions.map((r) => {
                  const isActive = selectedRegion === r.code
                  const colors = pinColors(r.health)
                  return (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => handleToggleRegion(r.code)}
                      onMouseEnter={() => setHoveredCode(r.code)}
                      onMouseLeave={() =>
                        setHoveredCode((cur) => (cur === r.code ? null : cur))
                      }
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] transition',
                        isActive
                          ? 'border-emerald-500/60 bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300'
                          : 'border-zinc-200 bg-zinc-50/80 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800',
                      )}
                    >
                      <span
                        className={clsx('h-1.5 w-1.5 rounded-full', colors.dot)}
                      />
                      <span>{r.flag}</span>
                      <span>{r.name}</span>
                      <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                        {r.hosts.length}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="flex items-center gap-3 text-[10px] text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  全部在线
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  部分异常
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                  离线
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function RegionTooltip({
  region,
  isSelected,
}: {
  region: RegionSummary
  isSelected: boolean
}) {
  if (!region.pin) return null
  const [x, y] = region.pin
  const leftPct = (x / WORLD_MAP_WIDTH) * 100
  const topPct = (y / WORLD_MAP_HEIGHT) * 100

  // Keep tooltip comfortably within horizontal & vertical card bounds
  const horizontalTransform =
    leftPct > 68 ? '-92%' : leftPct < 32 ? '-8%' : '-50%'
  const showBelow = topPct < 38
  const verticalTransform = showBelow ? '14px' : 'calc(-100% - 14px)'

  const visibleHosts = region.hosts.slice(0, 6)
  const hiddenCount = region.hosts.length - visibleHosts.length

  return (
    <div
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        transform: `translate(${horizontalTransform}, ${verticalTransform})`,
      }}
      className="pointer-events-none absolute z-20 w-64 rounded-lg border border-zinc-200/90 bg-white/95 p-2.5 text-xs shadow-lg backdrop-blur-sm dark:border-zinc-700/90 dark:bg-zinc-900/95"
    >
      <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 pb-1.5 dark:border-zinc-800">
        <div className="flex items-center gap-1.5 font-medium text-zinc-900 dark:text-zinc-100">
          <span className="text-sm leading-none">{region.flag}</span>
          <span>{region.name}</span>
        </div>
        <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
          {region.upCount}/{region.hosts.length} 在线
        </span>
      </div>

      <ul className="mt-1.5 space-y-1">
        {visibleHosts.map((h) => {
          const isUp = h.system.status === 'up'
          const isPaused = h.system.status === 'paused'
          const label = h.alias || h.system.name
          return (
            <li
              key={h.system.id}
              className="flex items-center justify-between gap-2 text-[11px]"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <StatusDot status={h.system.status} />
                <span className="truncate text-zinc-800 dark:text-zinc-200">
                  {label}
                </span>
              </span>
              {isUp ? (
                <span className="shrink-0 font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                  CPU {h.cpu !== undefined ? `${h.cpu.toFixed(0)}%` : '—'} ·
                  MEM {h.mem !== undefined ? `${h.mem.toFixed(0)}%` : '—'}
                </span>
              ) : (
                <span
                  className={clsx(
                    'shrink-0 text-[10px] font-medium',
                    isPaused
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400',
                  )}
                >
                  {isPaused ? '暂停' : '离线'}
                </span>
              )}
            </li>
          )
        })}
      </ul>

      {hiddenCount > 0 && (
        <div className="mt-1 text-[10px] text-zinc-500">
          +{hiddenCount} 台更多主机
        </div>
      )}

      <div className="mt-1.5 border-t border-zinc-200/70 pt-1 text-[10px] text-zinc-400 dark:border-zinc-800 dark:text-zinc-500">
        {isSelected ? '再次点击取消地区筛选' : '点击筛选该地区主机'}
      </div>
    </div>
  )
}
