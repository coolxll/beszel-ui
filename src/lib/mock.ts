import type { SystemMetaEntry } from './meta'
import { STATS_RANGES } from './metrics'
import type {
  Alert,
  AlertHistory,
  Container,
  NetworkMonitor,
  NetworkMonitorStat,
  StatType,
  StatsRange,
  System,
  SystemDetails,
  SystemStat,
  SystemdService,
} from './types'

/**
 * Rich live mock data used when VITE_NO_AUTH=true (visual review only, no backend).
 * Exercises every Beszel 0.21 feature: system_details, multi-bucket system_stats,
 * offline host with stale high metrics, anomaly micro-badges, systemd_services,
 * network_monitors + network_monitor_stats (with TLS certInfo, spikes, packet loss),
 * alerts + alerts_history, and VITE_SYSTEM_META features (groups, quotas, tags, expiry).
 */

export interface MockLive {
  systems: System[]
  details: Map<string, SystemDetails>
  /** Per-system time series keyed by bucket type (`1m`, `10m`, `20m`, `120m`, `480m`). */
  statsByBucket: Map<string, Record<StatType, SystemStat[]>>
  containers: Container[]
  services: SystemdService[]
  monitors: NetworkMonitor[]
  monitorStatsByBucket: Map<string, Record<StatType, NetworkMonitorStat[]>>
  alerts: Alert[]
  alertHistory: AlertHistory[]
  version: number
  cpuTrail: Map<string, number[]>
  meta: Map<string, SystemMetaEntry>
}

const now = Date.now()
const GIB = 1024 ** 3

function seededRandom(seedRef: { v: number }) {
  return () => {
    seedRef.v = (seedRef.v * 9301 + 49297) % 233280
    return seedRef.v / 233280
  }
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}

function walk(prev: number, drift: number, lo: number, hi: number, r: () => number) {
  return clamp(prev + (r() - 0.5) * drift, lo, hi)
}

interface SystemSeed {
  id: string
  name: string
  host: string
  hostname: string
  os: number
  osName: string
  kernel: string
  arch: string
  cpuModel: string
  cores: number
  threads: number
  sockets: number
  memGB: number
  swapGB: number
  diskGB: number
  podman?: boolean
  agentVersion: string
  cpuBase: number
  mpBase: number
  dpBase: number
  nrBaseKB: number
  nsBaseKB: number
  uptimeSec: number
  status: System['status']
  offlineAgoSec?: number
  sv?: [number, number]
  pu?: [number, number]
  dt?: number
  bat?: [number, number]
  highSteal?: boolean
  meta: SystemMetaEntry
}

function isoDaysFromNow(days: number): string {
  return new Date(now + days * 86_400_000).toISOString().slice(0, 10)
}

