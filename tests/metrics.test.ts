import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  billingCycleRange,
  buffCachePercent,
  computeJitter,
  computePeakCutCap,
  isAlertTriggered,
  isVirtualInterface,
  maxMemoryPercent,
  memoryMetrics,
  monitorStatAvgMs,
  monitorStatLossPct,
  networkTotalsBetween,
  normalizeServiceState,
  normalizeServiceSub,
  parseCertInfo,
  quotaUsageBytes,
  recordTime,
  shouldIncludeInterface,
  stitchNonOverlappingStats,
  usToMs,
} from '../src/lib/metrics.ts'
import { osMeta } from '../src/lib/fleet.ts'
import { formatTime } from '../src/lib/format.ts'
import {
  countryCodeToFlag,
  daysUntilExpiry,
  parseSystemMeta,
  resolveSystemMeta,
} from '../src/lib/meta.ts'
import {
  aggregateRegions,
  countryDisplayName,
  normalizeCountryCode,
} from '../src/lib/worldMap.ts'
import { COUNTRY_PINS, WORLD_COUNTRIES } from '../src/lib/worldMapData.ts'
import type { System, SystemStat } from '../src/lib/types.ts'

const GIB = 1024 ** 3

function makeStat(
  created: string,
  type: string,
  ni: Record<string, [number, number, number, number]>,
): SystemStat {
  return {
    id: `${type}-${created}`,
    collectionId: 'ss',
    collectionName: 'system_stats',
    created,
    updated: created,
    system: 'sys1',
    type,
    stats: { ni },
  }
}

describe('interface filtering', () => {
  it('excludes virtual interfaces by default and keeps physical ones', () => {
    for (const v of [
      'lo',
      'docker0',
      'veth8a3f1c',
      'br-123456',
      'tailscale0',
      'wg0',
      'tun0',
      'tap0',
      'virbr0',
      'cni0',
      'flannel.1',
      'cali1234',
      'podman0',
    ]) {
      assert.equal(isVirtualInterface(v), true, `expected ${v} to be virtual`)
      assert.equal(shouldIncludeInterface(v), false)
    }

    for (const p of ['eth0', 'eth3', 'eno3', 'ens18', 'enp2s0', 'wlan0']) {
      assert.equal(isVirtualInterface(p), false, `expected ${p} to be physical`)
      assert.equal(shouldIncludeInterface(p), true)
    }
  })

  it('respects explicit per-host iface override (single, csv, or array)', () => {
    assert.equal(shouldIncludeInterface('eno3', 'eno3'), true)
    assert.equal(shouldIncludeInterface('eth0', 'eno3'), false)
    assert.equal(shouldIncludeInterface('tailscale0', 'tailscale0'), true)
    assert.equal(shouldIncludeInterface('eth2', ['eth2', 'eth3']), true)
    assert.equal(shouldIncludeInterface('eth3', 'eth2, eth3'), true)
    assert.equal(shouldIncludeInterface('eth0', 'eth2, eth3'), false)
  })
})

