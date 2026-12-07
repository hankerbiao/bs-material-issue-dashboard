import { useEffect, useState } from "react";
import { api } from "@/api/client";
import { APP_VERSION, SYSTEM_OWNER, type UsagePageKey, type User } from "@/types";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { CopyIcon, HistoryIcon, InfoIcon, KeyIcon, ShieldIcon, UsersIcon } from "@/components/Icons";
import { UsersPage } from "@/pages/UsersPage";
import { UsageRecordsPanel } from "@/components/UsageRecordsPanel";
import { useToast } from "./Toast";

type SettingsSection = "users" | "usage" | "security" | "about";
const settingsUsagePageKeys: Record<SettingsSection, UsagePageKey> = {
  users: "settings.users",
  usage: "settings.usage",
  security: "settings.security",
  about: "settings.about",
};

interface SystemSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUser: User;
  onOpenChangePassword: () => void;
}

export function SystemSettingsDialog({
  open,
  onOpenChange,
  currentUser,
  onOpenChangePassword,
}: SystemSettingsDialogProps) {
  const toast = useToast();
  const isAdmin = currentUser.role === "admin";
  const [section, setSection] = useState<SettingsSection>(isAdmin ? "users" : "security");

  useEffect(() => {
    if (open) {
      const defaultSection: SettingsSection = isAdmin ? "users" : "security";
      setSection(defaultSection);
      void api.trackPageUsage(settingsUsagePageKeys[defaultSection]).catch(() => {});
    }
  }, [open, isAdmin]);

  const navItems: {
    key: SettingsSection;
    label: string;
    desc: string;
    icon: React.ReactNode;
    adminOnly?: boolean;
  }[] = [
    {
      key: "users",
      label: "账号与权限",
      desc: "用户创建、角色与密码重置",
      icon: <UsersIcon size={15} />,
      adminOnly: true,
    },
    {
      key: "usage",
      label: "使用记录",
      desc: "页面访问与账号活跃情况",
      icon: <HistoryIcon size={15} />,
      adminOnly: true,
    },
    {
      key: "security",
      label: "安全与密码",
      desc: "当前账号与登录安全",
      icon: <ShieldIcon size={15} />,
    },
    {
      key: "about",
      label: "系统信息",
      desc: "版本与系统负责人",
      icon: <InfoIcon size={15} />,
    },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || isAdmin);

  async function copyText(label: string, val: string) {
    try {
      await navigator.clipboard.writeText(val);
      toast.push("success", `已复制${label}`, val);
    } catch {
      toast.push("info", label, val);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="系统设置"
      description="统一管理平台账号、使用情况、登录安全与系统信息"
      width={1020}
    >
      <div className="settings-layout">
        <aside className="settings-sidebar" aria-label="设置分类">
          {visibleNav.map((item) => (
            <button
              key={item.key}
              type="button"
              className="settings-nav-item"
              data-active={section === item.key || undefined}
              onClick={() => {
                setSection(item.key);
                void api.trackPageUsage(settingsUsagePageKeys[item.key]).catch(() => {});
              }}
            >
              <span className="settings-nav-icon">{item.icon}</span>
              <span className="settings-nav-text">
                <strong>{item.label}</strong>
                <span>{item.desc}</span>
              </span>
            </button>
          ))}
        </aside>

        <div className="settings-panel">
          {section === "users" && isAdmin && (
            <UsersPage currentUser={currentUser} embedded />
          )}

          {section === "usage" && isAdmin && <UsageRecordsPanel />}

          {section === "security" && (
            <div className="settings-simple-pane">
              <div className="settings-section-head">
                <div>
                  <h3 className="settings-section-title">安全与密码</h3>
                  <p className="settings-section-desc">
                    查看当前登录身份并定期更新密码以保障数据录入安全
                  </p>
                </div>
              </div>

              <Card>
                <CardContent className="settings-security-card">
                  <div className="settings-card-row">
                    <div className="user-cell">
                      <Avatar
                        name={currentUser.display_name}
                        seed={currentUser.username}
                        size={40}
                        status="online"
                      />
                      <div>
                        <div className="user-cell-name">
                          {currentUser.display_name}
                          <Badge tone={isAdmin ? "purple" : "neutral"} size="sm">
                            {isAdmin ? "管理员" : "普通用户"}
                          </Badge>
                        </div>
                        <div className="settings-row-desc">
                          账号：@{currentUser.username} · 部门：{currentUser.department || "未分配"}
                        </div>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<KeyIcon />}
                      onClick={onOpenChangePassword}
                    >
                      修改密码
                    </Button>
                  </div>

                  <Separator />

                  <div className="settings-row-desc">
                    当前系统仅启用「账号 + 密码」登录方式，所有密码均通过 bcrypt 不可逆加密存储于本地 SQLite 数据库。
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {section === "about" && (
            <div className="settings-simple-pane">
              <div className="settings-section-head">
                <div>
                  <h3 className="settings-section-title">系统信息</h3>
                  <p className="settings-section-desc">
                    版本说明、技术架构与系统维护负责人联系方式
                  </p>
                </div>
              </div>

              <Card>
                <CardContent className="settings-about-grid">
                  <div className="settings-about-item">
                    <span className="detail-label">系统名称</span>
                    <strong>BS 物料异常问题单录入看板</strong>
                  </div>
                  <div className="settings-about-item">
                    <span className="detail-label">当前版本</span>
                    <Badge tone="info" size="md">{APP_VERSION}</Badge>
                  </div>
                  <div className="settings-about-item">
                    <span className="detail-label">技术栈</span>
                    <span>AffectUI (React 19) + Go + SQLite</span>
                  </div>
                  <div className="settings-about-item">
                    <span className="detail-label">系统负责人</span>
                    <div className="owner-inline-links">
                      {SYSTEM_OWNER.guangquan && (
                        <button
                          type="button"
                          className="owner-chip"
                          onClick={() => copyText("维护团队", SYSTEM_OWNER.guangquan)}
                        >
                          <span>维护团队：{SYSTEM_OWNER.guangquan}</span>
                          <CopyIcon size={12} />
                        </button>
                      )}
                      {SYSTEM_OWNER.email && (
                        <a className="owner-chip" href={`mailto:${SYSTEM_OWNER.email}`}>
                          <span>邮箱：{SYSTEM_OWNER.email}</span>
                        </a>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
