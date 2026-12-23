import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/api/client";
import { DEPARTMENT_OPTIONS, type User } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type DataColumn, type DataRow, type TagTone } from "@/components/ui/data-table";
import { AlertDialog, Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TextField } from "@/components/ui/text-field";
import { EditIcon, KeyIcon, PlusIcon, RefreshIcon, SearchIcon, TrashIcon, UsersIcon } from "@/components/Icons";
import { useToast } from "@/components/Toast";
import { formatBeijingDateTime } from "@/lib/datetime";

interface UsersPageProps {
  currentUser: User;
  embedded?: boolean;
}

const USER_TAG_TONES: Record<string, TagTone> = {
  管理员: "violet",
  普通用户: "gray",
  已启用: "green",
  已停用: "pink",
};

const USER_COLUMNS: DataColumn[] = [
  { key: "display_name", label: "姓名", type: "text", width: "140px", editable: false },
  { key: "username", label: "登录账号", type: "text", width: "120px", editable: false },
  { key: "department", label: "所属部门 / 组别", type: "text", width: "140px", editable: false },
  { key: "role_label", label: "角色权限", type: "tag", width: "100px", editable: false },
  { key: "status_label", label: "账号状态", type: "tag", width: "96px", editable: false },
  { key: "created_at", label: "创建时间", type: "text", width: "160px", editable: false },
];

