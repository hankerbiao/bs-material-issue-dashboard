import type { ComponentType } from "react";
import { EditIcon, TableIcon } from "@/components/Icons";
import { DashboardPage } from "@/pages/DashboardPage";
import { MaterialIssueCreatePage } from "@/pages/MaterialIssueCreatePage";

export type DashboardPreset = {
  resultFilter?: "all" | "Pass" | "Fail";
  escalateMrb?: "Y" | "";
  openCreate?: boolean;
};

export type DashboardProps = {
  onBackToDashboards: () => void;
  isAdmin?: boolean;
  initialPreset?: DashboardPreset | null;
  onPresetConsumed?: () => void;
};

export type DashboardDefinition = {
  id: string;
  title: string;
  shortTitle: string;
  category: string;
  description: string;
  highlights: string[];
  icon: ComponentType<{ size?: number }>;
  component: ComponentType<DashboardProps>;
};

export const DASHBOARDS: DashboardDefinition[] = [
  {
    id: "incoming-inspection",
    title: "来料检验明细",
    shortTitle: "来料检验",
    category: "独立看板 · IQC 来料质量",
    description: "独立的 16 列标准来料检验数据看板，支持批量 Excel 导入导出、缺陷筛选与 MRB 闭环追踪。",
    highlights: ["16 列标准字段", "Excel 导入导出", "MRB 处置追踪"],
    icon: TableIcon,
    component: DashboardPage,
  },
  {
    id: "material-issue-create",
    title: "物料问题单",
    shortTitle: "物料问题单",
    category: "独立表单 · BDMI 问题管理",
    description: "独立的 BDMI 物料问题单管理空间，支持分块创建问题单、查看已创建单据列表、查阅详情与补录 8D 措施。",
    highlights: ["问题单列表与详情", "分块进度校验", "8D 措施与附件补录"],
    icon: EditIcon,
    component: MaterialIssueCreatePage,
  },
];