describe('non-overlapping bucket stitching & traffic calculation', () => {
  it('never interleaves different bucket types and avoids false counter-reset spikes', () => {
    // Simulate mixed 480m + 10m + 1m rows where 10m has slightly lower rollup value at overlap
    const rows: SystemStat[] = [
      makeStat('2027-01-01 00:00:00Z', '480m', {
        eth0: [0, 0, 100 * GIB, 200 * GIB],
        docker0: [0, 0, 50 * GIB, 50 * GIB],
      }),
      makeStat('2027-01-01 08:00:00Z', '480m', {
        eth0: [0, 0, 102 * GIB, 205 * GIB],
        docker0: [0, 0, 55 * GIB, 55 * GIB],
      }),
      // Interleaved older 10m row with lower counter that used to trigger false reset!
      makeStat('2027-01-01 07:50:00Z', '10m', {
        eth0: [0, 0, 101.9 * GIB, 204.8 * GIB],
      }),
      // Newer 10m row strictly after last 480m, with tiny rollup dip (101.99 < 102)
      makeStat('2027-01-01 08:10:00Z', '10m', {
        eth0: [0, 0, 101.99 * GIB, 205.5 * GIB],
      }),
      // Subsequent 10m row continuing upward
      makeStat('2027-01-01 08:20:00Z', '10m', {
        eth0: [0, 0, 102.99 * GIB, 206.5 * GIB],
      }),
      // Tail 1m row after last 10m
      makeStat('2027-01-01 08:21:00Z', '1m', {
        eth0: [0, 0, 103.49 * GIB, 207.0 * GIB],
      }),
    ]

    const stitched = stitchNonOverlappingStats(rows)
    // The interleaved 07:50 10m row must be dropped
    assert.equal(stitched.length, 5)
    assert.deepEqual(
      stitched.map((r) => r.type),
      ['480m', '480m', '10m', '10m', '1m'],
    )

    const totals = networkTotalsBetween(
      rows,
      Date.parse('2027-01-01T00:00:00Z'),
      Date.parse('2027-01-01T09:00:00Z'),
    )
    // Expected eth0 sent: (102-100) + 0 (tiny cross-bucket dip) + (102.99-101.99) + (103.49-102.99) = 3.5 GiB
    // Expected eth0 recv: (205-200) + (205.5-205) + (206.5-205.5) + (207-206.5) = 7.0 GiB
    // docker0 must be excluded!
    assert.ok(Math.abs(totals.sentBytes / GIB - 3.5) < 0.01)
    assert.ok(Math.abs(totals.recvBytes / GIB - 7.0) < 0.01)
  })

  it('handles genuine counter reset within the same bucket', () => {
    const rows: SystemStat[] = [
      makeStat('2027-01-01 00:00:00Z', '20m', { eth0: [0, 0, 50 * GIB, 80 * GIB] }),
      makeStat('2027-01-01 00:20:00Z', '20m', { eth0: [0, 0, 52 * GIB, 83 * GIB] }),
      // Reboot reset! Counter starts fresh at 1 GiB / 2 GiB
      makeStat('2027-01-01 00:40:00Z', '20m', { eth0: [0, 0, 1 * GIB, 2 * GIB] }),
    ]
    const totals = networkTotalsBetween(
      rows,
      Date.parse('2027-01-01T00:00:00Z'),
      Date.parse('2027-01-01T01:00:00Z'),
    )
    assert.equal(totals.sentBytes, 3 * GIB)
    assert.equal(totals.recvBytes, 5 * GIB)
  })
})

describe('billing cycle & quota modes', () => {
  it('computes billing cycle start for resetDay before and after current day', () => {
    const before = billingCycleRange(new Date(2027, 4, 10, 12, 0, 0), 19)
    assert.equal(before.startMs, new Date(2027, 3, 19, 0, 0, 0).getTime())
    assert.equal(before.nextResetMs, new Date(2027, 4, 19, 0, 0, 0).getTime())

    const onOrAfter = billingCycleRange(new Date(2027, 4, 19, 8, 0, 0), 19)
    assert.equal(onOrAfter.startMs, new Date(2027, 4, 19, 0, 0, 0).getTime())
    assert.equal(onOrAfter.nextResetMs, new Date(2027, 5, 19, 0, 0, 0).getTime())
  })

  it('computes quota usage for both / out / in modes', () => {
    const totals = { sentBytes: 120, recvBytes: 300 }
    assert.equal(quotaUsageBytes(totals, 'both'), 420)
    assert.equal(quotaUsageBytes(totals, 'out'), 120)
    assert.equal(quotaUsageBytes(totals, 'in'), 300)
  })
})

describe('network monitor units, Jitter, PeakCut & TLS CertInfo', () => {
  it('converts Beszel 0.21 microseconds to ms and computes bucket avg & loss', () => {
    assert.equal(usToMs(136_600), 136.6)
    assert.equal(usToMs(-1), undefined)

    const avg = monitorStatAvgMs({
      id: '1',
      collectionId: 'nm',
      collectionName: 'network_monitor_stats',
      created: 1798861180468,
      res_sum: 252_000,
      success_count: 2,
      total_count: 4,
    })
    assert.equal(avg, 126)
    assert.equal(
      monitorStatLossPct({
        id: '1',
        collectionId: 'nm',
        collectionName: 'network_monitor_stats',
        created: 1798861180468,
        success_count: 3,
        total_count: 4,
      }),
      25,
    )
    assert.equal(recordTime(1798861180468), 1798861180468)
  })

  it('computes jitter and PeakCut cap correctly', () => {
    const jitter = computeJitter([10, 14, 12, 16])
    assert.ok(jitter !== null && Math.abs(jitter - (4 + 2 + 4) / 3) < 1e-6)

    const samples = [
      20, 21, 19, 22, 20, 21, 20, 23, 19, 21,
      20, 22, 21, 20, 19, 21, 22, 20, 21, 450,
    ]
    const pc = computePeakCutCap(samples)
    assert.ok(pc.cap !== undefined && pc.cap < 60, `expected cap < 60, got ${pc.cap}`)
    assert.equal(pc.clippedCount, 1)
    assert.equal(pc.maxRaw, 450)
  })

  it('parses Beszel 0.21 numeric Unix-ms certInfo.expires and ISO strings', () => {
    const nowMs = Date.parse('2027-01-02T00:00:00Z')
    const numericCert = parseCertInfo(
      { expires: nowMs + 10 * 86_400_000, issuer: 'YE1' },
      nowMs,
    )
    assert.equal(numericCert?.issuer, 'YE1')
    assert.equal(numericCert?.daysLeft, 10)

    const isoCert = parseCertInfo(
      JSON.stringify({ notAfter: '2027-01-07T00:00:00Z', issuer: 'LE' }),
      nowMs,
    )
    assert.equal(isoCert?.issuer, 'LE')
    assert.equal(isoCert?.daysLeft, 5)
  })
})

