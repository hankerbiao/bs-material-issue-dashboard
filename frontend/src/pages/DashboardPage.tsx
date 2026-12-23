import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/api/client";
import type { DashboardProps } from "@/dashboards/registry";
import {
  DEFECT_TYPE_OPTIONS,
  ESCALATE_MRB_OPTIONS,
  INSPECTION_COLUMNS,
  MATERIAL_CATEGORY_OPTIONS,
  type Inspection,
  type InspectionStats,
} from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type DataColumn, type DataRow, type TagTone } from "@/components/ui/data-table";
import { DateRangePicker, type DateRange, type RangePreset } from "@/components/ui/date-range-picker";
import { AlertDialog } from "@/components/ui/dialog";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterMenu, type FilterGroup, type FilterValue } from "@/components/ui/filter-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Pagination } from "@/components/ui/pagination";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { TextField } from "@/components/ui/text-field";
import { Tooltip } from "@/components/ui/tooltip";
import {
  CheckCircleIcon,
  CopyIcon,
  DownloadIcon,
  EditIcon,
  EyeIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TableIcon,
  TrashIcon,
} from "@/components/Icons";
import { ImportExcelDialog } from "@/components/ImportExcelDialog";
import { InspectionDetailDialog } from "@/components/InspectionDetailDialog";
import { InspectionFormDialog } from "@/components/InspectionFormDialog";
import { useToast } from "@/components/Toast";

const TAG_TONES: Record<string, TagTone> = {
  Pass: "green",
  Fail: "pink",
  Y: "amber",
  N: "gray",
  外观不良: "amber",
  组装或结构不良: "amber",
  尺寸不良: "amber",
  功能不良: "pink",
  混错料: "pink",
  包装不良: "blue",
  标签或条码不良: "blue",
  "D/C超期": "violet",
  材料资讯异常: "violet",
  禁用物料: "pink",
};

