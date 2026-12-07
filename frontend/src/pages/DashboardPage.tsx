import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/api/client";
import {
  IMPACT_OPTIONS,
  ISSUE_COLUMNS,
  PUSH_STATUS_LABELS,
  PUSH_STATUS_OPTIONS,
  SEVERITY_OPTIONS,
  SOURCE_OPTIONS,
  type Issue,
  type IssueStats,
  type PushPreviewMode,
} from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type DataColumn, type DataRow, type TagTone } from "@/components/ui/data-table";
import { DateRangePicker, type DateRange, type RangePreset } from "@/components/ui/date-range-picker";
import { AlertDialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterMenu, type FilterGroup, type FilterValue } from "@/components/ui/filter-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Pagination } from "@/components/ui/pagination";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { TextField } from "@/components/ui/text-field";
import {
  CopyIcon,
  DownloadIcon,
  EditIcon,
  EyeIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  SendIcon,
  TableIcon,
  TrashIcon,
} from "@/components/Icons";
import { ImportExcelDialog } from "@/components/ImportExcelDialog";
import { IssueDetailDialog } from "@/components/IssueDetailDialog";
import { IssueFormDialog } from "@/components/IssueFormDialog";
import { PushDataDialog } from "@/components/PushDataDialog";
import { useToast } from "@/components/Toast";

const TAG_TONES: Record<string, TagTone> = {
  严重: "pink",
  主要: "amber",
  次要: "blue",
  IQC: "blue",
  产测: "violet",
  DOA: "amber",
  部件供应商主动同步: "gray",
  已结案: "green",
  处理中: "blue",
  是: "pink",
  待评估: "amber",
  否: "green",
  已推送: "green",
  未推送: "gray",
  有更新: "amber",
  推送失败: "pink",
};

const FILTER_GROUPS: FilterGroup[] = [
  {
    id: "source",
    label: "问题来源",
    chipPrefix: "来源：",
    options: SOURCE_OPTIONS.map((o) => ({ id: o.value, label: o.label })),
  },
  {
    id: "severity",
    label: "严重度",
    chipPrefix: "严重度：",
    options: SEVERITY_OPTIONS.map((o) => ({ id: o.value, label: o.label })),
  },
  {
    id: "impact_delivery",
    label: "是否影响交付",
    chipPrefix: "交付：",
    options: IMPACT_OPTIONS.map((o) => ({ id: o.value, label: o.label })),
  },
  {
    id: "push_status",
    label: "推送状态",
    chipPrefix: "推送：",
    options: PUSH_STATUS_OPTIONS.map((o) => ({ id: o.value, label: o.label })),
  },
];

function fmtYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const DATE_PRESETS: RangePreset[] = [
  {
    id: "7d",
    label: "近 7 天",
    range: (today) => ({
      start: new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6),
      end: today,
    }),
  },
  {
    id: "30d",
    label: "近 30 天",
    range: (today) => ({
      start: new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29),
      end: today,
    }),
  },
  {
    id: "this_month",
    label: "本月",
    range: (today) => ({
      start: new Date(today.getFullYear(), today.getMonth(), 1),
      end: today,
    }),
  },
  {
    id: "last_month",
    label: "上月",
    range: (today) => ({
      start: new Date(today.getFullYear(), today.getMonth() - 1, 1),
      end: new Date(today.getFullYear(), today.getMonth(), 0),
    }),
  },
];

