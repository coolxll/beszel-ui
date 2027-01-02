/**
 * Beszel 0.21 data shapes (subset consumed by beszel-ui).
 *
 * Beszel is built on PocketBase; `systems` carries a live JSON snapshot,
 * `system_details` carries hardware/OS specs, `system_stats` stores bucketed
 * time-series rows (`1m`/`10m`/`20m`/`120m`/`480m`), and `systemd_services`,
 * `network_monitors`, `network_monitor_stats`, `containers`, `alerts`, and
 * `alerts_history` back the remaining views.
 */

export interface PBRecord {
  id: string
  collectionId: string
  collectionName: string
  created: string
  updated: string
}

export type StatType = '1m' | '10m' | '20m' | '120m' | '480m'
export type StatsRange = '1h' | '12h' | '24h' | '7d' | '30d'

/** `systems.info` JSON blob (live snapshot pushed by agent). */
export interface SystemInfo {
  h?: string // legacy hostname
  k?: string // legacy kernel
  c?: number // legacy cpu cores
  t?: number // legacy threads
  m?: string // legacy cpu model
  v?: string // beszel-agent version
  u?: number // uptime (seconds)
  b?: number // legacy bandwidth field
  bb?: number // aggregate current bandwidth, KiB/s
  cpu?: number // cpu percent 0-100
  mp?: number // memory percent
  dp?: number // disk percent
  du?: number // legacy disk used
  dt?: number // dashboard temperature (°C) in Beszel 0.21
  ns?: number // legacy network sent bytes/s
  nr?: number // legacy network received bytes/s
  tmax?: number // max temp (°C)
  la?: [number, number, number] // loadavg [1m, 5m, 15m]
  os?: number // os enum
  sv?: [number, number] // systemd services [total, failed]
  pu?: [number, number] // package updates [total, security]
  bat?: [number, number] | number // battery [percent, state] or percent
}

export interface System extends PBRecord {
  name: string
  host: string
  port?: string
  status: 'up' | 'down' | 'paused' | string
  info?: SystemInfo
  users?: string[]
}

/** `system_details` collection introduced in Beszel 0.21. */
export interface SystemDetails extends PBRecord {
  system: string
  arch?: string
  cores?: number
  threads?: number
  sockets?: number
  cpu?: string
  hostname?: string
  kernel?: string
  memory?: number // total RAM in bytes (or GiB in older/custom records)
  os?: number
  os_name?: string
  podman?: boolean
}

/**
 * Beszel 0.21 `stats.mem` tuple: `[totalBytes, usedBytes, buffCacheBytes, zfsArcBytes]`
 * (also accepts legacy/custom object form for backward compatibility).
 */
export type MemBreakdownPayload =
  | [number, number, number, number?]
  | {
      used?: number
      total?: number
      buffCache?: number
      cached?: number
    }

export interface SystemStatPayload {
  cpu?: number // avg CPU %
  cpum?: number // max 1m CPU % in aggregated buckets
  cpub?: number[] // [user, sys, iowait, steal, idle?] %
  m?: number // memory total, GiB
  mu?: number // memory used, GiB
  mb?: number // memory buff/cache, GiB
  mp?: number // memory %
  memm?: number // max 1m memory used in bytes (uint64) in Beszel 0.21
  mm?: number // max 1m memory used in GiB
  mem?: MemBreakdownPayload // [totalBytes, usedBytes, buffCacheBytes, zfsArcBytes] in Beszel 0.21
  s?: number // swap total, GiB
  su?: number // swap used, GiB
  dp?: number // disk %
  d?: number // disk total, GiB
  du?: number // disk used, GiB
  dio?: [number, number] // disk IO [read, write] bytes/s
  diom?: [number, number] // max 1m disk IO [read, write] bytes/s
  dr?: number // legacy disk read MB/s
  dw?: number // legacy disk write MB/s
  b?: [number, number] // aggregate [sent, received], bytes/s
  bm?: [number, number] // max 1m [sent, received], bytes/s
  ni?: Record<string, [number, number, number, number]> // [upload B/s, download B/s, total upload bytes, total download bytes]
  la?: [number, number, number] // load avg [1m, 5m, 15m]
  bat?: [number, number] | number // battery [percent, state] or percent
  t?: Record<string, number> // temperature sensors
  // Legacy fields kept for older Beszel/mock payload compatibility.
  ns?: number
  nr?: number
  tmax?: number
}

/** `system_stats` records (bucketed by `type`). */
export interface SystemStat extends PBRecord {
  system: string
  type?: StatType | string
  stats: SystemStatPayload
}

export interface Container extends PBRecord {
  system: string
  container_id: string
  name: string
  image?: string
  status?: string
  health?: number
  cpu?: number
  memory?: number
  net_sent?: number
  net_recv?: number
  started?: string
}

export interface SystemdService extends PBRecord {
  system: string
  name: string
  state?: number | string
  sub?: number | string
  cpu?: number
  cpuPeak?: number
  memory?: number
  memPeak?: number
}

export interface CertInfo {
  issuer?: string
  subject?: string
  notAfter?: number | string
  not_after?: number | string
  expires?: number | string
  expiry?: number | string
  validTo?: number | string
  valid_to?: number | string
  daysRemaining?: number
  error?: string
}

export interface NetworkMonitor extends PBRecord {
  system?: string
  name?: string
  target: string
  port?: number
  protocol?: string
  interval?: number
  enabled?: boolean
  /** Latest latency in microseconds (µs) in Beszel 0.21. */
  res?: number
  /** 1h average latency in microseconds (µs). */
  resAvg1h?: number
  /** 1h max latency in microseconds (µs). */
  resMax1h?: number
  /** 1h min latency in microseconds (µs). */
  resMin1h?: number
  /** 1h packet loss percentage (0–100). */
  loss1h?: number
  certInfo?: CertInfo | string | null
}

export interface NetworkMonitorStat {
  id: string
  collectionId: string
  collectionName: string
  /** Unix timestamp in milliseconds (numeric) in Beszel 0.21 `network_monitor_stats`. */
  created: number | string
  updated?: number | string
  system?: string
  monitor?: string
  network_monitor?: string
  type?: StatType | string
  /** Minimum latency in microseconds (µs). */
  res_min?: number
  /** Maximum latency in microseconds (µs). */
  res_max?: number
  /** Sum of successful latencies in microseconds (µs). */
  res_sum?: number
  success_count?: number
  total_count?: number
}

export interface Alert extends PBRecord {
  user?: string
  system: string
  name: string
  /** Alert threshold value in Beszel 0.21. */
  value: number
  /** Duration in minutes before triggering in Beszel 0.21. */
  min?: number
  /** Boolean in Beszel 0.21 (`true` when firing); string kept only for legacy payloads. */
  triggered?: boolean | string
  /** Optional legacy boolean flag. */
  active?: boolean
  state?: string
  pending_since?: string | null
}

export interface AlertHistory extends PBRecord {
  alert?: string
  alert_id?: string
  system: string
  name: string
  monitor_name?: string
  value: number
  min?: number
  resolved?: string | null
}