const SEEDS: SystemSeed[] = [
  {
    id: 's1',
    name: 'edge-gw-01',
    host: '100.64.0.10',
    hostname: 'edge-gw-01.lab',
    os: 0,
    osName: 'Ubuntu 24.04.1 LTS',
    kernel: '6.8.0-49-generic',
    arch: 'x86_64',
    cpuModel: 'AMD EPYC 7B13',
    cores: 4,
    threads: 4,
    sockets: 1,
    memGB: 4,
    swapGB: 2,
    diskGB: 64,
    agentVersion: '0.21.0',
    cpuBase: 18.4,
    mpBase: 54.2,
    dpBase: 41.5,
    nrBaseKB: 420,
    nsBaseKB: 260,
    uptimeSec: 18 * 86400,
    status: 'up',
    sv: [48, 0],
    pu: [6, 2],
    dt: 52,
    meta: {
      group: '核心网关',
      alias: '主控网关',
      flag: 'us',
      iface: 'eth0',
      quotaGb: 2000,
      resetDay: 1,
      quotaMode: 'both',
      tags: ['BGP', 'IPv6'],
      expiresAt: isoDaysFromNow(145),
      price: '$29/yr',
    },
  },
  {
    id: 's2',
    name: 'compute-01',
    host: '100.64.0.11',
    hostname: 'compute-01.lab',
    os: 0,
    osName: 'Ubuntu 24.04.2 LTS',
    kernel: '6.8.0-51-generic',
    arch: 'x86_64',
    cpuModel: 'Intel Xeon Silver 4310',
    cores: 12,
    threads: 24,
    sockets: 1,
    memGB: 64,
    swapGB: 8,
    diskGB: 2048,
    agentVersion: '0.21.0',
    cpuBase: 12.6,
    mpBase: 31.8,
    dpBase: 28.4,
    nrBaseKB: 1800,
    nsBaseKB: 950,
    uptimeSec: 42 * 86400,
    status: 'up',
    sv: [64, 2],
    pu: [4, 0],
    dt: 68,
    meta: {
      group: '算力节点',
      alias: '高性能计算',
      flag: 'cn',
      iface: 'eno3',
      tags: ['内网', '24C64G'],
    },
  },
  {
    id: 's3',
    name: 'laptop-01',
    host: '100.64.0.12',
    hostname: 'think-dev',
    os: 0,
    osName: 'Arch Linux',
    kernel: '6.12.8-arch1-1',
    arch: 'x86_64',
    cpuModel: 'AMD Ryzen 7 7840U',
    cores: 8,
    threads: 16,
    sockets: 1,
    memGB: 32,
    swapGB: 4,
    diskGB: 1024,
    podman: true,
    agentVersion: '0.21.0',
    cpuBase: 9.2,
    mpBase: 44.0,
    dpBase: 51.2,
    nrBaseKB: 240,
    nsBaseKB: 110,
    uptimeSec: 5 * 86400,
    status: 'up',
    sv: [52, 0],
    dt: 58,
    bat: [76, 0],
    meta: {
      group: '本地主力',
      alias: '移动工作站',
      flag: 'cn',
      tags: ['便携', '家宽'],
    },
  },
  {
    id: 's4',
    name: 'vps-jp-01',
    host: '100.64.0.21',
    hostname: 'jp-tokyo-01',
    os: 0,
    osName: 'Debian GNU/Linux 12',
    kernel: '6.1.0-28-amd64',
    arch: 'x86_64',
    cpuModel: 'AMD EPYC 9654',
    cores: 2,
    threads: 2,
    sockets: 1,
    memGB: 2,
    swapGB: 1,
    diskGB: 40,
    agentVersion: '0.21.0',
    cpuBase: 28.5,
    mpBase: 58.3,
    dpBase: 49.0,
    nrBaseKB: 640,
    nsBaseKB: 590,
    uptimeSec: 63 * 86400,
    status: 'up',
    sv: [31, 0],
    pu: [2, 0],
    highSteal: true,
    meta: {
      group: '海外 VPS',
      alias: '东京节点',
      flag: 'jp',
      iface: 'eth0',
      quotaGb: 1000,
      resetDay: 1,
      quotaMode: 'both',
      tags: ['IIJ', '流媒体'],
      expiresAt: isoDaysFromNow(19),
      price: '$3.5/mo',
    },
  },
  {
    id: 's5',
    name: 'vps-us-01',
    host: '100.64.0.22',
    hostname: 'us-la-gia',
    os: 0,
    osName: 'Debian GNU/Linux 13',
    kernel: '6.12.6-amd64',
    arch: 'x86_64',
    cpuModel: 'Intel Xeon Gold 6148',
    cores: 1,
    threads: 1,
    sockets: 1,
    memGB: 1,
    swapGB: 0.5,
    diskGB: 20,
    agentVersion: '0.21.0',
    cpuBase: 14.2,
    mpBase: 61.5,
    dpBase: 64.8,
    nrBaseKB: 380,
    nsBaseKB: 410,
    uptimeSec: 21 * 86400,
    status: 'up',
    sv: [26, 0],
    pu: [5, 1],
    meta: {
      group: '海外 VPS',
      alias: '美西精品',
      flag: 'us',
      iface: 'eth0',
      quotaGb: 500,
      resetDay: 19,
      quotaMode: 'out',
      tags: ['CN2 GIA', '三网优化'],
      expiresAt: isoDaysFromNow(5),
      price: '$5/mo',
    },
  },
  {
    id: 's6',
    name: 'vps-eu-01',
    host: '100.64.0.23',
    hostname: 'eu-fra-01',
    os: 0,
    osName: 'Ubuntu 22.04.5 LTS',
    kernel: '5.15.0-126-generic',
    arch: 'arm64',
    cpuModel: 'Ampere Altra Q80-30',
    cores: 2,
    threads: 2,
    sockets: 1,
    memGB: 4,
    swapGB: 0,
    diskGB: 40,
    agentVersion: '0.20.4',
    // Deliberately high stale values to verify offline cards show '—' and never render stale bars
    cpuBase: 99.1,
    mpBase: 96.4,
    dpBase: 91.2,
    nrBaseKB: 900,
    nsBaseKB: 800,
    uptimeSec: 0,
    status: 'down',
    offlineAgoSec: 3 * 3600 + 22 * 60,
    meta: {
      group: '海外 VPS',
      alias: '法兰克福备用',
      flag: 'de',
      iface: 'eth0',
      quotaGb: 1000,
      resetDay: 10,
      quotaMode: 'both',
      tags: ['ARM64', '欧洲'],
      expiresAt: isoDaysFromNow(62),
    },
  },
  {
    id: 's7',
    name: 'workstation-win',
    host: '100.64.0.31',
    hostname: 'ws-dev-01',
    os: 2,
    osName: 'Windows 11 WSL2',
    kernel: '5.15.167.4-microsoft-standard-WSL2',
    arch: 'x86_64',
    cpuModel: 'AMD Ryzen 9 7945HX',
    cores: 16,
    threads: 32,
    sockets: 1,
    memGB: 32,
    swapGB: 8,
    diskGB: 1024,
    agentVersion: '0.21.0',
    cpuBase: 7.4,
    mpBase: 36.2,
    dpBase: 43.1,
    nrBaseKB: 510,
    nsBaseKB: 180,
    uptimeSec: 9 * 86400,
    status: 'up',
    dt: 79,
    meta: {
      group: '本地主力',
      alias: '主力台式机',
      flag: 'cn',
      tags: ['WSL2', '办公'],
    },
  },
]

