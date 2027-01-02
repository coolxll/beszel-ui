# beszel-ui

哪吒（Nezha）风格的服务器监控前端，作为 [Beszel](https://github.com/henrygd/beszel)（面向 Beszel 0.21+）的只读补充 UI。

- 后端：直连 Beszel 内置 PocketBase（`VITE_BESZEL_URL`），无需任何额外服务。
- 前端：Vite 8 + React 19 + TypeScript + Tailwind v4，自绘轻量 SVG 图表，无重型图表库。
- 配置完全通用：所有主机分组、国旗、网卡过滤、流量配额、账单周期与标签均通过 `VITE_SYSTEM_META` 注入（向下兼容 `VITE_SYSTEM_FLAGS`）。

## 本地开发

```bash
cp .env.example .env
# 编辑 .env，把 VITE_BESZEL_URL 指向你的 Beszel 中心
pnpm install
pnpm dev
```

如需在无后端环境下直接预览全部功能（包含离线主机、`system_details`、多粒度图表、`network_monitors`、`systemd_services`、`alerts_history` 等），可运行：

```bash
VITE_NO_AUTH=true pnpm dev
```

## 环境变量配置（`VITE_SYSTEM_META` / `VITE_BESZEL_CONSOLE_URL`）

除 `VITE_BESZEL_URL`（以及可选的只读服务账号 `VITE_PB_EMAIL` / `VITE_PB_PASSWORD`）外，还支持：

- `VITE_BESZEL_CONSOLE_URL`（可选）：侧边栏与报警页「Beszel 控制台」外链地址，未设置时默认回退到 `VITE_BESZEL_URL`（适合 API 直连走 Tailscale/内网地址、控制台管理走公网/SSO 域名的场景，例如 `https://beszel.example.com`）。
- `VITE_SYSTEM_META`（推荐）：单个 JSON 环境变量，为每台主机配置展示、全球地图地区与流量元数据（按 `name` / `host` / `hostname` 不区分大小写匹配，并与旧版 `VITE_SYSTEM_FLAGS` 自动兼容合并）：

```json
{
  "edge-gw-01": {
    "group": "Core",
    "alias": "Main Gateway",
    "flag": "us",
    "iface": "eth0",
    "quotaGb": 2000,
    "resetDay": 1,
    "quotaMode": "both",
    "tags": ["BGP", "IPv6"],
    "expiresAt": "2027-12-01",
    "price": "$29/yr"
  },
  "vps-jp-01": {
    "group": "VPS",
    "alias": "Tokyo",
    "flag": "jp",
    "iface": "eth0",
    "quotaGb": 1000,
    "resetDay": 15,
    "quotaMode": "out",
    "tags": ["IIJ"]
  }
}
```

## CORS

浏览器直连 Beszel，因此 Beszel 中心必须允许来自本 UI 站点的源。在 Beszel 服务端环境变量中加入：

```text
BESZEL_CORS_ORIGINS=https://status.example.com,http://127.0.0.1:5173
```

> 若暂时无法修改 Beszel CORS 配置，可在 `nginx.conf` 中添加 `location /api/ { proxy_pass http://beszel:8090; }` 并把 `VITE_BESZEL_URL` 设为 `/`。

## 构建与校验

```bash
pnpm build       # tsc -b && vite build -> dist/
pnpm lint        # oxlint
pnpm preview     # 本地预览构建产物
```

## Docker 构建

```bash
docker build \
  --build-arg VITE_BESZEL_URL=http://100.64.0.1:8090 \
  -t beszel-ui:local .
docker run --rm -p 127.0.0.1:8091:80 beszel-ui:local
```

## 核心功能

- **总览（`/`）**：可折叠哪吒风格 SVG 全球节点分布地图（基于 Natural Earth 110m 离线路径，按 `flag` 点亮地区、脉冲标记、悬浮展示主机实时 CPU/内存、点击联动地区筛选）、动态分组 Tab、在线/离线筛选、多维排序（默认离线置顶）、卡片 / 紧凑表格视图切换（偏好持久化）；离线主机高亮边框、指标置灰显示 `—` 与相对离线时长；硬件规格 pill（读取 Beszel 0.21 `system_details`）、路线标签、到期倒计时、异常微标（systemd 异常、安全更新、温度、电池）、今日/周期流量与 VPS 配额条；浏览器标签标题与动态 SVG Favicon 离线角标。
- **主机详情（`/servers/:id`）**：`1h / 12h / 24h / 7d / 30d` 时间范围（严格按 `1m / 10m / 20m / 120m / 480m` 过滤）与 `Avg / Max 1m` 切换、多图联动十字线（Mouseover Sync）、CPU 分项（`cpub` + `steal > 5%` 高亮）、内存（含 Buff/Cache）、Swap、Load Average、磁盘与 IO、网络、电池、网卡明细表、Systemd 服务与网络探测摘要。
- **网络探测（`/network`）**：读取 `network_monitors` & `network_monitor_stats`（微秒级 Wire 精度转毫秒），支持多节点按目标对比、抖动（Jitter）、丢包红竖线标记、削峰（PeakCut P95/IQR）开关与 HTTPS 证书到期倒计时。
- **流量（`/traffic`）**：按非重叠时间桶（`480m → 120m → 20m → 1m`）独立累加，避免跨桶交错误触计数器归零；默认过滤 `lo` / `docker*` / `veth*` / `tailscale*` / `tun*` 等虚拟网卡，支持自定义账单周期重置日与单向/双向配额。
- **服务（`/services`）**：跨主机 `systemd_services` 状态表，支持按主机、状态（`active` / `failed`）与关键字筛选，异常服务置顶。
- **容器（`/containers`）**：跨主机 Docker / Podman 容器表格。
- **报警（`/alerts`）**：告警规则 + 触发历史（`alerts_history`）双标签页；当只读服务账号下无记录时提供清晰说明与账号切换 / Beszel 控制台入口。

## 后续规划

更多 P2 增强项见 [docs/BACKLOG.md](docs/BACKLOG.md)。

## 不做的事

- 保持只读：不在 UI 中创建/修改告警、不接管 agent 注册、不管理用户。
- 不替换 Beszel 官方控制台，而是提供高密度的哪吒风格全局观测视图。
