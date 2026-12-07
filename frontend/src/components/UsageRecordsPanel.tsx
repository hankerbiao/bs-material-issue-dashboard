import { useCallback, useEffect, useState } from "react";
import { api } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefreshIcon } from "@/components/Icons";
import type { OperationsUsage } from "@/types";

function formatVisitedAt(value: string) {
  if (!value) return "—";
  const date = new Date(value.replace(" ", "T"));
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

export function UsageRecordsPanel() {
  const [days, setDays] = useState<7 | 30>(30);
  const [usage, setUsage] = useState<OperationsUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadUsage = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setUsage(await api.getOperationsUsage(days));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载使用记录失败");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  const maxPageViews = Math.max(1, ...(usage?.page_stats.map((item) => item.views) ?? []));
  const visitedPageCount = usage?.page_stats.filter((item) => item.views > 0).length ?? 0;
  const pageCount = usage?.page_stats.length ?? 0;

  return (
    <div className="usage-panel">
      <div className="settings-section-head">
        <div>
          <h3 className="settings-section-title">用户使用情况</h3>
          <p className="settings-section-desc">查看账号访问了哪些页面、访问频次与最近使用时间</p>
        </div>
        <div className="usage-toolbar">
          <div className="usage-period-control" role="group" aria-label="统计周期">
            {([7, 30] as const).map((period) => (
              <button
                key={period}
                type="button"
                className="usage-period-button"
                data-active={days === period || undefined}
                aria-pressed={days === period}
                onClick={() => setDays(period)}
              >
                近 {period} 天
              </button>
            ))}
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshIcon size={14} />}
            loading={loading}
            onClick={() => void loadUsage()}
          >
            刷新
          </Button>
        </div>
      </div>

      {error && <div className="usage-error" role="alert">{error}</div>}

      {loading && !usage ? (
        <div className="usage-loading">正在加载使用记录…</div>
      ) : usage ? (
        <>
          <div className="usage-metrics-grid">
            <div className="usage-metric-card">
              <span>页面访问</span>
              <strong>{usage.total_page_views.toLocaleString("zh-CN")}</strong>
              <small>近 {days} 天累计</small>
            </div>
            <div className="usage-metric-card">
              <span>活跃账号</span>
              <strong>{usage.active_users}<small> / {usage.total_users}</small></strong>
              <small>统计周期内有页面访问</small>
            </div>
            <div className="usage-metric-card">
              <span>有访问记录的页面</span>
              <strong>{visitedPageCount}<small> / {pageCount}</small></strong>
              <small>按系统功能页面统计</small>
            </div>
          </div>

          <div className="usage-insight-grid">
            <section className="usage-card" aria-labelledby="usage-pages-heading">
              <div className="usage-card-head">
                <div>
                  <h4 id="usage-pages-heading">页面访问分布</h4>
                  <p>按页面查看访问次数与覆盖账号</p>
                </div>
              </div>
              {usage.total_page_views === 0 ? (
                <div className="usage-empty">所选周期内暂无页面访问记录</div>
              ) : (
                <div className="usage-page-list">
                  {usage.page_stats.map((page) => (
                    <div className="usage-page-row" key={page.page_key}>
                      <div className="usage-page-meta">
                        <strong>{page.label}</strong>
                        <span>{page.views.toLocaleString("zh-CN")} 次 · {page.users} 个账号</span>
                      </div>
                      <div
                        className="usage-page-track"
                        role="progressbar"
                        aria-label={`${page.label}访问占比`}
                        aria-valuemin={0}
                        aria-valuemax={maxPageViews}
                        aria-valuenow={page.views}
                      >
                        <span style={{ width: `${(page.views / maxPageViews) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="usage-card" aria-labelledby="usage-recent-heading">
              <div className="usage-card-head">
                <div>
                  <h4 id="usage-recent-heading">最近页面访问</h4>
                  <p>最近 40 条访问记录</p>
                </div>
              </div>
              {usage.recent_visits.length === 0 ? (
                <div className="usage-empty">暂无访问记录</div>
              ) : (
                <div className="usage-recent-list">
                  {usage.recent_visits.map((visit) => (
                    <div className="usage-recent-row" key={visit.id}>
                      <div className="usage-recent-user">
                        <strong>{visit.display_name || visit.username}</strong>
                        <span>@{visit.username} · {visit.department || "未分配部门"}</span>
                      </div>
                      <Badge tone="neutral" size="sm">{visit.page_label}</Badge>
                      <time>{formatVisitedAt(visit.visited_at)}</time>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="usage-card" aria-labelledby="usage-users-heading">
            <div className="usage-card-head">
              <div>
                <h4 id="usage-users-heading">账号使用记录</h4>
                <p>包含已停用账号；没有访问记录的账号也会列出</p>
              </div>
            </div>
            <div className="usage-table-wrap">
              <table className="usage-table">
                <thead>
                  <tr>
                    <th scope="col">账号</th>
                    <th scope="col">部门</th>
                    <th scope="col">访问次数</th>
                    <th scope="col">访问页面</th>
                    <th scope="col">最近访问</th>
                    <th scope="col">状态</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.user_stats.map((user) => (
                    <tr key={user.user_id}>
                      <td>
                        <strong>{user.display_name || user.username}</strong>
                        <span className="usage-account-name">@{user.username}</span>
                      </td>
                      <td>{user.department || "未分配"}</td>
                      <td>{user.page_views.toLocaleString("zh-CN")}</td>
                      <td>{user.pages_visited} / {pageCount}</td>
                      <td>{formatVisitedAt(user.last_visited_at)}</td>
                      <td>
                        <Badge tone={user.active ? "success" : "neutral"} size="sm">
                          {user.active ? "已启用" : "已停用"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                  {usage.user_stats.length === 0 && (
                    <tr><td className="usage-empty-cell" colSpan={6}>暂无账号记录</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <p className="usage-privacy-note">
            页面访问从功能上线后开始累计；仅记录账号、页面和访问时间，不记录 IP 或停留时长。
          </p>
        </>
      ) : null}
    </div>
  );
}