function makeSystem(seed: SystemSeed, tickOffsetSec: number): System {
  const updatedMs =
    seed.status === 'up'
      ? now - tickOffsetSec * 1000
      : now - (seed.offlineAgoSec ?? 7200) * 1000
  return {
    id: seed.id,
    collectionId: 'sys',
    collectionName: 'systems',
    created: new Date(now - 90 * 86_400_000).toISOString(),
    updated: new Date(updatedMs).toISOString(),
    name: seed.name,
    host: seed.host,
    status: seed.status,
    info: {
      // Intentionally omit `h`/`m`/`c` on some hosts to prove `system_details` is used!
      v: seed.agentVersion,
      u: seed.status === 'up' ? seed.uptimeSec + tickOffsetSec : 0,
      cpu: seed.cpuBase,
      mp: seed.mpBase,
      dp: seed.dpBase,
      la: [
        Number((seed.cpuBase / 28).toFixed(2)),
        Number((seed.cpuBase / 32).toFixed(2)),
        Number((seed.cpuBase / 36).toFixed(2)),
      ],
      os: seed.os,
      sv: seed.sv,
      pu: seed.pu,
      dt: seed.dt,
      bat: seed.bat,
    },
  }
}

function makeDetails(seed: SystemSeed): SystemDetails {
  const ts = new Date(now - 3600_000).toISOString()
  return {
    id: `det-${seed.id}`,
    collectionId: 'sd',
    collectionName: 'system_details',
    created: ts,
    updated: ts,
    system: seed.id,
    hostname: seed.hostname,
    os: seed.os,
    os_name: seed.osName,
    kernel: seed.kernel,
    arch: seed.arch,
    cpu: seed.cpuModel,
    cores: seed.cores,
    threads: seed.threads,
    sockets: seed.sockets,
    memory: Math.round(seed.memGB * GIB),
    podman: seed.podman ?? false,
  }
}

const BUCKET_CONFIG: Record<StatType, { stepMs: number; count: number }> = {
  '1m': { stepMs: 60_000, count: 60 },
  '10m': { stepMs: 10 * 60_000, count: 72 },
  '20m': { stepMs: 20 * 60_000, count: 72 },
  '120m': { stepMs: 120 * 60_000, count: 84 },
  '480m': { stepMs: 480 * 60_000, count: 90 },
}

