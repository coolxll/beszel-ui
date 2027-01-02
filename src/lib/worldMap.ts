/**
 * Country-code normalization, localized region labels, and host-to-region
 * aggregation for the Nezha-style GlobalMap component.
 */

import {
  countryCodeToFlag,
  normalizeCountryCode,
  type SystemMetaEntry,
} from './meta.ts'
import type { StatsPayload } from './metrics.ts'
import type { System } from './types.ts'
import { COUNTRY_PINS } from './worldMapData.ts'

export { normalizeCountryCode }

export type RegionHealth = 'up' | 'degraded' | 'down'

export interface RegionHostEntry {
  system: System
  alias?: string
  cpu?: number
  mem?: number
}

export interface RegionSummary {
  /** Lowercase ISO 3166-1 alpha-2 code (e.g. "us", "cn", "jp", "hk", "sg"). */
  code: string
  /** Flag emoji (e.g. "🇺🇸"). */
  flag: string
  /** Localized Chinese region name. */
  name: string
  /** Pre-projected [x, y] coordinate on the 1000x480 Natural Earth map. */
  pin: readonly [number, number] | null
  hosts: RegionHostEntry[]
  upCount: number
  downCount: number
  pausedCount: number
  health: RegionHealth
}

const REGION_ZH_NAMES: Readonly<Record<string, string>> = {
  cn: '中国',
  hk: '中国香港',
  tw: '中国台湾',
  mo: '中国澳门',
  jp: '日本',
  kr: '韩国',
  sg: '新加坡',
  us: '美国',
  ca: '加拿大',
  mx: '墨西哥',
  br: '巴西',
  ar: '阿根廷',
  cl: '智利',
  co: '哥伦比亚',
  gb: '英国',
  ie: '爱尔兰',
  fr: '法国',
  de: '德国',
  nl: '荷兰',
  be: '比利时',
  lu: '卢森堡',
  ch: '瑞士',
  at: '奥地利',
  it: '意大利',
  es: '西班牙',
  pt: '葡萄牙',
  se: '瑞典',
  no: '挪威',
  fi: '芬兰',
  dk: '丹麦',
  is: '冰岛',
  pl: '波兰',
  cz: '捷克',
  sk: '斯洛伐克',
  hu: '匈牙利',
  ro: '罗马尼亚',
  bg: '保加利亚',
  gr: '希腊',
  ua: '乌克兰',
  ru: '俄罗斯',
  tr: '土耳其',
  il: '以色列',
  ae: '阿联酋',
  sa: '沙特阿拉伯',
  in: '印度',
  th: '泰国',
  vn: '越南',
  my: '马来西亚',
  id: '印度尼西亚',
  ph: '菲律宾',
  au: '澳大利亚',
  nz: '新西兰',
  za: '南非',
  lt: '立陶宛',
  lv: '拉脱维亚',
  ee: '爱沙尼亚',
  mt: '马耳他',
  cy: '塞浦路斯',
}

let cachedDisplayNames: Intl.DisplayNames | null | undefined

function getZhDisplayNames(): Intl.DisplayNames | null {
  if (cachedDisplayNames !== undefined) return cachedDisplayNames
  try {
    cachedDisplayNames = new Intl.DisplayNames(['zh-CN'], { type: 'region' })
  } catch {
    cachedDisplayNames = null
  }
  return cachedDisplayNames
}

/** Human-friendly Chinese region name for a lowercase ISO alpha-2 code. */
export function countryDisplayName(code: string): string {
  const lower = code.toLowerCase()
  const curated = REGION_ZH_NAMES[lower]
  if (curated) return curated
  const dn = getZhDisplayNames()
  if (dn) {
    try {
      const resolved = dn.of(lower.toUpperCase())
      if (resolved) return resolved
    } catch {
      // Fall through to uppercase code.
    }
  }
  return lower.toUpperCase()
}

/**
 * Group systems by their normalized `meta.flag` country code and compute
 * per-region online/offline counts, health state, and sorted host summaries.
 */
export function aggregateRegions(
  systems: readonly System[],
  meta: ReadonlyMap<string, SystemMetaEntry>,
  latestStats: ReadonlyMap<string, StatsPayload>,
): Map<string, RegionSummary> {
  const map = new Map<string, RegionSummary>()

  for (const s of systems) {
    const m = meta.get(s.id)
    const code = normalizeCountryCode(m?.flag)
    if (!code) continue

    let region = map.get(code)
    if (!region) {
      region = {
        code,
        flag: countryCodeToFlag(code) ?? '🌐',
        name: countryDisplayName(code),
        pin: COUNTRY_PINS[code] ?? null,
        hosts: [],
        upCount: 0,
        downCount: 0,
        pausedCount: 0,
        health: 'up',
      }
      map.set(code, region)
    }

    const st = latestStats.get(s.id)
    const isUp = s.status === 'up'
    const isPaused = s.status === 'paused'

    if (isUp) region.upCount++
    else if (isPaused) region.pausedCount++
    else region.downCount++

    region.hosts.push({
      system: s,
      alias: m?.alias,
      cpu: isUp ? (st?.cpu ?? s.info?.cpu) : undefined,
      mem: isUp ? (st?.mp ?? s.info?.mp) : undefined,
    })
  }

  const statusRank = (status: string) =>
    status === 'up' ? 2 : status === 'paused' ? 1 : 0

  for (const region of map.values()) {
    region.hosts.sort((a, b) => {
      const sr = statusRank(a.system.status) - statusRank(b.system.status)
      if (sr !== 0) return sr
      return a.system.name.localeCompare(b.system.name)
    })

    if (region.downCount > 0 && region.upCount === 0) {
      region.health = 'down'
    } else if (region.downCount > 0 || region.pausedCount > 0) {
      region.health = 'degraded'
    } else {
      region.health = 'up'
    }
  }

  return map
}