export function UsersPage({ currentUser, embedded = false }: UsersPageProps) {
  const toast = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Create / Edit dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "user">("user");
  const [department, setDepartment] = useState("IQC 来料检验");
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  // Reset Password dialog
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listUsers(debouncedQ);
      setUsers(res.items);
      setSelectedIds([]);
    } catch (err) {
      toast.push("error", "获取用户列表失败", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, toast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const userRows: DataRow[] = useMemo(
    () =>
      users.map((u) => ({
        id: String(u.id),
        display_name: u.id === currentUser.id ? `${u.display_name}（当前）` : u.display_name,
        username: u.username,
        department: u.department || "—",
        role_label: u.role === "admin" ? "管理员" : "普通用户",
        status_label: u.active ? "已启用" : "已停用",
        created_at: formatBeijingDateTime(u.created_at),
      })),
    [users, currentUser.id]
  );

  const selectedUser = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    return users.find((u) => String(u.id) === selectedIds[0]) ?? null;
  }, [users, selectedIds]);

  function openCreate() {
    setEditing(null);
    setUsername("");
    setDisplayName("");
    setPassword("");
    setRole("user");
    setDepartment("IQC 来料检验");
    setActive(true);
    setFormErr(null);
    setDialogOpen(true);
  }

  function openEdit(u: User) {
    setEditing(u);
    setUsername(u.username);
    setDisplayName(u.display_name);
    setPassword("");
    setRole(u.role);
    setDepartment(u.department || "IQC 来料检验");
    setActive(u.active);
    setFormErr(null);
    setDialogOpen(true);
  }

  async function handleSaveUser() {
    setFormErr(null);
    if (!editing) {
      if (username.trim().length < 3) {
        setFormErr("登录账号至少 3 个字符");
        return;
      }
      if (password.length < 6) {
        setFormErr("初始密码至少 6 位");
        return;
      }
    }
    if (!displayName.trim()) {
      setFormErr("请输入姓名/显示名称");
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await api.updateUser(editing.id, {
          display_name: displayName.trim(),
          role,
          department: department.trim(),
          active,
        });
        toast.push("success", "用户信息已更新", editing.username);
      } else {
        await api.createUser({
          username: username.trim(),
          display_name: displayName.trim(),
          password,
          role,
          department: department.trim(),
          active,
        });
        toast.push("success", "新用户创建成功", `账号 ${username.trim()} 已可登录`);
      }
      setDialogOpen(false);
      loadUsers();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : "操作失败");
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPassword() {
    if (!resetTarget || resetPw.length < 6) return;
    setResetLoading(true);
    try {
      await api.resetUserPassword(resetTarget.id, resetPw);
      toast.push("success", "密码重置成功", `已重置 ${resetTarget.display_name} 的登录密码`);
      setResetTarget(null);
      setResetPw("");
    } catch (err) {
      toast.push("error", "重置密码失败", err instanceof Error ? err.message : undefined);
    } finally {
      setResetLoading(false);
    }
  }

  async function handleDeleteUser() {
    if (!deleteTarget) return;
    try {
      await api.deleteUser(deleteTarget.id);
      toast.push("success", "已删除账号", deleteTarget.username);
      setDeleteTarget(null);
      loadUsers();
    } catch (err) {
      toast.push("error", "删除失败", err instanceof Error ? err.message : undefined);
    }
  }

  const canDeleteSelected = Boolean(
    selectedUser && selectedUser.id !== currentUser.id && selectedUser.username !== "admin"
  );
  const tableKey = users.map((u) => `${u.id}:${u.updated_at}:${u.active}`).join("|");

  return (
    <div className={embedded ? "settings-users-wrap" : "page-container anim-fade-up"}>
      <header className={embedded ? "settings-section-head" : "page-header"}>
        <div>
          <div className="user-cell-name">
            <h3 className="settings-section-title">账号与权限管理</h3>
            <Badge tone="neutral" size="sm">共 {users.length} 人</Badge>
          </div>
          <p className="settings-section-desc">
            管理各业务组（IQC、SQE、物料质量、计划与交付）的登录账号、角色与启停状态
          </p>
        </div>
        <div className="page-actions">
          <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={openCreate}>
            创建用户
          </Button>
        </div>
      </header>

      <Card className="table-card">
        <CardContent className="table-card-body">
          <div className="toolbar">
            <div className="toolbar-left">
              <TextField
                className="toolbar-search"
                size="sm"
                prefix={<SearchIcon size={15} />}
                placeholder="搜索账号、姓名或部门..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                clearable
              />
            </div>
            <div className="toolbar-right">
              <IconButton
                icon={<RefreshIcon size={15} />}
                label="刷新"
                variant="secondary"
                size="sm"
                onClick={loadUsers}
              />
            </div>
          </div>

          {selectedUser && (
            <div className="selection-bar">
              <span className="selection-bar-info">
                已选中用户：<strong>{selectedUser.display_name}</strong>（@{selectedUser.username}）
              </span>
              <div className="selection-bar-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<EditIcon />}
                  onClick={() => openEdit(selectedUser)}
                >
                  编辑用户
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<KeyIcon />}
                  onClick={() => {
                    setResetTarget(selectedUser);
                    setResetPw("");
                  }}
                >
                  重置密码
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  icon={<TrashIcon />}
                  disabled={!canDeleteSelected}
                  onClick={() => setDeleteTarget(selectedUser)}
                >
                  删除用户
                </Button>
              </div>
            </div>
          )}

          <div className="table-scroll-wrap dt-host">
            {loading ? (
              <div className="table-skeleton">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="skeleton-row">
                    <Skeleton width="22%" height={18} />
                    <Skeleton width="18%" height={18} />
                    <Skeleton width="14%" height={18} />
                    <Skeleton width="18%" height={18} />
                  </div>
                ))}
              </div>
            ) : users.length === 0 ? (
              <EmptyState
                bare
                title="暂无匹配的用户"
                text="可点击右上角「创建用户」添加新的业务录入账号"
                action={
                  <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={openCreate}>
                    创建用户
                  </Button>
                }
              />
            ) : (
              <DataTable
                key={tableKey}
                title="成员列表（勾选单个成员可编辑、重置密码或删除）"
                icon={<UsersIcon size={15} />}
                columns={USER_COLUMNS}
                rows={userRows}
                tagTones={USER_TAG_TONES}
                editable={false}
                onSelectionChange={setSelectedIds}
              />
            )}
          </div>
        </CardContent>
      </Card>

      {/* Create / Edit User Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? `编辑用户 · ${editing.username}` : "创建新用户"}
        description={editing ? "修改用户姓名、部门、权限或启用状态" : "创建后用户即可使用该账号和密码登录系统"}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={handleSaveUser}>
              {editing ? "保存更改" : "确认创建"}
            </Button>
          </>
        }
      >
        <div className="modal-form">
          <TextField
            label={<span className="req-label">登录账号<span className="req-star">*</span></span>}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="例如 lixiang / xiankai"
            hint={editing ? "登录账号创建后不可修改" : "至少 3 位字母、数字或下划线"}
            disabled={Boolean(editing)}
            required
          />

          <TextField
            label={<span className="req-label">显示姓名<span className="req-star">*</span></span>}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="例如 李想"
            clearable
            required
          />

          {!editing && (
            <TextField
              label={<span className="req-label">初始密码<span className="req-star">*</span></span>}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="至少 6 位密码"
              required
            />
          )}

          <Select
            label="所属部门 / 组别"
            options={DEPARTMENT_OPTIONS.map((d) => ({ value: d, label: d }))}
            value={DEPARTMENT_OPTIONS.includes(department) ? department : DEPARTMENT_OPTIONS[0]}
            onChange={(v) => setDepartment(v)}
          />

          <div className="segmented-field">
            <label className="custom-field-label">角色权限</label>
            <SegmentedControl
              size="sm"
              fullWidth
              value={role}
              onChange={(v) => setRole(v as "admin" | "user")}
              disabled={editing?.id === currentUser.id}
              options={[
                { value: "user", label: "普通用户（表单录入与查询）" },
                { value: "admin", label: "管理员（含账号管理）" },
              ]}
            />
          </div>

          <Switch
            label="启用该账号"
            description="停用后该用户将无法登录系统"
            placement="end"
            checked={active}
            disabled={editing?.id === currentUser.id}
            onChange={(e) => setActive(e.target.checked)}
          />

          {formErr && <p className="inline-error">{formErr}</p>}
        </div>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog
        open={Boolean(resetTarget)}
        onOpenChange={(v) => {
          if (!v) setResetTarget(null);
        }}
        title={`重置密码 · ${resetTarget?.display_name ?? ""}`}
        description={`为账号 ${resetTarget?.username ?? ""} 设置新的登录密码`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetTarget(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={resetLoading}
              disabled={resetPw.length < 6}
              onClick={handleResetPassword}
            >
              确认重置
            </Button>
          </>
        }
      >
        <div className="modal-form">
          <TextField
            label={<span className="req-label">新密码<span className="req-star">*</span></span>}
            type="password"
            value={resetPw}
            onChange={(e) => setResetPw(e.target.value)}
            placeholder="请输入至少 6 位新密码"
            error={resetPw && resetPw.length < 6 ? "密码至少 6 位" : null}
            autoFocus
            required
          />
        </div>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(v) => {
          if (!v) setDeleteTarget(null);
        }}
        title="确认删除该用户？"
        description={`将永久删除账号 ${deleteTarget?.username ?? ""}（${deleteTarget?.display_name ?? ""}），其已录入的历史检验记录将被保留。`}
        confirmLabel="确认删除"
        cancelLabel="取消"
        danger
        onConfirm={handleDeleteUser}
      />
    </div>
  );
}