function buildStatsForBucket(
  seed: SystemSeed,
  bucket: StatType,
): SystemStat[] {
  const cfg = BUCKET_CONFIG[bucket]
  const rng = {
    v:
      seed.id.split('').reduce((a, c) => a + c.charCodeAt(0) * 17, 0) +
      bucket.length * 131 +
      cfg.stepMs / 1000,
  }
  const r = seededRandom(rng)

  let cpu = seed.cpuBase
  let mp = seed.mpBase
  let dp = seed.dpBase
  let nrKB = seed.nrBaseKB
  let nsKB = seed.nsBaseKB
  let batPct = seed.bat?.[0] ?? 80

  const primaryIface =
    typeof seed.meta.iface === 'string' ? seed.meta.iface : 'eth0'
  // Start counters from a realistic non-zero cumulative offset
  let totalSent = 80 * GIB
  let totalRecv = 140 * GIB
  let dockerSent = 12 * GIB
  let dockerRecv = 18 * GIB
  let tsSent = 4 * GIB
  let tsRecv = 7 * GIB

  const series: SystemStat[] = []
  const endOffset = seed.status === 'up' ? 0 : (seed.offlineAgoSec ?? 7200) * 1000

  for (let i = cfg.count - 1; i >= 0; i--) {
    const spike = r() < 0.06 ? 2.4 + r() * 3.2 : 1
    cpu = walk(cpu, 7, 1.5, 92, r)
    mp = walk(mp, 1.8, 12, 94, r)
    dp = walk(dp, 0.12, 5, 96, r)
    nrKB = walk(nrKB * (spike > 1 ? 1.5 : 1), seed.nrBaseKB * 0.35, 10, seed.nrBaseKB * 5, r)
    nsKB = walk(nsKB * (spike > 1 ? 1.5 : 1), seed.nsBaseKB * 0.35, 8, seed.nsBaseKB * 5, r)
    batPct = clamp(batPct - 0.15 + (r() - 0.4) * 0.4, 15, 100)

    const dtSec = cfg.stepMs / 1000
    const sentBps = nsKB * 1024
    const recvBps = nrKB * 1024
    totalSent += sentBps * dtSec
    totalRecv += recvBps * dtSec
    dockerSent += sentBps * 0.4 * dtSec
    dockerRecv += recvBps * 0.4 * dtSec
    tsSent += sentBps * 0.25 * dtSec
    tsRecv += recvBps * 0.25 * dtSec

    const steal = seed.highSteal
      ? Number((2.5 + (r() < 0.35 ? 4.2 + r() * 4.5 : r() * 1.8)).toFixed(2))
      : Number((r() * 0.8).toFixed(2))
    const iowait = Number((0.4 + r() * 2.5).toFixed(2))
    const sysPct = Number((cpu * (0.22 + r() * 0.12)).toFixed(2))
    const userPct = Number(Math.max(0.2, cpu - sysPct - iowait - steal).toFixed(2))

    const mu = Number(((seed.memGB * mp) / 100).toFixed(2))
    const mb = Number((seed.memGB * (0.12 + r() * 0.08)).toFixed(2))
    const su =
      seed.swapGB > 0
        ? Number((seed.swapGB * (0.08 + r() * 0.18)).toFixed(2))
        : 0
    const readBps = (1.2 + r() * 18 * (spike > 1 ? 2 : 1)) * 1024 * 1024
    const writeBps = (0.8 + r() * 12 * (spike > 1 ? 2 : 1)) * 1024 * 1024

    const isAgg = bucket !== '1m'
    const ts = new Date(now - endOffset - i * cfg.stepMs).toISOString()
    const totalMemBytes = Math.round(seed.memGB * GIB)
    const usedMemBytes = Math.round(mu * GIB)
    const buffCacheBytes = Math.round(mb * GIB)
    const maxMp = isAgg ? clamp(mp + 3 + r() * 7, mp, 98) : mp
    const maxMemBytes = Math.round((totalMemBytes * maxMp) / 100)

    series.push({
      id: `${seed.id}-${bucket}-${i}`,
      collectionId: 'ss',
      collectionName: 'system_stats',
      created: ts,
      updated: ts,
      system: seed.id,
      type: bucket,
      stats: {
        cpu: Number(cpu.toFixed(2)),
        cpum: isAgg ? Number(clamp(cpu * (1.25 + r() * 0.45), cpu, 99).toFixed(2)) : undefined,
        cpub: [userPct, sysPct, iowait, steal],
        m: seed.memGB,
        mu,
        mb,
        mp: Number(mp.toFixed(2)),
        mem: [totalMemBytes, usedMemBytes, buffCacheBytes, 0],
        memm: isAgg ? maxMemBytes : undefined,
        mm: isAgg ? Number((maxMemBytes / GIB).toFixed(2)) : undefined,
        s: seed.swapGB,
        su,
        dp: Number(dp.toFixed(2)),
        d: seed.diskGB,
        du: Number(((seed.diskGB * dp) / 100).toFixed(2)),
        dio: [readBps, writeBps],
        diom: isAgg ? [readBps * 2.1, writeBps * 1.9] : undefined,
        b: [sentBps, recvBps],
        bm: isAgg ? [sentBps * 2.3, recvBps * 2.4] : undefined,
        la: [
          Number((cpu / 26 + r() * 0.3).toFixed(2)),
          Number((cpu / 30 + r() * 0.2).toFixed(2)),
          Number((cpu / 34 + r() * 0.15).toFixed(2)),
        ],
        bat: seed.bat ? [Math.round(batPct), 0] : undefined,
        ni: {
          [primaryIface]: [sentBps, recvBps, totalSent, totalRecv],
          lo: [1024, 1024, 5 * GIB, 5 * GIB],
          docker0: [sentBps * 0.4, recvBps * 0.4, dockerSent, dockerRecv],
          tailscale0: [sentBps * 0.25, recvBps * 0.25, tsSent, tsRecv],
        },
      },
    })
  }

  return series
}

