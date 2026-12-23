import { Toaster } from "@/components/ui/toaster";
import { Suspense, lazy, useCallback, useEffect, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { api, getToken, registerUnauthorizedHandler, setToken } from "@/api/client";
import { APP_VERSION, SYSTEM_OWNER, type User } from "@/types";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip } from "@/components/ui/tooltip";
import { ChangePasswordDialog } from "@/components/ChangePasswordDialog";
import {
  BrandLogo,
  CopyIcon,
  KeyIcon,
  LogoutIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
} from "@/components/Icons";
import { useToast } from "@/components/Toast";
import { DASHBOARDS, type DashboardPreset } from "@/dashboards/registry";
import { DashboardHomePage } from "@/pages/DashboardHomePage";
import { LoginPage } from "@/pages/LoginPage";

const SystemSettingsDialog = lazy(() =>
  import("@/components/SystemSettingsDialog").then((m) => ({ default: m.SystemSettingsDialog }))
);

function parseDashboardHash(): string | null {
  const hash = window.location.hash.replace(/^#\/?/, "").trim();
  if (!hash) return null;
  return DASHBOARDS.some((d) => d.id === hash) ? hash : null;
}

function AppInner() {
  const toast = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [activeDashboardId, setActiveDashboardId] = useState<string | null>(() => parseDashboardHash());
  const [dashboardPreset, setDashboardPreset] = useState<DashboardPreset | null>(null);
  const activeDashboard = DASHBOARDS.find((dashboard) => dashboard.id === activeDashboardId);
  const ActiveDashboard = activeDashboard?.component;

  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("bs_portal_theme");
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  const navigateDashboard = useCallback((id: string | null, preset?: DashboardPreset | null) => {
    setActiveDashboardId(id);
    setDashboardPreset(preset ?? null);
    const nextHash = id ? `#${id}` : "";
    if (window.location.hash !== nextHash) {
      if (nextHash) {
        window.history.pushState(null, "", nextHash);
      } else {
        window.history.pushState(null, "", window.location.pathname + window.location.search);
      }
    }
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setActiveDashboardId(parseDashboardHash());
      setDashboardPreset(null);
    };
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("popstate", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("popstate", onHashChange);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("bs_portal_theme", theme);
  }, [theme]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setUser(null);
      setSettingsOpen(false);
      setActiveDashboardId(null);
      setDashboardPreset(null);
    });

    const token = getToken();
    if (!token) {
      setBooting(false);
      return;
    }
    api
      .me()
      .then((u) => setUser(u))
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  useEffect(() => {
    if (!user || booting) return;
    void api.trackPageUsage("dashboard").catch(() => {});
  }, [user, booting]);

  function handleLogout() {
    setToken(null);
    setUser(null);
    setSettingsOpen(false);
    navigateDashboard(null);
    toast.push("info", "已安全退出登录");
  }

  function toggleTheme(e?: MouseEvent<HTMLElement>) {
    const next: "light" | "dark" = theme === "dark" ? "light" : "dark";
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
    };

    if (!reducedMotion && typeof doc.startViewTransition === "function") {
      const rect = e?.currentTarget?.getBoundingClientRect();
      const x = rect ? rect.left + rect.width / 2 : e?.clientX ?? window.innerWidth - 40;
      const y = rect ? rect.top + rect.height / 2 : e?.clientY ?? 30;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      document.documentElement.classList.add("theme-vt-active");
      const transition = doc.startViewTransition(() => {
        flushSync(() => {
          setTheme(next);
        });
        document.documentElement.dataset.theme = next;
      });

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 720,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            }
          );
        })
        .catch(() => {});

      transition.finished.finally(() => {
        document.documentElement.classList.remove("theme-vt-active");
      });
      return;
    }

    document.documentElement.classList.add("theme-transitioning");
    setTheme(next);
    window.setTimeout(() => {
      document.documentElement.classList.remove("theme-transitioning");
    }, 640);
  }

  if (booting) {
    return (
      <div className="boot-screen">
        <Spinner size={24} label="正在加载工作台" />
        <span>正在验证登录状态...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        theme={theme}
        onToggleTheme={toggleTheme}
        onSuccess={(u) => {
          setUser(u);
          toast.push("success", `欢迎回来，${u.display_name}`, "已进入质量数据看板工作台");
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <div className="app-backdrop app-backdrop--static" aria-hidden="true" />

      <header className="app-navbar">
        <div className="navbar-inner">
          <div className="navbar-left">
            <button
              type="button"
              className="navbar-brand"
              aria-label="返回看板工作台首页"
              onClick={() => navigateDashboard(null)}
            >
              <BrandLogo size={32} />
              <div className="brand-text-group">
                <span className="brand-title">质量数据工作台</span>
                <span className="brand-sub">IQC · BDMI Portal</span>
              </div>
            </button>

            <span className="navbar-sep" aria-hidden="true" />

            <nav className="navbar-nav" aria-label="看板切换">
              <button
                type="button"
                className="navbar-nav-item"
                data-active={activeDashboardId === null || undefined}
                aria-current={activeDashboardId === null ? "page" : undefined}
                onClick={() => navigateDashboard(null)}
              >
                工作台
              </button>
              {DASHBOARDS.map((d) => {
                const Icon = d.icon;
                const isActive = activeDashboardId === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    className="navbar-nav-item"
                    data-active={isActive || undefined}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => navigateDashboard(d.id)}
                  >
                    <span className="navbar-nav-icon" aria-hidden="true">
                      <Icon size={14} />
                    </span>
                    <span className="navbar-nav-label-full">{d.title}</span>
                    <span className="navbar-nav-label-short">{d.shortTitle}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="navbar-right">
            <Tooltip content={theme === "dark" ? "切换浅色主题" : "切换深色主题"}>
              <IconButton
                icon={
                  <span className="theme-icon-swap" key={theme}>
                    {theme === "dark" ? <SunIcon /> : <MoonIcon />}
                  </span>
                }
                label={theme === "dark" ? "切换浅色主题" : "切换深色主题"}
                variant="ghost"
                size="sm"
                onClick={toggleTheme}
              />
            </Tooltip>

            <DropdownMenu
              align="end"
              width={236}
              header={
                <div className="profile-menu-header">
                  <Avatar name={user.display_name} seed={user.username} size={32} status="online" />
                  <div className="profile-menu-meta">
                    <strong>{user.display_name}</strong>
                    <span>@{user.username} · {user.department || "未分配部门"}</span>
                  </div>
                </div>
              }
              trigger={({ triggerProps }) => (
                <button type="button" className="profile-trigger" {...triggerProps}>
                  <Avatar name={user.display_name} seed={user.username} size={24} status="online" />
                  <span className="profile-trigger-name">{user.display_name}</span>
                  <Badge tone={user.role === "admin" ? "purple" : "neutral"} size="sm">
                    {user.role === "admin" ? "管理员" : "成员"}
                  </Badge>
                </button>
              )}
              items={[
                ...(user.role === "admin"
                  ? [
                      {
                        label: "系统设置",
                        icon: <SettingsIcon size={15} />,
                        onSelect: () => setSettingsOpen(true),
                      },
                    ]
                  : []),
                {
                  label: "修改登录密码",
                  icon: <KeyIcon />,
                  onSelect: () => setPwOpen(true),
                },
                {
                  label: "退出登录",
                  icon: <LogoutIcon />,
                  danger: true,
                  divider: true,
                  onSelect: handleLogout,
                },
              ]}
            />
          </div>
        </div>
      </header>

      <main className="app-main">
        {ActiveDashboard ? (
          <ActiveDashboard
            onBackToDashboards={() => navigateDashboard(null)}
            isAdmin={user?.role === "admin"}
            initialPreset={dashboardPreset}
            onPresetConsumed={() => setDashboardPreset(null)}
          />
        ) : (
          <DashboardHomePage
            user={user}
            dashboards={DASHBOARDS}
            onOpenDashboard={(id, preset) => navigateDashboard(id, preset)}
          />
        )}
      </main>

      <footer className="app-footer" aria-label="系统信息与反馈">
        <div className="app-footer__inner">
          <span className="app-footer__meta">
            质量数据工作台 · <span className="mono">{APP_VERSION}</span>
          </span>
          <div className="app-footer__feedback">
            <span>测试阶段 · 有问题请通过光圈联系</span>
            <Tooltip content="点击复制光圈号">
              <button
                type="button"
                className="owner-corner-link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(SYSTEM_OWNER.guangquan);
                    toast.push("success", "已复制光圈号", SYSTEM_OWNER.guangquan);
                  } catch {
                    toast.push("info", "光圈号", SYSTEM_OWNER.guangquan);
                  }
                }}
              >
                <span>{SYSTEM_OWNER.guangquan}</span>
                <CopyIcon size={12} />
              </button>
            </Tooltip>
          </div>
        </div>
      </footer>

      {user.role === "admin" && settingsOpen && (
        <Suspense fallback={null}>
          <SystemSettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            currentUser={user}
            onOpenChangePassword={() => setPwOpen(true)}
          />
        </Suspense>
      )}

      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
    </div>
  );
}

export default function App() {
  return (
    <>
      <AppInner />
      <Toaster position="bottom-right" duration={3600} visibleToasts={4} label="通知" />
    </>
  );
}
