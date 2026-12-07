import type {
  Issue,
  IssueStats,
  OperationsUsage,
  PushBatch,
  PushBatchItem,
  PushExecuteResult,
  PushPreviewMode,
  PushTarget,
  PushTestResult,
  ScadaConfig,
  ScadaRecord,
  UsagePageKey,
  User,
} from "@/types";

const TOKEN_KEY = "bs_portal_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

let onUnauthorized: (() => void) | null = null;
export function registerUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string>),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...init, headers });
  if (res.status === 401 && path !== "/api/auth/login") {
    setToken(null);
    onUnauthorized?.();
    throw new Error("登录已过期，请重新登录");
  }
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    const errMsg = (data as { error?: string })?.error || `请求失败 (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {

  // Auth
  login(username: string, password: string) {
    return request<{ token: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  },
  me() {
    return request<User>("/api/auth/me");
  },
  changePassword(old_password: string, new_password: string) {
    return request<{ message: string }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ old_password, new_password }),
    });
  },

  // Users (Admin)
  listUsers(q = "") {
    const qs = q ? `?q=${encodeURIComponent(q)}` : "";
    return request<{ items: User[]; total: number }>(`/api/users${qs}`);
  },
  createUser(payload: {
    username: string;
    display_name: string;
    password: string;
    role: "admin" | "user";
    department?: string;
    active: boolean;
  }) {
    return request<User>("/api/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  updateUser(
    id: number,
    payload: { display_name: string; role: "admin" | "user"; department: string; active: boolean }
  ) {
    return request<{ message: string }>(`/api/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
  resetUserPassword(id: number, password: string) {
    return request<{ message: string }>(`/api/users/${id}/reset-password`, {
      method: "POST",
      body: JSON.stringify({ password }),
    });
  },
  deleteUser(id: number) {
    return request<{ message: string }>(`/api/users/${id}`, {
      method: "DELETE",
    });
  },

  // SCADA Auto-Collect & Settings
  getScadaConfig() {
    return request<ScadaConfig>("/api/settings/scada");
  },
  updateScadaConfig(cfg: ScadaConfig) {
    return request<ScadaConfig>("/api/settings/scada", {
      method: "PUT",
      body: JSON.stringify(cfg),
    });
  },
  scadaLookup(query: string) {
    return request<ScadaRecord>(`/api/scada/lookup?query=${encodeURIComponent(query)}`);
  },
  scadaSamples() {
    return request<{ mode: string; samples: ScadaRecord[] }>("/api/scada/lookup");
  },
  scadaPNLookup(pn: string) {
    return request<{
      component_pn: string;
      original_mpn: string;
      component_name: string;
      component_supplier: string;
    }>(`/api/scada/pn-lookup?pn=${encodeURIComponent(pn)}`);
  },

  // Operations & Usage Telemetry (Admin)
  getOperationsUsage(days: 7 | 30 = 30) {
    return request<OperationsUsage>(`/api/operations/usage?days=${days}`);
  },
  trackPageUsage(page_key: UsagePageKey) {
    return request<{ recorded: boolean }>("/api/operations/page-view", {
      method: "POST",
      body: JSON.stringify({ page_key }),
    });
  },

  // Issues
  getStats() {
    return request<IssueStats>("/api/issues/stats");
  },
  nextIssueNo(date?: string) {
    const qs = date ? `?date=${encodeURIComponent(date)}` : "";
    return request<{ issue_no: string }>(`/api/issues/next-no${qs}`);
  },
  listIssues(params: {
    q?: string;
    source?: string;
    severity?: string;
    impact_delivery?: string;
    status?: string;
    push_status?: string;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }) {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== "all") sp.set(k, String(v));
    });
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<{ items: Issue[]; total: number; page: number; page_size: number }>(`/api/issues${qs}`);
  },
  createIssue(issue: Issue) {
    return request<Issue>("/api/issues", {
      method: "POST",
      body: JSON.stringify(issue),
    });
  },
  updateIssue(id: number, issue: Issue) {
    return request<Issue>(`/api/issues/${id}`, {
      method: "PUT",
      body: JSON.stringify(issue),
    });
  },
  deleteIssue(id: number) {
    return request<{ message: string }>(`/api/issues/${id}`, {
      method: "DELETE",
    });
  },
  getExportUrl(params: {
    q?: string;
    source?: string;
    severity?: string;
    impact_delivery?: string;
    status?: string;
    date_from?: string;
    date_to?: string;
  }) {
    const sp = new URLSearchParams();
    const token = getToken();
    if (token) sp.set("token", token);
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== "all") sp.set(k, v);
    });
    return `/api/issues/export?${sp.toString()}`;
  },
  getTemplateUrl() {
    const token = getToken();
    return `/api/issues/template${token ? `?token=${encodeURIComponent(token)}` : ""}`;
  },
  upload8DReport(file: File, onProgress?: (p: number) => void) {
    return uploadMultipart<{ filename: string; stored: string; size: number; url: string }>(
      "/api/uploads/8d",
      file,
      onProgress
    );
  },
  importIssuesExcel(file: File, onProgress?: (p: number) => void) {
    return uploadMultipart<{ imported: number; skipped: number; errors: string[] }>(
      "/api/issues/import",
      file,
      onProgress
    );
  },

  // Third-party Push
  listPushTargets() {
    return request<{ items: PushTarget[]; total: number }>("/api/push/targets");
  },
  createPushTarget(payload: Omit<PushTarget, "id" | "created_at" | "updated_at">) {
    return request<PushTarget>("/api/push/targets", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  updatePushTarget(id: number, payload: Omit<PushTarget, "id" | "created_at" | "updated_at">) {
    return request<PushTarget>(`/api/push/targets/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
  deletePushTarget(id: number) {
    return request<{ message: string }>(`/api/push/targets/${id}`, {
      method: "DELETE",
    });
  },
  testPushTarget(id: number) {
    return request<PushTestResult>(`/api/push/targets/${id}/test`, {
      method: "POST",
    });
  },
  previewPush(payload: {
    mode: PushPreviewMode;
    selected_ids?: number[];
    filters?: {
      q?: string;
      source?: string;
      severity?: string;
      impact_delivery?: string;
      status?: string;
      push_status?: string;
      date_from?: string;
      date_to?: string;
    };
  }) {
    return request<{ total: number; limit: number; items: Issue[] }>("/api/push/preview", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  executePush(payload: {
    target_id: number;
    issue_ids: number[];
    selected_fields: string[];
    mode?: "manual" | "retry";
  }) {
    return request<PushExecuteResult>("/api/push/execute", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  listPushLogs(params: { page?: number; page_size?: number; target_id?: string; mode?: string } = {}) {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== "all") sp.set(k, String(v));
    });
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<{ items: PushBatch[]; total: number; page: number; page_size: number }>(`/api/push/logs${qs}`);
  },
  getPushLog(id: number) {
    return request<PushBatch>(`/api/push/logs/${id}`);
  },
  retryPushLog(id: number) {
    return request<PushExecuteResult>(`/api/push/logs/${id}/retry`, {
      method: "POST",
    });
  },
  listIssuePushHistory(issueId: number) {
    return request<{ items: PushBatchItem[] }>(`/api/issues/${issueId}/push-history`);
  },
};

function uploadMultipart<T>(url: string, file: File, onProgress?: (p: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    const token = getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.min(0.95, e.loaded / e.total));
      }
    };
    xhr.onload = () => {
      if (xhr.status === 401) {
        setToken(null);
        onUnauthorized?.();
        reject(new Error("登录已过期，请重新登录"));
        return;
      }
      let data: unknown = {};
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        data = { error: xhr.responseText };
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve(data as T);
      } else {
        reject(new Error((data as { error?: string })?.error || `上传失败 (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("网络异常，上传失败"));
    const fd = new FormData();
    fd.append("file", file);
    xhr.send(fd);
  });
}