describe('VITE_SYSTEM_META & VITE_SYSTEM_FLAGS compatibility', () => {
  it('merges VITE_SYSTEM_META over legacy VITE_SYSTEM_FLAGS case-insensitively', () => {
    const map = parseSystemMeta(
      JSON.stringify({
        'VPS-JP-01': {
          group: 'VPS',
          alias: 'Tokyo',
          quotaGb: 1000,
          resetDay: 19,
          quotaMode: 'out',
          tags: ['IIJ'],
          expiresAt: '2027-02-01',
        },
      }),
      JSON.stringify({ 'vps-jp-01': 'jp', 'edge-gw': 'us' }),
    )

    const jp = resolveSystemMeta({ name: 'vps-jp-01', host: '10.0.0.1' }, null, map)
    assert.equal(jp.group, 'VPS')
    assert.equal(jp.flag, 'jp')
    assert.equal(jp.resetDay, 19)
    assert.equal(jp.quotaMode, 'out')
    assert.equal(countryCodeToFlag(jp.flag), '🇯🇵')

    const gw = resolveSystemMeta({ name: 'other', host: 'edge-gw' }, null, map)
    assert.equal(gw.flag, 'us')

    const days = daysUntilExpiry('2027-01-12', Date.parse('2027-01-02T00:00:00Z'))
    assert.ok(days !== null && days >= 10 && days <= 11)
  })
})

describe('Beszel 0.21.2 wire schemas (mem tuple/bytes, systemd enums, alerts, os)', () => {
  it('computes maxMemoryPercent and buffCachePercent from Beszel 0.21.2 byte fields & tuple', () => {
    // Exact live Beszel 0.21.2 120m row payload
    const live120m = {
      m: 0.95,
      mm: 0.53,
      mp: 55.0,
      memm: 572_829_696,
      mem: [1_014_943_744, 558_228_411, 518_949_307, 0] as [number, number, number, number],
    }
    const maxPct = maxMemoryPercent(live120m)
    assert.ok(maxPct !== undefined && Math.abs(maxPct - (572_829_696 / 1_014_943_744) * 100) < 0.01)

    const bcPct = buffCachePercent(live120m)
    assert.ok(bcPct !== null && Math.abs(bcPct - (518_949_307 / 1_014_943_744) * 100) < 0.01)

    const mmOnly = maxMemoryPercent({ m: 16, mm: 10.4, mp: 52 })
    assert.ok(mmOnly !== undefined && Math.abs(mmOnly - 65) < 0.01)

    const mem = memoryMetrics({}, null, live120m)
    assert.equal(mem.totalBytes, 1_014_943_744)
    assert.equal(mem.usedBytes, 558_228_411)
    assert.equal(mem.buffCacheBytes, 518_949_307)
  })

  it('normalizes Beszel 0.21 systemd_services enums and OS enum', () => {
    assert.equal(normalizeServiceState(0), 'active')
    assert.equal(normalizeServiceState(1), 'inactive')
    assert.equal(normalizeServiceState(2), 'failed')
    assert.equal(normalizeServiceState(3), 'activating')
    assert.equal(normalizeServiceState(4), 'deactivating')
    assert.equal(normalizeServiceState(5), 'reloading')

    assert.equal(normalizeServiceSub(0), 'dead')
    assert.equal(normalizeServiceSub(1), 'running')
    assert.equal(normalizeServiceSub(2), 'exited')
    assert.equal(normalizeServiceSub(3), 'failed')
    assert.equal(normalizeServiceSub(4), 'unknown')
    assert.equal(normalizeServiceSub(5), 'waiting')
    assert.equal(normalizeServiceSub(6), 'elapsed')

    assert.equal(osMeta(0).label, 'Linux')
    assert.equal(osMeta(1).label, 'macOS')
    assert.equal(osMeta(2).label, 'Windows')
  })

  it('handles Beszel 0.21 boolean alerts.triggered and guards formatTime', () => {
    assert.equal(isAlertTriggered({ triggered: true }), true)
    assert.equal(isAlertTriggered({ triggered: false }), false)
    assert.equal(isAlertTriggered({ active: true }), true)
    assert.equal(isAlertTriggered({ active: false }), false)

    assert.equal(formatTime(true), '—')
    assert.equal(formatTime(false), '—')
    assert.equal(formatTime(null), '—')
    assert.notEqual(formatTime('2027-01-02 03:37:33.962Z'), '—')
    assert.notEqual(formatTime(1798861180468), '—')
  })
})

