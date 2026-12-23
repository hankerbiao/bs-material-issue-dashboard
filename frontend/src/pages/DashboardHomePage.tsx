import { useEffect, useState } from "react";
import { api } from "@/api/client";
import type { DashboardDefinition, DashboardPreset } from "@/dashboards/registry";
import type { InspectionStats, User } from "@/types";
import type { MaterialIssueStats } from "@/types/material-issue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PlusIcon } from "@/components/Icons";

type DashboardHomePageProps = {
  user: User;
  dashboards: DashboardDefinition[];
  onOpenDashboard: (id: string, preset?: DashboardPreset) => void;
};

export function DashboardHomePage({ user, dashboards, onOpenDashboard }: DashboardHomePageProps) {
  const [iqcStats, setIqcStats] = useState<InspectionStats | null>(null);
  const [issueStats, setIssueStats] = useState<MaterialIssueStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.allSettled([api.getStats(), api.getMaterialIssueStats()])
      .then(([iqcRes, issueRes]) => {
        if (!active) return;
        if (iqcRes.status === "fulfilled") setIqcStats(iqcRes.value);
        if (issueRes.status === "fulfilled") setIssueStats(issueRes.value);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const passRate = iqcStats && iqcStats.total > 0 ? Math.round((iqcStats.pass_count / iqcStats.total) * 100) : 0;

  return (
    <section className="dashboard-home anim-fade-up" aria-labelledby="dashboard-home-title">
      <header className="dashboard-home__hero">
        <div className="dashboard-home__intro">
          <div className="dashboard-home__greeting-row">
            <h1 className="dashboard-home__title" id="dashboard-home-title">
              你好，{user.display_name}
            </h1>
            {user.department && (
              <Badge tone="neutral" size="sm">
                {user.department}
              </Badge>
            )}
          </div>
          <p className="dashboard-home__description">
            请选择需要进入的独立数据看板或表单工作空间。各空间数据独立维护、互不干扰。
          </p>
        </div>
      </header>

      <div className="dashboard-home__grid">
        {dashboards.map(({ id, title, category, description, icon: Icon }) => {
          const isIqc = id === "incoming-inspection";
          return (
            <article key={id} className="workspace-hub-card">
              <div className="workspace-hub-card__head">
                <span className="dashboard-card__icon" aria-hidden="true">
                  <Icon size={20} />
                </span>
                <div className="workspace-hub-card__titles">
                  <span className="dashboard-card__category">{category}</span>
                  <h2 className="dashboard-card__title">{title}</h2>
                </div>
                {!isIqc && issueStats && issueStats.deliveryImpactCount > 0 && (
                  <Badge tone="danger" size="sm">
                    {issueStats.deliveryImpactCount} 条影响交付
                  </Badge>
                )}
              </div>

              <p className="dashboard-card__description">{description}</p>

              {/* Independent per-workspace live stats */}
              <div className="workspace-mini-stats">
                {isIqc ? (
                  <>
                    <div className="workspace-mini-stat">
                      <span>累计记录</span>
                      {loading ? (
                        <Skeleton width={48} height={20} />
                      ) : (
                        <strong className="mono">{iqcStats ? iqcStats.total.toLocaleString("zh-CN") : "—"}</strong>
                      )}
                    </div>
                    <div className="workspace-mini-stat">
                      <span>综合良率</span>
                      {loading ? (
                        <Skeleton width={48} height={20} />
                      ) : (
                        <strong className="mono workspace-mini-stat--success">
                          {iqcStats ? `${passRate}%` : "—"}
                        </strong>
                      )}
                    </div>
                    <div className="workspace-mini-stat">
                      <span>不良 Fail</span>
                      {loading ? (
                        <Skeleton width={40} height={20} />
                      ) : (
                        <strong className="mono workspace-mini-stat--danger">
                          {iqcStats ? iqcStats.fail_count.toLocaleString("zh-CN") : "—"}
                        </strong>
                      )}
                    </div>
                    <div className="workspace-mini-stat">
                      <span>升级 MRB</span>
                      {loading ? (
                        <Skeleton width={40} height={20} />
                      ) : (
                        <strong className="mono workspace-mini-stat--warn">
                          {iqcStats ? iqcStats.mrb_count.toLocaleString("zh-CN") : "—"}
                        </strong>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="workspace-mini-stat">
                      <span>累计问题单</span>
                      {loading ? (
                        <Skeleton width={48} height={20} />
                      ) : (
                        <strong className="mono">{issueStats ? issueStats.total.toLocaleString("zh-CN") : "—"}</strong>
                      )}
                    </div>
                    <div className="workspace-mini-stat">
                      <span>草稿 draft</span>
                      {loading ? (
                        <Skeleton width={40} height={20} />
                      ) : (
                        <strong className="mono">{issueStats ? issueStats.draftCount.toLocaleString("zh-CN") : "—"}</strong>
                      )}
                    </div>
                    <div className="workspace-mini-stat">
                      <span>处理中</span>
                      {loading ? (
                        <Skeleton width={40} height={20} />
                      ) : (
                        <strong className="mono workspace-mini-stat--warn">
                          {issueStats ? issueStats.openCount.toLocaleString("zh-CN") : "—"}
                        </strong>
                      )}
                    </div>
                    <div className="workspace-mini-stat">
                      <span>已结案</span>
                      {loading ? (
                        <Skeleton width={40} height={20} />
                      ) : (
                        <strong className="mono workspace-mini-stat--success">
                          {issueStats ? issueStats.closedCount.toLocaleString("zh-CN") : "—"}
                        </strong>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="workspace-hub-card__actions">
                <Button variant="primary" size="sm" onClick={() => onOpenDashboard(id)}>
                  {isIqc ? "进入来料检验看板 →" : "查看物料问题单列表 →"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<PlusIcon size={14} />}
                  onClick={() => onOpenDashboard(id, { openCreate: true })}
                >
                  {isIqc ? "新建检验记录" : "直接创建问题单"}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
