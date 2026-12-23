import type {
  Inspection,
  InspectionStats,
  OperationsUsage,
  UsagePageKey,
  User,
} from "@/types";
import type {
  CreateMaterialIssueDto,
  MaterialIssue,
  MaterialIssueListParams,
  MaterialIssueStats,
} from "@/types/material-issue";
import type {
  MaterialIssuePushResponse,
  MaterialIssuePushSettings,
  UpdateMaterialIssuePushSettings,
} from "@/types/material-issue-push";

const TOKEN_KEY = "bs_portal_token";
const API_BASE = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");

function withBase(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path}`;
}

const MATERIAL_ISSUE_CREATE_URL =
  import.meta.env.VITE_MATERIAL_ISSUE_CREATE_URL?.trim() || "/api/material-issues";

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

  const res = await fetch(withBase(path), { ...init, headers });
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

export interface InspectionListParams {
  q?: string;
  material_category?: string;
  inspection_result?: string;
  defect_type?: string;
  escalate_mrb?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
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

  // Operations & Usage Telemetry
  getOperationsUsage(days: 7 | 30 = 30) {
    return request<OperationsUsage>(`/api/operations/usage?days=${days}`);
  },
  trackPageUsage(page_key: UsagePageKey) {
    return request<{ recorded: boolean }>("/api/operations/page-view", {
      method: "POST",
      body: JSON.stringify({ page_key }),
    });
  },

  // Inspections (16 fields)
  getStats() {
    return request<InspectionStats>("/api/inspections/stats");
  },
  listInspections(params: InspectionListParams) {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== "all") sp.set(k, String(v));
    });
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<{ items: Inspection[]; total: number; page: number; page_size: number }>(`/api/inspections${qs}`);
  },
  createInspection(record: Inspection) {
    return request<Inspection>("/api/inspections", {
      method: "POST",
      body: JSON.stringify(record),
    });
  },
  // Material Issues (Independent BDMI module)
  getMaterialIssueStats() {
    return request<MaterialIssueStats>(`${MATERIAL_ISSUE_CREATE_URL}/stats`);
  },
  listMaterialIssues(params: MaterialIssueListParams = {}) {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== "all") sp.set(k, String(v));
    });
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<{ items: MaterialIssue[]; total: number; page: number; page_size: number }>(
      `${MATERIAL_ISSUE_CREATE_URL}${qs}`
    );
  },
  getMaterialIssue(id: number) {
    return request<MaterialIssue>(`${MATERIAL_ISSUE_CREATE_URL}/${id}`);
  },
  createMaterialIssue(payload: CreateMaterialIssueDto) {
    return request<MaterialIssue>(MATERIAL_ISSUE_CREATE_URL, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  updateMaterialIssue(id: number, payload: CreateMaterialIssueDto) {
    return request<MaterialIssue>(`${MATERIAL_ISSUE_CREATE_URL}/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
  deleteMaterialIssue(id: number) {
    return request<{ message: string }>(`${MATERIAL_ISSUE_CREATE_URL}/${id}`, {
      method: "DELETE",
    });
  },
  getMaterialIssuePushSettings() {
    return request<MaterialIssuePushSettings>("/api/material-issues/push/settings");
  },
  updateMaterialIssuePushSettings(payload: UpdateMaterialIssuePushSettings) {
    return request<MaterialIssuePushSettings>("/api/material-issues/push/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
  pushMaterialIssues(issueIds: number[], force = false) {
    return request<{ jobId: string }>("/api/material-issues/push", {
      method: "POST",
      body: JSON.stringify({ issueIds, force }),
    });
  },
  getMaterialIssuePushJob(id: string) {
    return request<{status: string; result: MaterialIssuePushResponse}>(`/api/material-issues/push/jobs/${id}`);
  },
  updateInspection(id: number, record: Inspection) {
    return request<Inspection>(`/api/inspections/${id}`, {
      method: "PUT",
      body: JSON.stringify(record),
    });
  },
  deleteInspection(id: number) {
    return request<{ message: string }>(`/api/inspections/${id}`, {
      method: "DELETE",
    });
  },
  getExportUrl(params: Omit<InspectionListParams, "page" | "page_size">) {
    const sp = new URLSearchParams();
    const token = getToken();
    if (token) sp.set("token", token);
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== "all") sp.set(k, String(v));
    });
    return withBase(`/api/inspections/export?${sp.toString()}`);
  },
  getTemplateUrl() {
    const token = getToken();
    return withBase(`/api/inspections/template${token ? `?token=${encodeURIComponent(token)}` : ""}`);
  },
  importInspectionsExcel(file: File, onProgress?: (p: number) => void) {
    return uploadMultipart<{ imported: number; skipped: number; errors: string[] }>(
      "/api/inspections/import",
      file,
      onProgress
    );
  },
};

function uploadMultipart<T>(url: string, file: File, onProgress?: (p: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", withBase(url));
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