export function DashboardPage({
  onNavigate,
}: {
  onNavigate?: (tab: "dashboard" | "push" | "docs") => void;
}) {
  const toast = useToast();

  const [stats, setStats] = useState<IssueStats | null>(null);
  const [items, setItems] = useState<Issue[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Filters
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [filters, setFilters] = useState<FilterValue>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const filterWrapRef = useRef<HTMLDivElement>(null);

  const [dateRange, setDateRange] = useState<DateRange | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const dateWrapRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("all");
  const [viewMode, setViewMode] = useState<"compact" | "full">("compact");
  const [editMode, setEditMode] = useState(false);

  // Dialogs
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingIssue, setEditingIssue] = useState<Issue | null>(null);
  const [duplicateFrom, setDuplicateFrom] = useState<Issue | null>(null);
  const [detailIssue, setDetailIssue] = useState<Issue | null>(null);
  const [deletingIssues, setDeletingIssues] = useState<Issue[]>([]);
  const [pushOpen, setPushOpen] = useState(false);
  const [pushInitialIds, setPushInitialIds] = useState<number[]>([]);
  const [pushInitialMode, setPushInitialMode] = useState<PushPreviewMode | undefined>(undefined);

  const source = filters.source?.[0] ?? "all";
  const severity = filters.severity?.[0] ?? "all";
  const impact = filters.impact_delivery?.[0] ?? "all";
  const pushStatus = filters.push_status?.[0] ?? "all";
  const dateFrom = dateRange ? fmtYMD(dateRange.start) : "";
  const dateTo = dateRange ? fmtYMD(dateRange.end) : "";

  const activeFilterCount =
    (filters.source?.length ?? 0) +
    (filters.severity?.length ?? 0) +
    (filters.impact_delivery?.length ?? 0) +
    (filters.push_status?.length ?? 0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [q]);

  // Close filter / date popovers when clicking outside
  useEffect(() => {
    if (!filterOpen && !dateOpen) return;
    const onDown = (e: MouseEvent) => {
      if (filterOpen && filterWrapRef.current && !filterWrapRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
      if (dateOpen && dateWrapRef.current && !dateWrapRef.current.contains(e.target as Node)) {
        setDateOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [filterOpen, dateOpen]);

  const loadStats = useCallback(async () => {
    try {
      const statsRes = await api.getStats();
      setStats(statsRes);
    } catch {
      // ignore background stats refresh error
    }
  }, []);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    try {
      const listRes = await api.listIssues({
        q: debouncedQ,
        source,
        severity,
        impact_delivery: impact,
        status,
        push_status: pushStatus,
        date_from: dateFrom,
        date_to: dateTo,
        page,
        page_size: pageSize,
      });
      setItems(listRes.items);
      setTotal(listRes.total);
      setSelectedIds([]);
    } catch (err) {
      toast.push("error", "加载问题单失败", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, source, severity, impact, status, pushStatus, dateFrom, dateTo, page, pageSize, toast]);

  const loadData = useCallback(async () => {
    await Promise.all([loadIssues(), loadStats()]);
  }, [loadIssues, loadStats]);

  useEffect(() => {
    loadIssues();
  }, [loadIssues]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleExport = useCallback(() => {
    const url = api.getExportUrl({
      q: debouncedQ,
      source,
      severity,
      impact_delivery: impact,
      status,
      date_from: dateFrom,
      date_to: dateTo,
    });
    const a = document.createElement("a");
    a.href = url;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.push(
      "info",
      "正在导出 Excel 表格",
      dateFrom && dateTo ? `已按日期范围 ${dateFrom} ~ ${dateTo} 导出` : "已生成包含全部 26 个标准字段的 .xlsx 文件"
    );
  }, [debouncedQ, source, severity, impact, status, dateFrom, dateTo, toast]);

  const resetFilters = useCallback(() => {
    setQ("");
    setDebouncedQ("");
    setFilters({});
    setDateRange(null);
    setStatus("all");
    setPage(1);
  }, []);

  // Listen to global ⌘K CommandMenu actions
  useEffect(() => {
    const onCmd = (ev: Event) => {
      const id = (ev as CustomEvent<string>).detail;
      if (id === "new-issue") {
        setEditingIssue(null);
        setDuplicateFrom(null);
        setFormOpen(true);
      } else if (id === "import-excel") {
        setImportOpen(true);
      } else if (id === "export-excel") {
        handleExport();
      } else if (id === "push-data") {
        setPushInitialIds([]);
        setPushInitialMode(undefined);
        setPushOpen(true);
      } else if (id === "filter-severe") {
        setFilters((prev) => ({ ...prev, severity: ["严重"] }));
        setPage(1);
      } else if (id === "filter-impact") {
        setFilters((prev) => ({ ...prev, impact_delivery: ["是"] }));
        setPage(1);
      } else if (id === "filter-open") {
        setStatus("处理中");
        setPage(1);
      } else if (id === "toggle-cols") {
        setViewMode((v) => (v === "compact" ? "full" : "compact"));
      } else if (id === "reset-filters") {
        resetFilters();
      }
    };
    window.addEventListener("bs:cmd", onCmd);
    return () => window.removeEventListener("bs:cmd", onCmd);
  }, [handleExport, resetFilters]);

  const visibleColumns = useMemo(
    () => (viewMode === "full" ? ISSUE_COLUMNS : ISSUE_COLUMNS.filter((c) => c.compact)),
    [viewMode]
  );

  const dataColumns: DataColumn[] = useMemo(() => {
    const cols: DataColumn[] = visibleColumns.map((col) => {
      let type: DataColumn["type"] = "text";
      if (col.key === "source" || col.key === "severity" || col.key === "impact_delivery") type = "tag";
      return {
        key: String(col.key),
        label: col.required ? `${col.label} *` : col.label,
        type,
        width: col.key === "issue_no" ? "172px" : col.width ? `${col.width}px` : undefined,
        editable: false,
      };
    });
    cols.push({
      key: "status",
      label: "单据状态",
      type: "tag",
      width: "96px",
      editable: false,
    });
    cols.push({
      key: "push_status_label",
      label: "推送状态",
      type: "tag",
      width: "96px",
      editable: false,
    });
    return cols;
  }, [visibleColumns]);

  const dataRows: DataRow[] = useMemo(
    () =>
      items.map((it) => {
        const row: DataRow = {
          id: String(it.id),
          status: it.status,
          push_status_label: PUSH_STATUS_LABELS[it.push_status ?? "unpushed"],
        };
        for (const col of ISSUE_COLUMNS) {
          row[String(col.key)] = String(it[col.key] ?? "");
        }
        return row;
      }),
    [items]
  );

  const selectedIssues = useMemo(
    () => items.filter((it) => selectedIds.includes(String(it.id))),
    [items, selectedIds]
  );
  const singleSelected = selectedIssues.length === 1 ? selectedIssues[0] : null;

  const hasActiveFilter = Boolean(
    debouncedQ || activeFilterCount > 0 || status !== "all" || dateRange !== null
  );

  function openCreate() {
    setEditingIssue(null);
    setDuplicateFrom(null);
    setFormOpen(true);
  }

  function openEdit(it: Issue) {
    setDuplicateFrom(null);
    setEditingIssue(it);
    setFormOpen(true);
  }

  function openDuplicate(it: Issue) {
    setEditingIssue(null);
    setDuplicateFrom(it);
    setFormOpen(true);
  }

  async function confirmDelete() {
    if (!deletingIssues.length) return;
    try {
      await Promise.all(
        deletingIssues.filter((i) => i.id).map((i) => api.deleteIssue(i.id!))
      );
      toast.push(
        "success",
        deletingIssues.length === 1 ? "已删除问题单" : `已批量删除 ${deletingIssues.length} 条问题单`,
        deletingIssues.map((i) => i.issue_no).join("、")
      );
      setDeletingIssues([]);
      loadData();
    } catch (err) {
      toast.push("error", "删除失败", err instanceof Error ? err.message : undefined);
    }
  }

  function handleDownloadTemplate() {
    const a = document.createElement("a");
    a.href = api.getTemplateUrl();
    a.download = "";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.push("info", "正在下载 26 列标准导入模板 (.xlsx)");
  }

  const closeRate = stats && stats.total > 0 ? Math.round((stats.closed_count / stats.total) * 100) : 0;
  const tableKey = `${viewMode}-${editMode ? "edit" : "view"}-${page}-${pageSize}-${items.map((i) => `${i.id}:${i.updated_at}`).join("|")}`;

  function toggleEditMode() {
    setEditMode((prev) => {
      if (prev) setSelectedIds([]);
      return !prev;
    });
  }

  return (
    <div className="page-container page-container--compact anim-fade-up">
      {/* Compact Inline KPI Strip + Primary Actions */}
      <header className="page-header page-header--compact">
        <div className="header-left-cluster">
          <div className="metric-strip" role="region" aria-label="关键统计">
              <button
                type="button"
                className="metric-pill"
                data-active={!hasActiveFilter || undefined}
                onClick={resetFilters}
                title="点击查看全部问题单"
              >
                <span className="metric-pill-label">全部</span>
                <strong className="metric-pill-val">{stats ? stats.total : "—"}</strong>
                <span className="metric-pill-sub">结案 {closeRate}%</span>
              </button>

              <button
                type="button"
                className="metric-pill metric-pill--info"
                data-active={status === "处理中" || undefined}
                onClick={() => {
                  setStatus(status === "处理中" ? "all" : "处理中");
                  setPage(1);
                }}
                title="点击筛选处理中单据"
              >
                <span className="tone-dot tone-dot--info" />
                <span className="metric-pill-label">处理中</span>
                <strong className="metric-pill-val">{stats ? stats.open_count : "—"}</strong>
              </button>

              <button
                type="button"
                className="metric-pill metric-pill--danger"
                data-active={severity === "严重" || undefined}
                onClick={() => {
                  setFilters((prev) => ({
                    ...prev,
                    severity: prev.severity?.[0] === "严重" ? [] : ["严重"],
                  }));
                  setPage(1);
                }}
                title="点击筛选严重级别异常"
              >
                <span className="tone-dot tone-dot--danger" />
                <span className="metric-pill-label">严重</span>
                <strong className="metric-pill-val">{stats ? stats.severe_count : "—"}</strong>
              </button>

              <button
                type="button"
                className="metric-pill metric-pill--warn"
                data-active={impact === "是" || undefined}
                onClick={() => {
                  setFilters((prev) => ({
                    ...prev,
                    impact_delivery: prev.impact_delivery?.[0] === "是" ? [] : ["是"],
                  }));
                  setPage(1);
                }}
                title="点击筛选影响交付问题"
              >
                <span className="tone-dot tone-dot--warning" />
                <span className="metric-pill-label">影响交付</span>
                <strong className="metric-pill-val">{stats ? stats.impact_count : "—"}</strong>
              </button>

              <button
                type="button"
                className="metric-pill metric-pill--push"
                data-active={pushStatus === "pending" || undefined}
                onClick={() => {
                  setFilters((prev) => ({
                    ...prev,
                    push_status: prev.push_status?.[0] === "pending" ? [] : ["pending"],
                  }));
                  setPage(1);
                }}
                title="点击筛选待推送单据（未推送 / 有更新 / 失败）"
              >
                <span className="tone-dot tone-dot--purple" />
                <span className="metric-pill-label">待推送</span>
                <strong className="metric-pill-val">{stats ? stats.pending_push_count : "—"}</strong>
              </button>
          </div>
        </div>

        <div className="page-actions">
          <Button variant="ghost" size="sm" icon={<DownloadIcon />} onClick={handleDownloadTemplate}>
            下载模板
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
            导入 Excel
          </Button>
          <Button
            variant={editMode ? "primary" : "secondary"}
            size="sm"
            icon={<EditIcon size={14} />}
            onClick={toggleEditMode}
          >
            {editMode ? "退出编辑" : "编辑模式"}
          </Button>
          {editMode && (
            <Button
              variant="secondary"
              size="sm"
              icon={<SendIcon size={14} />}
              onClick={() => {
                const ids = selectedIssues.map((i) => i.id!).filter(Boolean);
                setPushInitialIds(ids);
                setPushInitialMode(ids.length > 0 ? "selected" : "pending");
                setPushOpen(true);
              }}
            >
              推送数据
              {stats && stats.pending_push_count > 0 && (
                <Badge tone="purple" count={stats.pending_push_count} />
              )}
            </Button>
          )}
          <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={openCreate}>
            新建问题单
          </Button>
        </div>
      </header>

      {/* Filter Toolbar + Official AffectUI DataTable */}
      <Card className="table-card table-card--fill">
        <CardContent className="table-card-body">
          <div className="toolbar">
            <div className="toolbar-left">
              <TextField
                className="toolbar-search"
                size="sm"
                prefix={<SearchIcon size={15} />}
                placeholder="搜索单号、标题、部件PN、供应商、项目或不良现象..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                clearable
              />

              {/* Official AffectUI FilterMenu Popover */}
              <div className="filter-popover-wrap" ref={filterWrapRef}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setFilterOpen((o) => !o)}
                >
                  筛选条件
                  {activeFilterCount > 0 && (
                    <Badge tone="info" count={activeFilterCount} />
                  )}
                </Button>
                {filterOpen && (
                  <div className="filter-popover-panel">
                    <FilterMenu
                      title="组合筛选（来源 / 严重度 / 交付）"
                      groups={FILTER_GROUPS}
                      defaultOpen={["source", "severity"]}
                      value={filters}
                      onChange={(next) => {
                        // Keep latest picked value per group for clean single-value backend filter
                        const normalized: FilterValue = {};
                        for (const k of Object.keys(next)) {
                          const arr = next[k];
                          if (arr && arr.length > 0) {
                            normalized[k] = [arr[arr.length - 1]];
                          }
                        }
                        setFilters(normalized);
                        setPage(1);
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Official AffectUI DateRangePicker Popover */}
              <div className="filter-popover-wrap" ref={dateWrapRef}>
                <div className="date-range-host">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setDateOpen((o) => !o)}
                  >
                    {dateRange ? `${dateFrom} ~ ${dateTo}` : "发生日期"}
                  </Button>
                  {dateRange && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setDateRange(null);
                        setDateOpen(false);
                        setPage(1);
                      }}
                    >
                      清除
                    </Button>
                  )}
                </div>
                {dateOpen && (
                  <div className="filter-popover-panel date-popover-panel">
                    <DateRangePicker
                      defaultOpen
                      presets={DATE_PRESETS}
                      compare={false}
                      weekStartsOn={1}
                      value={dateRange ?? undefined}
                      onChange={(range) => {
                        setDateRange(range);
                        setDateOpen(false);
                        setPage(1);
                      }}
                    />
                  </div>
                )}
              </div>

              {hasActiveFilter && (
                <Button variant="ghost" size="sm" onClick={resetFilters}>
                  重置
                </Button>
              )}
            </div>

            <div className="toolbar-right">
              <SegmentedControl
                size="sm"
                value={status}
                onChange={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "全部" },
                  { value: "处理中", label: "处理中" },
                  { value: "已结案", label: "已结案" },
                ]}
              />

              <SegmentedControl
                size="sm"
                value={viewMode}
                onChange={(v) => setViewMode(v as "compact" | "full")}
                options={[
                  { value: "compact", label: "精简 7 列" },
                  { value: "full", label: "全量 26 列" },
                ]}
              />

              <Button variant="secondary" size="sm" icon={<DownloadIcon />} onClick={handleExport}>
                导出 Excel
              </Button>

              <IconButton
                icon={<RefreshIcon size={15} />}
                label="刷新列表"
                variant="secondary"
                size="sm"
                onClick={loadData}
              />
            </div>
          </div>

          {/* Contextual selection bar for DataTable rows (Edit Mode only) */}
          {editMode && selectedIssues.length > 0 && (
            <div className="selection-bar">
              <span className="selection-bar-info">
                已选中 <strong>{selectedIssues.length}</strong> 条问题单
                {singleSelected ? `（${singleSelected.issue_no}）` : ""}
              </span>
              <div className="selection-bar-actions">
                {singleSelected && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<EyeIcon />}
                      onClick={() => setDetailIssue(singleSelected)}
                    >
                      查看 26 项详情
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<EditIcon />}
                      onClick={() => openEdit(singleSelected)}
                    >
                      编辑
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<CopyIcon />}
                      onClick={() => openDuplicate(singleSelected)}
                    >
                      复制新建
                    </Button>
                  </>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  icon={<SendIcon size={14} />}
                  onClick={() => {
                    setPushInitialIds(selectedIssues.map((i) => i.id!).filter(Boolean));
                    setPushInitialMode("selected");
                    setPushOpen(true);
                  }}
                >
                  推送至第三方 ({selectedIssues.length})
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  icon={<TrashIcon />}
                  onClick={() => setDeletingIssues(selectedIssues)}
                >
                  {selectedIssues.length === 1 ? "删除" : `批量删除 (${selectedIssues.length})`}
                </Button>
              </div>
            </div>
          )}

          {/* Official AffectUI DataTable */}
          <div
            className="table-scroll-wrap dt-host issues-dt-host"
            onClick={(e) => {
              const td = (e.target as HTMLElement).closest('td[data-cell$="-0"]');
              if (!td) return;
              const no = td.textContent?.trim();
              const found = items.find((it) => it.issue_no === no);
              if (found) setDetailIssue(found);
            }}
          >
            {loading ? (
              <div className="table-skeleton">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="skeleton-row">
                    <Skeleton width="14%" height={16} />
                    <Skeleton width="28%" height={16} />
                    <Skeleton width="10%" height={16} />
                    <Skeleton width="12%" height={16} />
                    <Skeleton width="14%" height={16} />
                    <Skeleton width="10%" height={16} />
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                bare
                tall
                title={hasActiveFilter ? "未找到匹配的问题单" : "暂无 BS 物料异常问题单"}
                text={
                  hasActiveFilter
                    ? "请尝试调整筛选条件或清空搜索关键词"
                    : "点击「新建问题单」或「导入 Excel」录入异常记录"
                }
                action={
                  hasActiveFilter ? (
                    <Button variant="secondary" size="sm" onClick={resetFilters}>
                      清空筛选条件
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={openCreate}>
                      新建问题单
                    </Button>
                  )
                }
              />
            ) : (
              <DataTable
                key={tableKey}
                title={
                  editMode
                    ? viewMode === "full"
                      ? "问题单明细（编辑模式 · 全量 26 列 · 勾选行可批量删除或推送至第三方）"
                      : "问题单明细（编辑模式 · 精简 7 列 · 勾选行可批量删除或推送至第三方）"
                    : viewMode === "full"
                      ? "问题单明细（全量 26 列）"
                      : "问题单明细（精简 7 列）"
                }
                icon={<TableIcon size={15} />}
                columns={dataColumns}
                rows={dataRows}
                tagTones={TAG_TONES}
                editable={false}
                selectable={editMode}
                onSelectionChange={setSelectedIds}
              />
            )}
          </div>

          {total > 0 && (
            <div className="table-pagination">
              <span className="pagination-meta">
                {viewMode === "full" ? "全量 26 列（可横向滚动）" : "精简 7 列"}
                {dateFrom && dateTo ? ` · 日期：${dateFrom} ~ ${dateTo}` : ""}
              </span>
              <Pagination
                page={page}
                onPageChange={setPage}
                total={total}
                pageSize={pageSize}
                pageSizes={[15, 20, 30, 50, 100]}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modals */}
      <IssueFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingIssue={editingIssue}
        duplicateFrom={duplicateFrom}
        onSaved={loadData}
      />

      <ImportExcelDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={loadData}
      />

      <IssueDetailDialog
        issue={detailIssue}
        open={Boolean(detailIssue)}
        onOpenChange={(v) => {
          if (!v) setDetailIssue(null);
        }}
        onEdit={openEdit}
        onDuplicate={openDuplicate}
        onPush={(it) => {
          if (it.id) {
            setPushInitialIds([it.id]);
            setPushInitialMode("selected");
            setPushOpen(true);
          }
        }}
      />

      <PushDataDialog
        open={pushOpen}
        onOpenChange={setPushOpen}
        initialSelectedIds={pushInitialIds}
        initialMode={pushInitialMode}
        activeFilters={{
          q: debouncedQ,
          source,
          severity,
          impact_delivery: impact,
          status,
          push_status: pushStatus,
          date_from: dateFrom,
          date_to: dateTo,
        }}
        onPushed={loadData}
        onNavigate={onNavigate}
      />

      <AlertDialog
        open={deletingIssues.length > 0}
        onOpenChange={(v) => {
          if (!v) setDeletingIssues([]);
        }}
        title={deletingIssues.length === 1 ? "确认删除该问题单？" : `确认批量删除 ${deletingIssues.length} 条问题单？`}
        description={`问题单 ${deletingIssues.map((i) => i.issue_no).join("、")} 删除后将无法恢复，请谨慎操作。`}
        confirmLabel="确认删除"
        cancelLabel="取消"
        danger
        onConfirm={confirmDelete}
      />
    </div>
  );
}
