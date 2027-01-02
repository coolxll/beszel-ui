import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import clsx from 'clsx'
import { ExternalLink, Info, LogIn } from 'lucide-react'
import { useAlerts } from '../hooks/useAlerts'
import { useSystems } from '../hooks/SystemsContext'
import { useAuth } from '../auth/AuthContext'
import { BESZEL_CONSOLE_URL } from '../lib/pb'
import { formatTime } from '../lib/format'
import { isAlertTriggered } from '../lib/metrics'
import StatusDot from '../components/StatusDot'

type AlertsTab = 'rules' | 'history'

export default function AlertsPage() {
  const { alerts, history, loading, error } = useAlerts()
  const { systems } = useSystems()
  const { isServiceAccount } = useAuth()
  const [tab, setTab] = useState<AlertsTab>('rules')

  const systemName = useMemo(() => {
    const m = new Map(systems.map((s) => [s.id, s.name]))
    return (id: string) => m.get(id) ?? id
  }, [systems])

  const showServiceAccountCallout =
    !loading && isServiceAccount && alerts.length === 0 && history.length === 0

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">报警</h1>
          <p className="text-xs text-zinc-500">
            Beszel 中配置的告警规则（<code>alerts</code>）与触发历史（<code>alerts_history</code>）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={BESZEL_CONSOLE_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-emerald-500/50 hover:text-emerald-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-emerald-500/50 dark:hover:text-emerald-300"
          >
            <ExternalLink size={12} />
            Beszel 控制台
          </a>

          <div className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setTab('rules')}
              className={clsx(
                'rounded px-3 py-1 transition',
                tab === 'rules'
                  ? 'bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200',
              )}
            >
              告警规则 ({alerts.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={clsx(
                'rounded px-3 py-1 transition',
                tab === 'history'
                  ? 'bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200',
              )}
            >
              触发历史 ({history.length})
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {showServiceAccountCallout && (
        <div className="rounded-lg border border-amber-300/80 bg-amber-50/70 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <Info size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-2">
              <div className="font-medium">当前使用只读服务账号登录，未查到告警记录</div>
              <p className="text-xs leading-relaxed text-amber-800/90 dark:text-amber-300/90">
                Beszel 的 <code>alerts</code> 与 <code>alerts_history</code> 集合默认按用户隔离（PocketBase 规则为{' '}
                <code>user = @request.auth.id</code>），只读服务账号可能无法看到其他管理员创建的个人告警规则。如需查看或管理完整告警，可直接前往 Beszel 官方控制台（支持 SSO），或按需切换个人 / 管理员账号登录。
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={BESZEL_CONSOLE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-500"
                >
                  <ExternalLink size={12} />
                  打开 Beszel 控制台
                </a>
                <Link
                  to="/login"
                  state={{ from: '/alerts' }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/70 bg-white/80 px-3 py-1.5 text-xs font-medium text-amber-900 transition hover:bg-white dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-zinc-800"
                >
                  <LogIn size={12} />
                  切换密码账号登录（可选）
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-sm text-zinc-500">加载中…</div>
      ) : tab === 'rules' ? (
        alerts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-300 p-12 text-center text-sm text-zinc-500 dark:border-zinc-800">
            暂无告警规则
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50">
            <table className="w-full text-sm">
              <thead className="bg-zinc-100 text-left text-xs text-zinc-600 dark:bg-zinc-900/60 dark:text-zinc-500">
                <tr>
                  <th className="px-3 py-2">状态</th>
                  <th className="px-3 py-2">主机</th>
                  <th className="px-3 py-2">规则</th>
                  <th className="px-3 py-2">阈值</th>
                  <th className="px-3 py-2">持续时间</th>
                  <th className="px-3 py-2">更新时间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {alerts.map((a) => {
                  const firing = isAlertTriggered(a)
                  const ts =
                    a.pending_since ||
                    (typeof a.triggered === 'string' ? a.triggered : a.updated)
                  return (
                    <tr
                      key={a.id}
                      className={clsx(
                        'hover:bg-zinc-50 dark:hover:bg-zinc-900/40',
                        firing && 'bg-red-50/40 dark:bg-red-950/15',
                      )}
                    >
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center gap-2">
                          <StatusDot status={firing ? 'down' : 'up'} />
                          <span className="text-xs text-zinc-600 dark:text-zinc-400">
                            {firing ? '触发中' : '正常'}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <Link
                          to={`/servers/${a.system}`}
                          className="text-zinc-700 hover:text-emerald-600 dark:text-zinc-300 dark:hover:text-emerald-400"
                        >
                          {systemName(a.system)}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-zinc-800 dark:text-zinc-200">
                        {a.name}
                      </td>
                      <td className="px-3 py-2 font-mono text-zinc-800 dark:text-zinc-300">
                        {a.value !== undefined && a.value !== null ? a.value : '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-zinc-600 dark:text-zinc-400">
                        {a.min !== undefined && a.min > 0 ? `${a.min}m` : '—'}
                      </td>
                      <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400">
                        {formatTime(ts)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      ) : history.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 p-12 text-center text-sm text-zinc-500 dark:border-zinc-800">
          暂无触发历史
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/50">
          <table className="w-full text-sm">
            <thead className="bg-zinc-100 text-left text-xs text-zinc-600 dark:bg-zinc-900/60 dark:text-zinc-500">
              <tr>
                <th className="px-3 py-2">状态</th>
                <th className="px-3 py-2">主机</th>
                <th className="px-3 py-2">规则</th>
                <th className="px-3 py-2">触发值</th>
                <th className="px-3 py-2">触发时间</th>
                <th className="px-3 py-2">恢复时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {history.map((h) => {
                const ongoing = !h.resolved
                return (
                  <tr
                    key={h.id}
                    className={clsx(
                      'hover:bg-zinc-50 dark:hover:bg-zinc-900/40',
                      ongoing && 'bg-red-50/40 dark:bg-red-950/15',
                    )}
                  >
                    <td className="px-3 py-2">
                      <span
                        className={clsx(
                          'rounded px-1.5 py-0.5 text-xs font-medium',
                          ongoing
                            ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                        )}
                      >
                        {ongoing ? '触发中' : '已恢复'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        to={`/servers/${h.system}`}
                        className="text-zinc-700 hover:text-emerald-600 dark:text-zinc-300 dark:hover:text-emerald-400"
                      >
                        {systemName(h.system)}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-zinc-800 dark:text-zinc-200">
                      {h.name}
                      {h.monitor_name && (
                        <span className="ml-1.5 font-mono text-xs text-zinc-500">
                          ({h.monitor_name})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-zinc-800 dark:text-zinc-300">
                      {h.value !== undefined && h.value !== null
                        ? h.value.toFixed(2)
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400">
                      {formatTime(h.created)}
                    </td>
                    <td className="px-3 py-2 text-zinc-600 dark:text-zinc-400">
                      {ongoing ? '进行中' : formatTime(h.resolved)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