const FILTER_GROUPS: FilterGroup[] = [
  {
    id: "material_category",
    label: "物料类别",
    chipPrefix: "类别：",
    options: MATERIAL_CATEGORY_OPTIONS.map((o) => ({ id: o.value, label: o.label })),
  },
  {
    id: "defect_type",
    label: "缺陷类型",
    chipPrefix: "缺陷：",
    options: DEFECT_TYPE_OPTIONS.map((o) => ({ id: o.value, label: o.label })),
  },
  {
    id: "escalate_mrb",
    label: "升级MRB（Y/N）",
    chipPrefix: "MRB：",
    options: ESCALATE_MRB_OPTIONS.map((o) => ({ id: o.value, label: o.label })),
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

export function DashboardPage({ initialPreset, onPresetConsumed }: DashboardProps) {
  const toast = useToast();

  const [stats, setStats] = useState<InspectionStats | null>(null);
  const [items, setItems] = useState<Inspection[]>([]);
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
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [dateRange, setDateRange] = useState<DateRange | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const dateWrapRef = useRef<HTMLDivElement>(null);
  const [resultFilter, setResultFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"compact" | "full">("compact");
  const [batchMode, setBatchMode] = useState(false);

  // Dialogs
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<Inspection | null>(null);
  const [duplicateFrom, setDuplicateFrom] = useState<Inspection | null>(null);
  const [detailRecord, setDetailRecord] = useState<Inspection | null>(null);
  const [deletingRecords, setDeletingRecords] = useState<Inspection[]>([]);

  // Consume navigation preset from workbench home
  useEffect(() => {
    if (!initialPreset) return;
    if (initialPreset.resultFilter) {
      setResultFilter(initialPreset.resultFilter);
      setPage(1);
    }
    if (initialPreset.escalateMrb === "Y") {
      setFilters((prev) => ({ ...prev, escalate_mrb: ["Y"] }));
      setPage(1);
    }
    if (initialPreset.openCreate) {
      setEditingRecord(null);
      setDuplicateFrom(null);
      setFormOpen(true);
    }
    onPresetConsumed?.();
  }, [initialPreset, onPresetConsumed]);

  const materialCategory = filters.material_category?.[0] ?? "all";
  const defectType = filters.defect_type?.[0] ?? "all";
  const escalateMRB = filters.escalate_mrb?.[0] ?? "all";
  const dateFrom = dateRange ? fmtYMD(dateRange.start) : "";
  const dateTo = dateRange ? fmtYMD(dateRange.end) : "";

  const activeFilterCount =
    (filters.material_category?.length ?? 0) +
    (filters.defect_type?.length ?? 0) +
    (filters.escalate_mrb?.length ?? 0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [q]);

  // Keyboard shortcuts: '/' focuses search, 'Escape' closes popovers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (filterOpen) setFilterOpen(false);
        if (dateOpen) setDateOpen(false);
        return;
      }
      if (
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !formOpen &&
        !importOpen &&
        !detailRecord &&
        deletingRecords.length === 0
      ) {
        const target = e.target as HTMLElement | null;
        const isInput =
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable);
        if (!isInput) {
          e.preventDefault();
          searchInputRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filterOpen, dateOpen, formOpen, importOpen, detailRecord, deletingRecords.length]);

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

  const loadInspections = useCallback(async () => {
    setLoading(true);
    try {
      const listRes = await api.listInspections({
        q: debouncedQ,
        material_category: materialCategory,
        inspection_result: resultFilter,
        defect_type: defectType,
        escalate_mrb: escalateMRB,
        date_from: dateFrom,
        date_to: dateTo,
        page,
        page_size: pageSize,
      });
      setItems(listRes.items);
      setTotal(listRes.total);
      setSelectedIds([]);
    } catch (err) {
      toast.push("error", "加载检验记录失败", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, materialCategory, resultFilter, defectType, escalateMRB, dateFrom, dateTo, page, pageSize, toast]);

  const loadData = useCallback(async () => {
    await Promise.all([loadInspections(), loadStats()]);
  }, [loadInspections, loadStats]);

  useEffect(() => {
    loadInspections();
  }, [loadInspections]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleExport = useCallback(() => {
    const url = api.getExportUrl({
      q: debouncedQ,
      material_category: materialCategory,
      inspection_result: resultFilter,
      defect_type: defectType,
      escalate_mrb: escalateMRB,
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
      "正在导出标准 Excel 文档",
      dateFrom && dateTo
        ? `已按检验时间 ${dateFrom} ~ ${dateTo} 导出标准 16 列 .xlsx`
        : "已按参考文档格式生成标准 16 列 .xlsx 文件"
    );
  }, [debouncedQ, materialCategory, resultFilter, defectType, escalateMRB, dateFrom, dateTo, toast]);

  const handleDownloadTemplate = useCallback(() => {
    const a = document.createElement("a");
    a.href = api.getTemplateUrl();
    a.download = "";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.push("info", "正在下载 16 列标准导入模板 (.xlsx)");
  }, [toast]);

  const resetFilters = useCallback(() => {
    setQ("");
    setDebouncedQ("");
    setFilters({});
    setDateRange(null);
    setResultFilter("all");
    setPage(1);
  }, []);

  const openCreate = useCallback(() => {
    setEditingRecord(null);
    setDuplicateFrom(null);
    setFormOpen(true);
  }, []);

  const openEdit = useCallback((it: Inspection) => {
    setDuplicateFrom(null);
    setEditingRecord(it);
    setFormOpen(true);
  }, []);

  const openDuplicate = useCallback((it: Inspection) => {
    setEditingRecord(null);
    setDuplicateFrom(it);
    setFormOpen(true);
  }, []);

  const visibleColumns = useMemo(
    () => (viewMode === "full" ? INSPECTION_COLUMNS : INSPECTION_COLUMNS.filter((c) => c.compact)),
    [viewMode]
  );

  const dataColumns: DataColumn[] = useMemo(() => {
    const cols: DataColumn[] = visibleColumns.map((col) => {
      let type: DataColumn["type"] = "text";
      if (
        col.key === "inspection_result" ||
        col.key === "defect_type" ||
        col.key === "escalate_mrb"
      ) {
        type = "tag";
      } else if (col.key === "incoming_qty" || col.key === "sample_qty") {
        type = "number";
      }
      return {
        key: String(col.key),
        label: col.label,
        type,
        width: col.width ? `${col.width}px` : undefined,
        editable: false,
      };
    });

    cols.push({
      key: "_actions",
      label: "操作",
      type: "actions",
      width: "152px",
      pinned: "right",
      sortable: false,
      editable: false,
    });
    return cols;
  }, [visibleColumns]);

  const dataRows: DataRow[] = useMemo(
    () =>
      items.map((it) => {
        const row: DataRow = { id: String(it.id) };
        for (const col of INSPECTION_COLUMNS) {
          if (col.key === "incoming_qty" || col.key === "sample_qty") {
            row[String(col.key)] = it[col.key];
          } else {
            row[String(col.key)] = String(it[col.key] ?? "");
          }
        }
        row._actions = (
          <div className="row-actions" onClick={(e) => e.stopPropagation()}>
            <Tooltip content="查看详情">
              <IconButton
                icon={<EyeIcon size={14} />}
                label="查看详情"
                variant="ghost"
                size="sm"
                onClick={() => setDetailRecord(it)}
              />
            </Tooltip>
            <Tooltip content="编辑记录">
              <IconButton
                icon={<EditIcon size={14} />}
                label="编辑记录"
                variant="ghost"
                size="sm"
                onClick={() => openEdit(it)}
              />
            </Tooltip>
            <Tooltip content="复制新建">
              <IconButton
                icon={<CopyIcon size={14} />}
                label="复制新建"
                variant="ghost"
                size="sm"
                onClick={() => openDuplicate(it)}
              />
            </Tooltip>
            <Tooltip content="删除记录">
              <IconButton
                icon={<TrashIcon size={14} />}
                label="删除记录"
                variant="ghost"
                size="sm"
                className="row-action-danger"
                onClick={() => setDeletingRecords([it])}
              />
            </Tooltip>
          </div>
        );
        return row;
      }),
    [items, openEdit, openDuplicate]
  );

  const selectedRecords = useMemo(
    () => items.filter((it) => selectedIds.includes(String(it.id))),
    [items, selectedIds]
  );
  const singleSelected = selectedRecords.length === 1 ? selectedRecords[0] : null;

  const activeChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (debouncedQ) {
      chips.push({
        key: "q",
        label: `关键词：${debouncedQ}`,
        onRemove: () => {
          setQ("");
          setDebouncedQ("");
          setPage(1);
        },
      });
    }
    if (resultFilter !== "all") {
      chips.push({
        key: "result",
        label: `检验结果：${resultFilter}`,
        onRemove: () => {
          setResultFilter("all");
          setPage(1);
        },
      });
    }
    if (materialCategory !== "all") {
      chips.push({
        key: "category",
        label: `物料类别：${materialCategory}`,
        onRemove: () => {
          setFilters((prev) => ({ ...prev, material_category: [] }));
          setPage(1);
        },
      });
    }
    if (defectType !== "all") {
      chips.push({
        key: "defect",
        label: `缺陷类型：${defectType}`,
        onRemove: () => {
          setFilters((prev) => ({ ...prev, defect_type: [] }));
          setPage(1);
        },
      });
    }
    if (escalateMRB !== "all") {
      chips.push({
        key: "mrb",
        label: `升级 MRB：${escalateMRB === "Y" ? "是 (Y)" : "否 (N)"}`,
        onRemove: () => {
          setFilters((prev) => ({ ...prev, escalate_mrb: [] }));
          setPage(1);
        },
      });
    }
    if (dateRange) {
      chips.push({
        key: "date",
        label: `检验时间：${dateFrom} ~ ${dateTo}`,
        onRemove: () => {
          setDateRange(null);
          setPage(1);
        },
      });
    }
    return chips;
  }, [debouncedQ, resultFilter, materialCategory, defectType, escalateMRB, dateRange, dateFrom, dateTo]);

  const hasActiveFilter = activeChips.length > 0;

  async function confirmDelete() {
    if (!deletingRecords.length) return;
    try {
      await Promise.all(
        deletingRecords.filter((i) => i.id).map((i) => api.deleteInspection(i.id!))
      );
      toast.push(
        "success",
        deletingRecords.length === 1 ? "已删除检验记录" : `已批量删除 ${deletingRecords.length} 条检验记录`,
        deletingRecords.map((i) => `#${i.id} ${i.mpn}`).join("、")
      );
      setDeletingRecords([]);
      loadData();
    } catch (err) {
      toast.push("error", "删除失败", err instanceof Error ? err.message : undefined);
    }
  }

  const passRate = stats && stats.total > 0 ? Math.round((stats.pass_count / stats.total) * 100) : 0;
  const tableKey = `${viewMode}-${batchMode ? "batch" : "view"}-${page}-${pageSize}-${items.map((i) => `${i.id}:${i.updated_at}`).join("|")}`;

  function toggleBatchMode() {
    setBatchMode((prev) => {
      if (prev) setSelectedIds([]);
      return !prev;
    });
  }

  return (
    <div className="page-container page-container--compact anim-fade-up">
      {/* KPI Strip + Primary Actions */}
      <header className="page-header page-header--compact">
        <div className="header-left-cluster">
          <div className="metric-strip" role="region" aria-label="关键统计与快速筛选">
            <button
              type="button"
              className="metric-pill"
              data-active={!hasActiveFilter || undefined}
              aria-pressed={!hasActiveFilter}
              onClick={resetFilters}
              title="点击查看全部检验记录"
            >
              <span className="metric-pill-label">全部记录</span>
              <strong className="metric-pill-val">{stats ? stats.total.toLocaleString("zh-CN") : "—"}</strong>
              <span className="metric-pill-sub">良率 {passRate}%</span>
            </button>

            <button
              type="button"
              className="metric-pill metric-pill--success"
              data-active={resultFilter === "Pass" || undefined}
              aria-pressed={resultFilter === "Pass"}
              onClick={() => {
                setResultFilter(resultFilter === "Pass" ? "all" : "Pass");
                setPage(1);
              }}
              title="点击筛选检验通过（Pass）记录"
            >
              <span className="tone-dot tone-dot--success" />
              <span className="metric-pill-label">Pass</span>
              <strong className="metric-pill-val">{stats ? stats.pass_count.toLocaleString("zh-CN") : "—"}</strong>
            </button>

            <button
              type="button"
              className="metric-pill metric-pill--danger"
              data-active={resultFilter === "Fail" || undefined}
              aria-pressed={resultFilter === "Fail"}
              onClick={() => {
                setResultFilter(resultFilter === "Fail" ? "all" : "Fail");
                setPage(1);
              }}
              title="点击筛选检验不通过（Fail）记录"
            >
              <span className="tone-dot tone-dot--danger" />
              <span className="metric-pill-label">Fail</span>
              <strong className="metric-pill-val">{stats ? stats.fail_count.toLocaleString("zh-CN") : "—"}</strong>
            </button>

            <button
              type="button"
              className="metric-pill metric-pill--warn"
              data-active={escalateMRB === "Y" || undefined}
              aria-pressed={escalateMRB === "Y"}
              onClick={() => {
                setFilters((prev) => ({
                  ...prev,
                  escalate_mrb: prev.escalate_mrb?.[0] === "Y" ? [] : ["Y"],
                }));
                setPage(1);
              }}
              title="点击筛选升级 MRB 记录"
            >
              <span className="tone-dot tone-dot--warning" />
              <span className="metric-pill-label">升级 MRB</span>
              <strong className="metric-pill-val">{stats ? stats.mrb_count.toLocaleString("zh-CN") : "—"}</strong>
              {stats && stats.mrb_open_count > 0 && (
                <span className="metric-pill-sub metric-pill-sub--warn">进行中 {stats.mrb_open_count}</span>
              )}
            </button>
          </div>
        </div>

        <div className="page-actions">
          <DropdownMenu
            align="end"
            width={200}
            trigger={({ triggerProps }) => (
              <Button variant="secondary" size="sm" icon={<DownloadIcon size={14} />} {...triggerProps}>
                Excel 导入导出
              </Button>
            )}
            items={[
              {
                label: "批量导入 Excel (.xlsx)",
                icon: <PlusIcon size={14} />,
                onSelect: () => setImportOpen(true),
              },
              {
                label: hasActiveFilter ? "导出当前筛选结果" : "导出全部标准 16 列",
                icon: <DownloadIcon size={14} />,
                onSelect: handleExport,
              },
              {
                label: "下载 16 列标准模板",
                icon: <TableIcon size={14} />,
                divider: true,
                onSelect: handleDownloadTemplate,
              },
            ]}
          />

          <Button
            variant={batchMode ? "primary" : "secondary"}
            size="sm"
            icon={<CheckCircleIcon size={14} />}
            onClick={toggleBatchMode}
          >
            {batchMode ? "完成批量选择" : "批量选择"}
          </Button>

          <Button variant="primary" size="sm" icon={<PlusIcon size={15} />} onClick={openCreate}>
            新建检验记录
          </Button>
        </div>
      </header>

      {/* Filter Toolbar + DataTable */}
      <Card className="table-card table-card--fill">
        <CardContent className="table-card-body">
          <div className="toolbar">
            <div className="toolbar-left">
              <TextField
                ref={searchInputRef}
                className="toolbar-search"
                size="sm"
                prefix={<SearchIcon size={15} />}
                suffix={!q ? <kbd className="search-kbd-hint">/</kbd> : undefined}
                placeholder="搜索 OXM、检验地点、物料类别、供应商、MPN、Lot No 或 D/C..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                clearable
              />

              <div className="filter-popover-wrap" ref={filterWrapRef}>
                <Button
                  variant={activeFilterCount > 0 ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => {
                    setDateOpen(false);
                    setFilterOpen((o) => !o);
                  }}
                >
                  组合筛选
                  {activeFilterCount > 0 && (
                    <Badge tone="info" count={activeFilterCount} />
                  )}
                </Button>
                {filterOpen && (
                  <div className="filter-popover-panel">
                    <FilterMenu
                      title="组合筛选（物料类别 / 缺陷类型 / MRB）"
                      groups={FILTER_GROUPS}
                      defaultOpen={["defect_type", "escalate_mrb"]}
                      value={filters}
                      onChange={(next) => {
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

              <div className="filter-popover-wrap" ref={dateWrapRef}>
                <Button
                  variant={dateRange ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => {
                    setFilterOpen(false);
                    setDateOpen((o) => !o);
                  }}
                >
                  {dateRange ? `${dateFrom} ~ ${dateTo}` : "检验时间范围"}
                </Button>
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
            </div>

            <div className="toolbar-right">
              <SegmentedControl
                size="sm"
                value={viewMode}
                onChange={(v) => setViewMode(v as "compact" | "full")}
                options={[
                  { value: "compact", label: "精简 11 列" },
                  { value: "full", label: "全量 16 列" },
                ]}
              />

              <Tooltip content="刷新数据">
                <IconButton
                  icon={<RefreshIcon size={15} />}
                  label="刷新列表"
                  variant="secondary"
                  size="sm"
                  onClick={loadData}
                />
              </Tooltip>
            </div>
          </div>

          {hasActiveFilter && (
            <div className="active-filters-bar" role="region" aria-label="当前已启用筛选条件">
              <span className="active-filters-bar__label">当前筛选</span>
              <div className="active-filters-bar__chips">
                {activeChips.map((chip) => (
                  <span key={chip.key} className="active-filter-chip">
                    <span>{chip.label}</span>
                    <button
                      type="button"
                      className="active-filter-chip__remove"
                      aria-label={`移除筛选 ${chip.label}`}
                      onClick={chip.onRemove}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <button type="button" className="active-filters-bar__clear" onClick={resetFilters}>
                清空全部
              </button>
            </div>
          )}

          {batchMode && selectedRecords.length > 0 && (
            <div className="selection-bar">
              <span className="selection-bar-info">
                已勾选 <strong>{selectedRecords.length}</strong> 条检验记录
                {singleSelected ? `（#${singleSelected.id} · ${singleSelected.material_category} / ${singleSelected.mpn}）` : ""}
              </span>
              <div className="selection-bar-actions">
                {singleSelected && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<EyeIcon size={14} />}
                      onClick={() => setDetailRecord(singleSelected)}
                    >
                      查看详情
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<EditIcon size={14} />}
                      onClick={() => openEdit(singleSelected)}
                    >
                      编辑
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<CopyIcon size={14} />}
                      onClick={() => openDuplicate(singleSelected)}
                    >
                      复制新建
                    </Button>
                  </>
                )}
                <Button
                  variant="destructive"
                  size="sm"
                  icon={<TrashIcon size={14} />}
                  onClick={() => setDeletingRecords(selectedRecords)}
                >
                  {selectedRecords.length === 1 ? "删除" : `批量删除 (${selectedRecords.length})`}
                </Button>
              </div>
            </div>
          )}

          <div
            className="table-scroll-wrap dt-host inspections-dt-host"
            onClick={(e) => {
              const td = (e.target as HTMLElement).closest('td[data-cell$="-0"]');
              if (!td) return;
              const tr = td.closest("tr[data-row-id]");
              const rowId = tr?.getAttribute("data-row-id");
              const found = items.find((it) => String(it.id) === rowId);
              if (found) setDetailRecord(found);
            }}
          >
            {loading ? (
              <div className="table-skeleton">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} className="skeleton-row">
                    <Skeleton width="10%" height={16} />
                    <Skeleton width="13%" height={16} />
                    <Skeleton width="12%" height={16} />
                    <Skeleton width="22%" height={16} />
                    <Skeleton width="14%" height={16} />
                    <Skeleton width="10%" height={16} />
                    <Skeleton width="10%" height={16} />
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                bare
                tall
                title={hasActiveFilter ? "未找到匹配的检验记录" : "暂无来料检验记录"}
                text={
                  hasActiveFilter
                    ? "请尝试调整筛选条件或清空搜索关键词"
                    : "点击「新建检验记录」或从右上角「Excel 导入导出」批量导入 16 列标准数据"
                }
                action={
                  hasActiveFilter ? (
                    <Button variant="secondary" size="sm" onClick={resetFilters}>
                      清空筛选条件
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={openCreate}>
                      新建检验记录
                    </Button>
                  )
                }
              />
            ) : (
              <DataTable
                key={tableKey}
                className="portal-data-table"
                title="来料检验明细"
                columns={dataColumns}
                rows={dataRows}
                tagTones={TAG_TONES}
                editable={false}
                selectable={batchMode}
                hideHeader
                hideFooter
                onSelectionChange={setSelectedIds}
                onRowDoubleClick={(rowId) => {
                  const found = items.find((it) => String(it.id) === rowId);
                  if (found) setDetailRecord(found);
                }}
              />
            )}
          </div>

          {total > 0 && (
            <div className="table-pagination">
              <span className="pagination-meta">
                共 <strong>{total.toLocaleString("zh-CN")}</strong> 条记录 ·{" "}
                {viewMode === "full" ? "全量 16 列（支持横向滚动）" : "精简 11 列"} · 双击行或点击右侧图标快速操作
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
      <InspectionFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingRecord={editingRecord}
        duplicateFrom={duplicateFrom}
        onSaved={loadData}
      />

      <ImportExcelDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={loadData}
      />

      <InspectionDetailDialog
        record={detailRecord}
        open={Boolean(detailRecord)}
        onOpenChange={(v) => {
          if (!v) setDetailRecord(null);
        }}
        onEdit={openEdit}
        onDuplicate={openDuplicate}
      />

      <AlertDialog
        open={deletingRecords.length > 0}
        onOpenChange={(v) => {
          if (!v) setDeletingRecords([]);
        }}
        title={deletingRecords.length === 1 ? "确认删除该检验记录？" : `确认批量删除 ${deletingRecords.length} 条检验记录？`}
        description={`记录 ${deletingRecords.map((i) => `#${i.id} (${i.mpn})`).join("、")} 删除后将无法恢复，请谨慎操作。`}
        confirmLabel="确认删除"
        cancelLabel="取消"
        danger
        onConfirm={confirmDelete}
      />
    </div>
  );
}