function buildContainers(): Container[] {
  const ts = new Date(now - 60_000).toISOString()
  return [
    {
      id: 'c1', collectionId: 'ct', collectionName: 'containers',
      created: ts, updated: ts, system: 's2', container_id: 'a1b2c3',
      name: 'beszel-agent', image: 'henrygd/beszel-agent:0.21',
      status: 'running', cpu: 1.2, memory: 28 * 1024 ** 2,
      net_recv: 120 * 1024 ** 2, net_sent: 84 * 1024 ** 2,
    },
    {
      id: 'c2', collectionId: 'ct', collectionName: 'containers',
      created: ts, updated: ts, system: 's2', container_id: 'd4e5f6',
      name: 'postgres-16', image: 'postgres:16-alpine',
      status: 'running', cpu: 4.1, memory: 640 * 1024 ** 2,
      net_recv: 2.1 * GIB, net_sent: 1.4 * GIB,
    },
    {
      id: 'c3', collectionId: 'ct', collectionName: 'containers',
      created: ts, updated: ts, system: 's1', container_id: 'j0k1l2',
      name: 'beszel-hub', image: 'henrygd/beszel:0.21',
      status: 'running', cpu: 5.4, memory: 310 * 1024 ** 2,
      net_recv: 4.2 * GIB, net_sent: 1.8 * GIB,
    },
    {
      id: 'c4', collectionId: 'ct', collectionName: 'containers',
      created: ts, updated: ts, system: 's4', container_id: 'm3n4o5',
      name: 'caddy', image: 'caddy:2.9-alpine',
      status: 'running', cpu: 0.7, memory: 48 * 1024 ** 2,
      net_recv: 890 * 1024 ** 2, net_sent: 1.1 * GIB,
    },
  ]
}

function buildServices(): SystemdService[] {
  const ts = new Date(now - 60_000).toISOString()
  // Beszel 0.21 numeric enums: state 0=active, 1=inactive, 2=failed; sub 0=dead, 1=running, 2=exited, 3=failed
  return [
    {
      id: 'sv1', collectionId: 'sv', collectionName: 'systemd_services',
      created: ts, updated: ts, system: 's2', name: 'backup-sync.service',
      state: 2, sub: 3, cpu: 0, cpuPeak: 14.2,
      memory: 0, memPeak: 128 * 1024 ** 2,
    },
    {
      id: 'sv2', collectionId: 'sv', collectionName: 'systemd_services',
      created: ts, updated: ts, system: 's2', name: 'worker-queue.service',
      state: 2, sub: 3, cpu: 0.1, cpuPeak: 38.5,
      memory: 18 * 1024 ** 2, memPeak: 412 * 1024 ** 2,
    },
    {
      id: 'sv3', collectionId: 'sv', collectionName: 'systemd_services',
      created: ts, updated: ts, system: 's1', name: 'tailscaled.service',
      state: 0, sub: 1, cpu: 0.6, cpuPeak: 3.1,
      memory: 64 * 1024 ** 2, memPeak: 92 * 1024 ** 2,
    },
    {
      id: 'sv4', collectionId: 'sv', collectionName: 'systemd_services',
      created: ts, updated: ts, system: 's1', name: 'beszel-agent.service',
      state: 0, sub: 1, cpu: 0.4, cpuPeak: 2.0,
      memory: 26 * 1024 ** 2, memPeak: 42 * 1024 ** 2,
    },
    {
      id: 'sv5', collectionId: 'sv', collectionName: 'systemd_services',
      created: ts, updated: ts, system: 's2', name: 'docker.service',
      state: 0, sub: 1, cpu: 2.3, cpuPeak: 19.4,
      memory: 280 * 1024 ** 2, memPeak: 540 * 1024 ** 2,
    },
    {
      id: 'sv6', collectionId: 'sv', collectionName: 'systemd_services',
      created: ts, updated: ts, system: 's4', name: 'nginx.service',
      state: 0, sub: 1, cpu: 0.3, cpuPeak: 4.8,
      memory: 44 * 1024 ** 2, memPeak: 80 * 1024 ** 2,
    },
    {
      id: 'sv7', collectionId: 'sv', collectionName: 'systemd_services',
      created: ts, updated: ts, system: 's5', name: 'sing-box.service',
      state: 0, sub: 1, cpu: 1.4, cpuPeak: 8.9,
      memory: 58 * 1024 ** 2, memPeak: 110 * 1024 ** 2,
    },
    {
      id: 'sv8', collectionId: 'sv', collectionName: 'systemd_services',
      created: ts, updated: ts, system: 's3', name: 'bluetooth.service',
      state: 1, sub: 0, cpu: 0, cpuPeak: 0.2,
      memory: 0, memPeak: 12 * 1024 ** 2,
    },
  ]
}

