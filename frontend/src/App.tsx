import { Toaster } from "@/components/ui/toaster";
import { Suspense, lazy, useEffect, useMemo, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { api, getToken, registerUnauthorizedHandler, setToken } from "@/api/client";
import { SYSTEM_OWNER, type User } from "@/types";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { CommandMenu, type CommandGroup } from "@/components/ui/command-menu";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip } from "@/components/ui/tooltip";
import { ChangePasswordDialog } from "@/components/ChangePasswordDialog";
import {
  BookOpenIcon,
  BrandLogo,
  DownloadIcon,
  HistoryIcon,
  KeyIcon,
  LogoutIcon,
  MoonIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  SendIcon,
  SettingsIcon,
  SunIcon,
  TableIcon,
} from "@/components/Icons";
import { useToast } from "@/components/Toast";
import { DashboardPage } from "@/pages/DashboardPage";
import { LoginPage } from "@/pages/LoginPage";

const SystemSettingsDialog = lazy(() =>
  import("@/components/SystemSettingsDialog").then((m) => ({ default: m.SystemSettingsDialog }))
);
const PushCenterPage = lazy(() =>
  import("@/pages/PushCenterPage").then((m) => ({ default: m.PushCenterPage }))
);
const IntegrationDocsPage = lazy(() =>
  import("@/pages/IntegrationDocsPage").then((m) => ({ default: m.IntegrationDocsPage }))
);

