import { LightStrands } from "@/components/backgrounds/effects/light-strands";
import { useState, type FormEvent, type MouseEvent } from "react";
import { api, setToken } from "@/api/client";
import { APP_VERSION, SYSTEM_OWNER, type User } from "@/types";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { IconButton } from "@/components/ui/icon-button";
import { TextField } from "@/components/ui/text-field";
import { BrandLogo, KeyIcon, MoonIcon, ShieldIcon, SunIcon, UsersIcon } from "@/components/Icons";

interface LoginPageProps {
  theme: "light" | "dark";
  onToggleTheme: (e?: MouseEvent<HTMLElement>) => void;
  onSuccess: (user: User) => void;
}

const SAVED_USER_KEY = "bs_portal_saved_username";

export function LoginPage({ theme, onToggleTheme, onSuccess }: LoginPageProps) {
  const [username, setUsername] = useState(() => localStorage.getItem(SAVED_USER_KEY) || "admin");
  const [password, setPassword] = useState(() => {
    const saved = localStorage.getItem(SAVED_USER_KEY);
    return !saved || saved === "admin" ? "admin123" : "";
  });
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem(SAVED_USER_KEY)));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState({ username: false, password: false });

  const [submitted, setSubmitted] = useState(false);
  const account = username.trim();
  const usernameError = submitted && !account
    ? "请输入登录账号"
    : (submitted || touched.username) && account && account.length < 3
      ? "账号至少 3 个字符"
      : null;
  const passwordError = submitted && !password
    ? "请输入登录密码"
    : (submitted || touched.password) && password && password.length < 6
      ? "密码至少 6 位"
      : null;
  const canSubmit = account.length >= 3 && password.length >= 6 && !loading;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!canSubmit) return;

    setLoading(true);
    setError(null);
    try {
      const res = await api.login(account, password);
      setToken(res.token);
      if (remember) {
        localStorage.setItem(SAVED_USER_KEY, account);
      } else {
        localStorage.removeItem(SAVED_USER_KEY);
      }
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败，请检查账号密码");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-backdrop" aria-hidden="true">
        <span className="aurora-orb aurora-orb--1" />
        <span className="aurora-orb aurora-orb--2" />
        <span className="aurora-orb aurora-orb--3" />
        <div className="login-light-strands">
          <LightStrands
            colors={["#345a9b", "#5d9fdb", "#706ed8"]}
            background={theme === "dark" ? "#0c0d10" : "#d5e0f2"}
            speed={0.4}
          />
        </div>
      </div>

      <div className="login-topbar">
        <div className="login-brand-mini">
          <BrandLogo size={34} />
          <span className="brand-title">质量数据工作台</span>
          <Badge tone="info" size="sm">{APP_VERSION}</Badge>
        </div>
        <IconButton
          icon={
            <span className="theme-icon-swap" key={theme}>
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </span>
          }
          label={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
          variant="secondary"
          size="sm"
          onClick={onToggleTheme}
        />
      </div>

      <main className="login-grid">
        <section className="login-hero anim-fade-up">
          <div className="hero-pill">
            <Badge tone="success" live size="md">
              IQC 来料检验 · MRB 协同 · BDMI 问题单
            </Badge>
          </div>
          <h1 className="hero-title">
            质量检验与问题协同
            <br />
            一体化数据工作台
          </h1>
          <p className="hero-desc">
            严格遵循 16 项标准来料检验字段规范，支持 Excel 批量导入导出、MRB 处置追踪与物料问题单快速创建。
          </p>

          <div className="hero-tags">
            <Badge tone="info" size="md" dot>16 项标准字段</Badge>
            <Badge tone="info" size="md" dot>MRB 闭环追踪</Badge>
            <Badge tone="info" size="md" dot>BDMI 问题单创建</Badge>
          </div>
        </section>

        <section className="login-panel anim-fade-up anim-delay-1">
          <Card className="login-card-shell">
            <CardHeader
              icon={
                <span className="login-shield-icon">
                  <ShieldIcon size={18} />
                </span>
              }
              title="登录工作台"
              description="使用已开通的内部账号登录"
              titleAs="h2"
            />
            <CardContent>
              <form className="login-form-stack" onSubmit={handleSubmit} noValidate>
                <TextField
                  label="登录账号"
                  prefix={<UsersIcon size={16} />}
                  name="username"
                  autoComplete="username"
                  placeholder="请输入用户名"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError(null);
                  }}
                  onBlur={() => setTouched((t) => ({ ...t, username: true }))}
                  error={usernameError}
                  clearable
                  size="lg"
                  required
                />

                <TextField
                  label="登录密码"
                  prefix={<KeyIcon size={16} />}
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  placeholder="请输入密码"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                  error={passwordError || (error && <span role="alert">{error}</span>)}
                  size="lg"
                  required
                />

                <div className="login-options-row">
                  <Checkbox
                    label="记住登录账号"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={loading}
                  className="full-width login-submit"
                >
                  {loading ? "正在验证身份..." : "进入工作台"}
                </Button>
              </form>
            </CardContent>
            <CardFooter className="login-card-help">
              <span>需要开通账号？请联系 <strong>yanfei</strong></span>
            </CardFooter>
          </Card>
        </section>
      </main>

      <aside className="owner-corner-badge login-owner-corner" aria-label="测试阶段与问题反馈">
        <Avatar name={SYSTEM_OWNER.guangquan} seed="owner-maintenance" size={20} />
        <span>系统处于测试阶段，有问题请通过光圈联系 <span className="login-owner-id">{SYSTEM_OWNER.guangquan}</span></span>
      </aside>
    </div>
  );
}