function buildNetworkMonitors(): {
  monitors: NetworkMonitor[]
  statsByBucket: Map<string, Record<StatType, NetworkMonitorStat[]>>
} {
  const ts = new Date(now - 30_000).toISOString()
  // Beszel 0.21.2 wire format: latency in microseconds (µs), certInfo.expires in Unix ms
  const monitors: NetworkMonitor[] = [
    {
      id: 'nm1', collectionId: 'nm', collectionName: 'network_monitors',
      created: ts, updated: ts, system: 's1', name: 'Cloudflare DNS (Edge)',
      target: '1.1.1.1', port: 443, protocol: 'tcp', interval: 60, enabled: true,
      res: 14_200, resAvg1h: 15_100, resMin1h: 11_400, resMax1h: 89_300, loss1h: 1.7,
      certInfo: null,
    },
    {
      id: 'nm2', collectionId: 'nm', collectionName: 'network_monitors',
      created: ts, updated: ts, system: 's4', name: 'Cloudflare DNS (JP)',
      target: '1.1.1.1', port: 443, protocol: 'tcp', interval: 60, enabled: true,
      res: 3_800, resAvg1h: 4_100, resMin1h: 3_100, resMax1h: 19_200, loss1h: 0,
      certInfo: null,
    },
    {
      id: 'nm3', collectionId: 'nm', collectionName: 'network_monitors',
      created: ts, updated: ts, system: 's5', name: 'Cloudflare DNS (US)',
      target: '1.1.1.1', port: 443, protocol: 'tcp', interval: 60, enabled: true,
      res: 28_600, resAvg1h: 30_400, resMin1h: 24_500, resMax1h: 162_000, loss1h: 3.3,
      certInfo: null,
    },
    {
      id: 'nm4', collectionId: 'nm', collectionName: 'network_monitors',
      created: ts, updated: ts, system: 's1', name: 'API Gateway HTTPS',
      target: 'https://api.example.com', port: 0, protocol: 'http', interval: 60, enabled: true,
      res: 42_500, resAvg1h: 45_800, resMin1h: 36_200, resMax1h: 310_400, loss1h: 0,
      certInfo: {
        issuer: "Let's Encrypt R11",
        expires: now + 10 * 86_400_000,
      },
    },
    {
      id: 'nm5', collectionId: 'nm', collectionName: 'network_monitors',
      created: ts, updated: ts, system: 's4', name: 'API Gateway HTTPS (JP)',
      target: 'https://api.example.com', port: 0, protocol: 'http', interval: 60, enabled: true,
      res: 118_400, resAvg1h: 121_200, resMin1h: 109_000, resMax1h: 490_000, loss1h: 1.7,
      certInfo: {
        issuer: "Let's Encrypt R11",
        expires: now + 10 * 86_400_000,
      },
    },
    {
      id: 'nm6', collectionId: 'nm', collectionName: 'network_monitors',
      created: ts, updated: ts, system: 's2', name: 'Staging TLS Check',
      target: 'https://staging.example.org', port: 0, protocol: 'http', interval: 60, enabled: true,
      res: 64_100, resAvg1h: 66_000, resMin1h: 58_200, resMax1h: 92_400, loss1h: 0,
      certInfo: {
        issuer: 'ZeroSSL RSA Domain Secure Site CA',
        expires: now + 4 * 86_400_000,
      },
    },
  ]

  const statsByBucket = new Map<string, Record<StatType, NetworkMonitorStat[]>>()
  const buckets: StatType[] = ['1m', '10m', '20m', '120m', '480m']

  for (const mon of monitors) {
    const rec = {} as Record<StatType, NetworkMonitorStat[]>
    for (const bucket of buckets) {
      const cfg = BUCKET_CONFIG[bucket]
      const rng = { v: mon.id.charCodeAt(2) * 97 + cfg.count * 13 }
      const r = seededRandom(rng)
      const baseUs = mon.resAvg1h ?? 25_000
      const rows: NetworkMonitorStat[] = []
      const samplesPerBucket = bucket === '1m' ? 1 : bucket === '10m' ? 10 : 20

      for (let i = cfg.count - 1; i >= 0; i--) {
        const isSpike = i === Math.floor(cfg.count * 0.35) || r() < 0.03
        const hasLoss =
          (mon.loss1h ?? 0) > 0 &&
          (i === Math.floor(cfg.count * 0.6) || r() < 0.035)
        const valUs = baseUs * (0.85 + r() * 0.35) * (isSpike ? 4.8 + r() * 2.5 : 1)
        const total = samplesPerBucket
        const lost = hasLoss ? Math.max(1, Math.round(total * (0.2 + r() * 0.3))) : 0
        const success = Math.max(0, total - lost)
        const rowTsMs = now - i * cfg.stepMs

        rows.push({
          id: `${mon.id}-${bucket}-${i}`,
          collectionId: 'nms',
          collectionName: 'network_monitor_stats',
          created: rowTsMs,
          system: mon.system,
          monitor: mon.id,
          type: bucket,
          res_min: Math.round(valUs * 0.88),
          res_max: Math.round(valUs * (isSpike ? 1.3 : 1.15)),
          res_sum: Math.round(valUs * Math.max(1, success)),
          success_count: success,
          total_count: total,
        })
      }
      rec[bucket] = rows
    }
    statsByBucket.set(mon.id, rec)
  }

  return { monitors, statsByBucket }
}

