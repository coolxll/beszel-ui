# beszel-ui P2 Backlog

以下为已完成 P1 哪吒对标能力后的 P2 规划项，均保持纯只读前端与 100% 通用配置原则：

1. **GPU 与多磁盘 IO / await 细分**
   - 消费 Beszel `system_stats.stats.g`（NVIDIA / AMD / Intel GPU 占用、显存、功耗、温度）与 `efs` / 多块物理盘分项吞吐及队列等待时间（await），在主机详情页按需展开对应卡片与图表。

2. **S.M.A.R.T. 磁盘健康与 ZFS ARC 状态**
   - 接入 Beszel `smart_devices` 集合展示磁盘健康度、温度、通电时长、重映射扇区与 NVMe 寿命；当 `stats.mz`（ZFS ARC）存在时，在内存视图中拆分 ZFS ARC 占用。

3. **容器资源趋势与镜像更新徽标**
   - 接入 `container_stats` 展示单容器历史 CPU/内存曲线，并结合 `containers.health` / 镜像标签状态提供健康检查与可更新提示微标。

4. **`⌘K` 全局命令面板与卡片内联 Ping 浮层**
   - 增加键盘快捷键 `⌘K` / `Ctrl+K` 快速跳转主机、分组、服务与探测目标；在总览卡片/表格行提供轻量级内联最近探测延迟浮层（无需跳转详情页）。

5. **30 天可用性（Uptime）色块条**
   - 基于 `system_stats`（`480m` 桶）与 `alerts_history` 离线记录绘制每台主机近 30 天每日在线率色块条（类似 Uptime Kuma / 哪吒状态条），支持悬浮查看当日可用率与中断时长。

6. **VPS 财务汇总与隐私模糊模式**
   - 基于 `VITE_SYSTEM_META` 中的 `price` / `expiresAt` / `flag` 汇总年度与月度账单成本及近期续费提醒；提供一键「演示/截图隐私模糊」开关（隐藏主机名、IP、价格与域名）。
   - *已上线*：哪吒风格 SVG 全球节点分布世界地图（Natural Earth 110m 离线路径、点亮与状态高亮、悬浮主机实时指标、点击联动地区筛选）。

7. **Beszel 0.22+ 前向兼容字段**
   - 预留对 Beszel 0.22+ 新增字段（扩展网络探测协议、细粒度进程/端口指标、增强版 `system_details` 属性与实时统计流）的宽松类型解析与零破坏降级策略。
