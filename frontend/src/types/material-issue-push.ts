export type MaterialIssuePushSettings = {
  dailyEnabled: boolean;
  dailyTime: string;
  endpointUrl: string;
  tokenConfigured: boolean;
  lastScheduledDate: string;
  lastRunAt: string;
  lastRunSummary: string;
};

export type UpdateMaterialIssuePushSettings = {
  dailyEnabled: boolean;
  dailyTime: string;
  endpointUrl: string;
  bearerToken?: string;
  clearToken?: boolean;
};

export type MaterialIssuePushResult = {
  id: number;
  issueNo: string;
  status: "success" | "failed" | "skipped";
  message: string;
  httpStatus?: number;
};

export type MaterialIssuePushResponse = {
  results: MaterialIssuePushResult[];
  successCount: number;
  failedCount: number;
  skippedCount: number;
};