function buildAlerts(): Alert[] {
  return [
    {
      id: 'a1', collectionId: 'al', collectionName: 'alerts',
      created: new Date(now - 2 * 3600_000).toISOString(),
      updated: new Date(now - 2 * 3600_000).toISOString(),
      system: 's6', name: 'Status', value: 0, min: 1,
      triggered: true,
      pending_since: new Date(now - 3 * 3600_000).toISOString(),
    },
    {
      id: 'a2', collectionId: 'al', collectionName: 'alerts',
      created: new Date(now - 86400_000).toISOString(),
      updated: new Date(now - 3600_000).toISOString(),
      system: 's4', name: 'CPU', value: 85, min: 10,
      triggered: false,
      pending_since: null,
    },
    {
      id: 'a3', collectionId: 'al', collectionName: 'alerts',
      created: new Date(now - 5 * 86400_000).toISOString(),
      updated: new Date(now - 5 * 86400_000).toISOString(),
      system: 's1', name: 'Disk', value: 80, min: 15,
      triggered: false,
      pending_since: null,
    },
  ]
}

function buildAlertHistory(): AlertHistory[] {
  return [
    {
      id: 'ah1', collectionId: 'ah', collectionName: 'alerts_history',
      created: new Date(now - 3 * 3600_000).toISOString(),
      updated: new Date(now - 3 * 3600_000).toISOString(),
      alert_id: 'a1', system: 's6', name: 'Status',
      value: 0, resolved: null,
    },
    {
      id: 'ah2', collectionId: 'ah', collectionName: 'alerts_history',
      created: new Date(now - 14 * 3600_000).toISOString(),
      updated: new Date(now - 13 * 3600_000).toISOString(),
      alert_id: 'a2', system: 's4', name: 'CPU',
      value: 91.4,
      resolved: new Date(now - 13 * 3600_000).toISOString(),
    },
    {
      id: 'ah3', collectionId: 'ah', collectionName: 'alerts_history',
      created: new Date(now - 48 * 3600_000).toISOString(),
      updated: new Date(now - 47 * 3600_000).toISOString(),
      alert_id: 'a3', system: 's1', name: 'NetworkMonitor',
      monitor_name: 'https://api.example.com',
      value: 100,
      resolved: new Date(now - 47 * 3600_000).toISOString(),
    },
  ]
}

function buildInitialLive(): MockLive {
  const systems = SEEDS.map((s) => makeSystem(s, 0))
  const details = new Map(SEEDS.map((s) => [s.id, makeDetails(s)]))
  const statsByBucket = new Map<string, Record<StatType, SystemStat[]>>()
  const buckets: StatType[] = ['1m', '10m', '20m', '120m', '480m']

  for (const seed of SEEDS) {
    const rec = {} as Record<StatType, SystemStat[]>
    for (const bucket of buckets) {
      rec[bucket] = buildStatsForBucket(seed, bucket)
    }
    statsByBucket.set(seed.id, rec)

    if (seed.status === 'up') {
      const last = rec['1m'][rec['1m'].length - 1]
      const sys = systems.find((s) => s.id === seed.id)
      if (sys?.info && last) {
        sys.info.cpu = last.stats.cpu
        sys.info.mp = last.stats.mp
        sys.info.dp = last.stats.dp
        sys.info.la = last.stats.la
      }
    }
  }

  const { monitors, statsByBucket: monitorStatsByBucket } = buildNetworkMonitors()

  return {
    systems,
    details,
    statsByBucket,
    containers: buildContainers(),
    services: buildServices(),
    monitors,
    monitorStatsByBucket,
    alerts: buildAlerts(),
    alertHistory: buildAlertHistory(),
    version: 0,
    cpuTrail: new Map(
      SEEDS.filter((s) => s.status === 'up').map((s) => {
        const recent = (statsByBucket.get(s.id)?.['1m'] ?? [])
          .slice(-20)
          .map((row) => row.stats.cpu ?? 0)
        return [s.id, recent]
      }),
    ),
    meta: new Map(SEEDS.map((s) => [s.id, s.meta])),
  }
}