describe('world map regions & Natural Earth 110m geometry', () => {
  it('normalizes ISO alpha-2 codes, UK alias, and flag emojis', () => {
    assert.equal(normalizeCountryCode('US'), 'us')
    assert.equal(normalizeCountryCode(' jp '), 'jp')
    assert.equal(normalizeCountryCode('uk'), 'gb')
    assert.equal(normalizeCountryCode('🇨🇳'), 'cn')
    assert.equal(normalizeCountryCode('🇭🇰'), 'hk')
    assert.equal(normalizeCountryCode('invalid'), null)
    assert.equal(normalizeCountryCode(''), null)
    assert.equal(countryDisplayName('sg'), '新加坡')
    assert.equal(countryDisplayName('us'), '美国')
  })

  it('includes real Natural Earth country shapes and pins for key regions', () => {
    const shapeCodes = new Set(WORLD_COUNTRIES.map((c) => c.code))
    assert.ok(WORLD_COUNTRIES.length >= 170)
    for (const code of ['cn', 'jp', 'us', 'tw', 'de', 'gb', 'fr', 'nl', 'ca', 'au', 'kr']) {
      assert.ok(shapeCodes.has(code), `missing shape for ${code}`)
      assert.ok(COUNTRY_PINS[code], `missing pin for ${code}`)
    }
    // City-states covered by precise geographic pins
    for (const code of ['sg', 'hk', 'mo']) {
      assert.ok(COUNTRY_PINS[code], `missing pin for ${code}`)
    }
  })

  it('aggregates region counts and health status (up / degraded / down)', () => {
    const makeSys = (id: string, name: string, status: string): System => ({
      id,
      collectionId: 'sys',
      collectionName: 'systems',
      created: '2027-01-01T00:00:00Z',
      updated: '2027-01-02T00:00:00Z',
      name,
      host: `${name}.lab`,
      status,
      info: { cpu: 15, mp: 42 },
    })

    const systems = [
      makeSys('1', 'us-a', 'up'),
      makeSys('2', 'us-b', 'down'),
      makeSys('3', 'jp-a', 'up'),
      makeSys('4', 'de-a', 'down'),
      makeSys('5', 'sg-a', 'up'),
    ]
    const meta = new Map([
      ['1', { flag: 'us', alias: 'US-1' }],
      ['2', { flag: '🇺🇸', alias: 'US-2' }],
      ['3', { flag: 'jp' }],
      ['4', { flag: 'de' }],
      ['5', { flag: 'sg' }],
    ])
    const latestStats = new Map([
      ['1', { cpu: 22.5, mp: 51.0 }],
      ['3', { cpu: 9.1, mp: 33.4 }],
    ])

    const regions = aggregateRegions(systems, meta, latestStats)
    assert.equal(regions.size, 4)
    assert.equal(regions.get('us')?.health, 'degraded')
    assert.equal(regions.get('us')?.upCount, 1)
    assert.equal(regions.get('us')?.downCount, 1)
    assert.equal(regions.get('us')?.hosts[0]?.system.id, '2') // offline sorted first
    assert.equal(regions.get('jp')?.health, 'up')
    assert.equal(regions.get('de')?.health, 'down')
    assert.equal(regions.get('sg')?.health, 'up')
    assert.ok(regions.get('sg')?.pin !== null)
  })
})