function AppInner() {
  const toast = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"dashboard" | "push" | "docs">("dashboard");

  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("bs_portal_theme");
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("bs_portal_theme", theme);
  }, [theme]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setUser(null);
      setSettingsOpen(false);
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
    void api.trackPageUsage(activeTab).catch(() => {});
  }, [user, booting, activeTab]);

  // Global ⌘K / Ctrl+K shortcut for CommandMenu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (!user) return;
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [user]);

  const commandGroups: CommandGroup[] = useMemo(
    () => [
      {
        id: "actions",
        label: "高频操作",
        commands: [
          { id: "new-issue", label: "新建问题单", hint: "录入 26 项标准质量字段", icon: <PlusIcon size={15} />, keywords: "create issue 新建 录入" },
          { id: "push-data", label: "推送问题单至第三方", hint: "快选待推送单据与字段并主动推送", icon: <SendIcon size={15} />, keywords: "push webhook 推送 第三方 同步" },
          { id: "import-excel", label: "批量导入 Excel", hint: "上传 .xlsx 模板批量录入", icon: <TableIcon size={15} />, keywords: "import excel 导入" },
          { id: "export-excel", label: "导出 Excel (.xlsx)", hint: "按当前筛选导出标准表格", icon: <DownloadIcon size={15} />, keywords: "export excel 导出" },
        ],
      },
      {
        id: "nav",
        label: "页面导航",
        commands: [
          { id: "nav-dashboard", label: "切换到「问题单看板」", icon: <TableIcon size={15} />, keywords: "dashboard 看板 首页" },
          { id: "nav-push", label: "切换到「推送中心」", hint: "推送记录、失败重试与第三方目标配置", icon: <HistoryIcon size={15} />, keywords: "push logs target 推送中心 记录 配置" },
          { id: "nav-docs", label: "切换到「接入文档」", hint: "第三方 Webhook 协议、验签代码与字段字典", icon: <BookOpenIcon size={15} />, keywords: "docs api webhook 接入文档 接口" },
        ],
      },
      {
        id: "views",
        label: "快速筛选与视图",
        commands: [
          { id: "filter-severe", label: "仅看严重级别异常", hint: "严重度 = 严重", keywords: "severe 严重" },
          { id: "filter-impact", label: "仅看影响交付问题", hint: "交付影响 = 是", keywords: "impact 交付" },
          { id: "filter-open", label: "仅看处理中单据", hint: "状态 = 处理中", keywords: "open 处理中" },
          { id: "toggle-cols", label: "切换精简 7 列 / 全量 26 列", hint: "展开或收起全部列", icon: <TableIcon size={15} />, keywords: "columns 列 视图" },
          { id: "reset-filters", label: "重置所有筛选条件", icon: <RefreshIcon size={15} />, keywords: "reset 清空 重置" },
        ],
      },
      {
        id: "system",
        label: "系统与偏好",
        commands: [
          ...(user?.role === "admin"
            ? [{ id: "open-settings", label: "打开系统设置", hint: "账号管理与 SCADA 采集配置", icon: <SettingsIcon size={15} />, keywords: "settings admin 用户 设置" }]
            : []),
          { id: "toggle-theme", label: theme === "dark" ? "切换为浅色模式" : "切换为深色模式", icon: theme === "dark" ? <SunIcon size={15} /> : <MoonIcon size={15} />, keywords: "theme dark light 主题" },
          { id: "change-pw", label: "修改登录密码", icon: <KeyIcon size={15} />, keywords: "password 密码" },
        ],
      },
    ],
    [user?.role, theme]
  );

  function runCommand(id: string) {
    setCmdOpen(false);
    if (id === "open-settings") {
      setSettingsOpen(true);
    } else if (id === "toggle-theme") {
      toggleTheme();
    } else if (id === "change-pw") {
      setPwOpen(true);
    } else if (id === "nav-dashboard") {
      setActiveTab("dashboard");
    } else if (id === "nav-push") {
      setActiveTab("push");
    } else if (id === "nav-docs") {
      setActiveTab("docs");
    } else {
      if (activeTab !== "dashboard") {
        setActiveTab("dashboard");
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent("bs:cmd", { detail: id }));
        }, 60);
      } else {
        window.dispatchEvent(new CustomEvent("bs:cmd", { detail: id }));
      }
    }
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setSettingsOpen(false);
    toast.push("info", "已安全退出登录");
  }

  function toggleTheme(e?: MouseEvent<HTMLElement>) {
    const next: "light" | "dark" = theme === "dark" ? "light" : "dark";
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
    };

    // 优先使用 View Transitions API，从点击按钮位置平滑扩散渐变切换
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
              duration: 900,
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

    // 降级方案：全局平滑 CSS 渐变过渡
    document.documentElement.classList.add("theme-transitioning");
    setTheme(next);
    window.setTimeout(() => {
      document.documentElement.classList.remove("theme-transitioning");
    }, 820);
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
          toast.push("success", `欢迎回来，${u.display_name}`, "已进入 BS 物料异常问题单工作台");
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
            <div className="navbar-brand">
              <BrandLogo size={34} />
              <div className="brand-text-group">
                <span className="brand-title">BS 物料异常问题单看板</span>
                <span className="brand-sub">Quality Issue Intake &amp; Tracking</span>
              </div>
            </div>

            <nav className="navbar-tabs" aria-label="主导航">
              <button
                type="button"
                className="navbar-tab"
                data-active={activeTab === "dashboard" || undefined}
                onClick={() => setActiveTab("dashboard")}
              >
                <TableIcon size={14} />
                <span>问题单看板</span>
              </button>
              <button
                type="button"
                className="navbar-tab"
                data-active={activeTab === "push" || undefined}
                onClick={() => setActiveTab("push")}
              >
                <HistoryIcon size={14} />
                <span>推送中心</span>
              </button>
              <button
                type="button"
                className="navbar-tab"
                data-active={activeTab === "docs" || undefined}
                onClick={() => setActiveTab("docs")}
              >
                <BookOpenIcon size={14} />
                <span>接入文档</span>
              </button>
            </nav>
          </div>

          <div className="navbar-right">
            <button
              type="button"
              className="cmd-trigger"
              onClick={() => setCmdOpen(true)}
              aria-label="打开快捷命令面板"
            >
              <SearchIcon size={14} />
              <span>快捷命令</span>
              <Kbd keys={["mod", "K"]} size="sm" />
            </button>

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

            <DropdownMenu
              align="end"
              width={230}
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
        {activeTab === "dashboard" && <DashboardPage onNavigate={setActiveTab} />}
        {activeTab !== "dashboard" && (
          <Suspense
            fallback={
              <div className="push-inline-loading" style={{ padding: "64px 0" }}>
                <Spinner size={20} /> 正在加载页面...
              </div>
            }
          >
            {activeTab === "push" && <PushCenterPage currentUser={user} onNavigate={setActiveTab} />}
            {activeTab === "docs" && <IntegrationDocsPage onNavigate={setActiveTab} />}
          </Suspense>
        )}
      </main>

      <aside className="owner-corner-badge dashboard-owner-corner" aria-label="测试阶段反馈">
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
            {SYSTEM_OWNER.guangquan}
          </button>
        </Tooltip>
      </aside>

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

      {cmdOpen && (
        <div
          className="cmd-overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCmdOpen(false);
          }}
        >
          <CommandMenu
            groups={commandGroups}
            placeholder="输入命令或关键词（如：新建、导入、导出、严重、主题）..."
            autoFocus
            onRun={runCommand}
            onClose={() => setCmdOpen(false)}
          />
        </div>
      )}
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