let live: MockLive | null = null
let ticker: number | null = null
const listeners = new Set<() => void>()

export function getMockLive(): MockLive {
  if (!live) live = buildInitialLive()
  return live
}

export function getMockStatsForRange(
  systemId: string,
  range: StatsRange,
): SystemStat[] {
  const bucket = STATS_RANGES[range].bucket
  return getMockLive().statsByBucket.get(systemId)?.[bucket] ?? []
}

export function subscribeMock(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function tickMock() {
  if (!live) return
  const r = Math.random
  live.version++

  for (const sys of live.systems) {
    if (sys.status !== 'up' || !sys.info) continue
    const seed = SEEDS.find((s) => s.id === sys.id)
    if (!seed) continue

    const spike = r() < 0.025 ? 3 + r() * 4 : 1
    sys.info.u = (sys.info.u ?? 0) + 1
    sys.info.cpu = Number(
      clamp((sys.info.cpu ?? seed.cpuBase) + (r() - 0.5) * 1.8, 1.5, 96).toFixed(2),
    )
    sys.info.mp = Number(
      clamp((sys.info.mp ?? seed.mpBase) + (r() - 0.5) * 0.4, 8, 95).toFixed(2),
    )
    sys.info.dp = Number(
      clamp((sys.info.dp ?? seed.dpBase) + (r() - 0.5) * 0.01, 5, 98).toFixed(2),
    )
    const nrTarget = seed.nrBaseKB * spike * (0.65 + r() * 0.7)
    const nsTarget = seed.nsBaseKB * spike * (0.65 + r() * 0.7)
    sys.info.nr = clamp(nrTarget * 1024, 5 * 1024, seed.nrBaseKB * 6 * 1024)
    sys.info.ns = clamp(nsTarget * 1024, 3 * 1024, seed.nsBaseKB * 6 * 1024)
    sys.updated = new Date().toISOString()

    const trail = live.cpuTrail.get(sys.id) ?? []
    trail.push(sys.info.cpu)
    if (trail.length > 20) trail.shift()
    live.cpuTrail.set(sys.id, trail)
  }

  if (live.version % 5 === 0) {
    for (const sys of live.systems) {
      if (sys.status !== 'up' || !sys.info) continue
      const seed = SEEDS.find((s) => s.id === sys.id)
      if (!seed) continue
      const series = live.statsByBucket.get(sys.id)?.['1m']
      if (!series || series.length === 0) continue
      const prev = series[series.length - 1]
      const primaryIface =
        typeof seed.meta.iface === 'string' ? seed.meta.iface : 'eth0'
      const prevCounters = prev.stats.ni?.[primaryIface] ?? [0, 0, 80 * GIB, 140 * GIB]
      const sentBps = sys.info.ns ?? 0
      const recvBps = sys.info.nr ?? 0
      const ts = new Date().toISOString()
      const cpuVal = sys.info.cpu ?? 0
      const steal = seed.highSteal ? Number((3 + r() * 5).toFixed(2)) : 0.3
      const iowait = Number((0.6 + r() * 1.4).toFixed(2))
      const sysPct = Number((cpuVal * 0.25).toFixed(2))
      const userPct = Number(Math.max(0.2, cpuVal - sysPct - iowait - steal).toFixed(2))

      series.push({
        id: `${sys.id}-1m-live-${live.version}`,
        collectionId: 'ss',
        collectionName: 'system_stats',
        created: ts,
        updated: ts,
        system: sys.id,
        type: '1m',
        stats: {
          ...prev.stats,
          cpu: cpuVal,
          cpub: [userPct, sysPct, iowait, steal],
          mp: sys.info.mp ?? 0,
          mu: Number(((seed.memGB * (sys.info.mp ?? 0)) / 100).toFixed(2)),
          dp: sys.info.dp ?? 0,
          du: Number(((seed.diskGB * (sys.info.dp ?? 0)) / 100).toFixed(2)),
          b: [sentBps, recvBps],
          ni: {
            ...prev.stats.ni,
            [primaryIface]: [
              sentBps,
              recvBps,
              prevCounters[2] + sentBps * 5,
              prevCounters[3] + recvBps * 5,
            ],
          },
        },
      })
      if (series.length > 60) series.shift()
    }
  }

  for (const fn of listeners) fn()
}

export function startMockTicker(intervalMs = 1000) {
  if (ticker !== null) return
  ticker = window.setInterval(tickMock, intervalMs)
}

export function stopMockTicker() {
  if (ticker !== null) {
    window.clearInterval(ticker)
    ticker = null
  }
}
