import type {
  AgentChatHistoryResponse,
  AgentChatTurnResponse,
  AgentConfigResponse,
  AgentConfigUpdateInput,
  AgentSandboxTestInput,
  AgentSandboxTestResponse,
  AgentTestConnectionInput,
  AgentTestConnectionResponse,
  AgentTraceItem,
  AiSurfacesResponse,
  ApprovalResolveInput,
  ChatThreadDeleteResponse,
  ChatThreadSummary,
  ContextAskInput,
  ContextAskResponse,
  ContextItemCreateInput,
  ContextItemSummary,
  DashboardResponse,
  DigestFeedResponse,
  DigestItem,
  DigestRefreshResponse,
  DigestSource,
  DigestSourceCreateInput,
  DigestSourceDeleteResponse,
  DigestSourceUpdateInput,
  DocumentUploadResponse,
  HealthResponse,
  InboxCaptureInput,
  InboxCaptureResponse,
  InboxRawRecord,
  LifeArea,
  McpServerPingResponse,
  McpServersListResponse,
  McpToolsDiscoveryResponse,
  MemoryConsolidationResponse,
  PagedAgentTracesResponse,
  PendingApproval,
  RhythmPreviewResponse,
  TaskCreateInput,
  TaskSummary,
  TaskUpdateInput,
  TaskWithContext,
  TelemetrySummary,
  TelegramTestInput,
  TelegramTestResponse,
  TrashListResponse,
  UserMemoryCreateInput,
  UserMemoryItem,
  WatchdogConfig,
  WatchdogConfigUpdateInput,
  WatchdogDeleteResponse,
  WatchdogTestAlertInput,
  WatchdogTestAlertResponse,
} from "../types/corbenix";

const TOKEN_STORAGE_KEY = "corbenix_api_token";
const DEFAULT_API_BASE_URL = "http://localhost:8000";

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return (configured && configured.trim() ? configured : DEFAULT_API_BASE_URL).replace(
    /\/+$/,
    ""
  );
}

export function buildWatchdogWsUrl(token: string): string {
  const base = getApiBaseUrl();
  let wsBase: string;
  if (base.startsWith("https://")) {
    wsBase = `wss://${base.slice("https://".length)}`;
  } else if (base.startsWith("http://")) {
    wsBase = `ws://${base.slice("http://".length)}`;
  } else {
    const loc = typeof window !== "undefined" ? window.location : null;
    const proto = loc?.protocol === "https:" ? "wss:" : "ws:";
    const host = loc?.host ?? "localhost:8000";
    wsBase = `${proto}//${host}${base.startsWith("/") ? base : `/${base}`}`;
  }
  return `${wsBase}/api/v1/watchdog/ws?token=${encodeURIComponent(token.trim())}`;
}

export function getStoredToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setStoredToken(token: string): void {
  try {
    const trimmed = token.trim();
    if (trimmed) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability in restricted contexts
  }
}

export function clearStoredToken(): void {
  setStoredToken("");
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: unknown; message?: unknown };
    if (typeof data.detail === "string" && data.detail.trim()) {
      return data.detail;
    }
    if (typeof data.message === "string" && data.message.trim()) {
      return data.message;
    }
  } catch {
    // Fallback to HTTP status text
  }
  return response.statusText || `HTTP ${response.status}`;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    auth?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const { method = "GET", body, token, auth = true, signal } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (body !== undefined && !isFormData) {
    headers["Content-Type"] = "application/json";
  }
  if (auth) {
    const resolvedToken = (token ?? getStoredToken()).trim();
    if (!resolvedToken) {
      throw new ApiError(401, "Vui lòng nhập mã truy cập cục bộ.");
    }
    headers["Authorization"] = `Bearer ${resolvedToken}`;
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
      signal,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Lỗi kết nối mạng";
    throw new ApiError(0, `Không thể kết nối tới máy chủ Corbenix (${reason}).`);
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function fetchAuthenticatedMediaBlobUrl(
  rawId: string,
  signal?: AbortSignal
): Promise<string> {
  const token = getStoredToken().trim();
  if (!token) {
    throw new ApiError(401, "Thiếu mã truy cập cục bộ để mở tệp đính kèm.");
  }

  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/inbox/${encodeURIComponent(rawId)}/media`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal,
    }
  );

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(response.status, detail);
  }

  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export const corbenixApi = {
  getHealth: () => apiRequest<HealthResponse>("/api/v1/health", { auth: false }),

  getDashboard: (token?: string) =>
    apiRequest<DashboardResponse>("/api/v1/dashboard", { token }),

  listTasks: (params?: { status?: string; life_area?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.life_area) qs.set("life_area", params.life_area);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<TaskSummary[]>(`/api/v1/tasks${suffix}`);
  },

  getTask: (taskId: string) =>
    apiRequest<TaskWithContext>(`/api/v1/tasks/${encodeURIComponent(taskId)}`),

  createTask: (payload: TaskCreateInput) =>
    apiRequest<TaskSummary>("/api/v1/tasks", { method: "POST", body: payload }),

  updateTask: (taskId: string, payload: TaskUpdateInput) =>
    apiRequest<TaskSummary>(`/api/v1/tasks/${encodeURIComponent(taskId)}`, {
      method: "PATCH",
      body: payload,
    }),

  deleteTask: (taskId: string) =>
    apiRequest<void>(`/api/v1/tasks/${encodeURIComponent(taskId)}`, {
      method: "DELETE",
    }),

  getTrashedTasks: () => apiRequest<TrashListResponse>("/api/v1/tasks/trash"),

  restoreTrashedTask: (taskId: string) =>
    apiRequest<TaskSummary>(`/api/v1/tasks/${encodeURIComponent(taskId)}/restore`, {
      method: "POST",
    }),

  permanentlyDeleteTask: (taskId: string) =>
    apiRequest<void>(`/api/v1/tasks/${encodeURIComponent(taskId)}?permanent=true`, {
      method: "DELETE",
    }),

  captureInbox: (payload: InboxCaptureInput) =>
    apiRequest<InboxCaptureResponse>("/api/v1/inbox/capture", {
      method: "POST",
      body: { source_channel: "web", ...payload },
    }),

  getInboxRaw: (rawId: string) =>
    apiRequest<InboxRawRecord>(`/api/v1/inbox/${encodeURIComponent(rawId)}`),

  searchContextItems: (query = "") => {
    const trimmed = query.trim();
    const suffix = trimmed ? `?q=${encodeURIComponent(trimmed)}` : "";
    return apiRequest<ContextItemSummary[]>(`/api/v1/context-items${suffix}`);
  },

  createContextItem: (payload: ContextItemCreateInput) =>
    apiRequest<ContextItemSummary>("/api/v1/context-items", {
      method: "POST",
      body: payload,
    }),

  listApprovals: () => apiRequest<PendingApproval[]>("/api/v1/approvals"),

  resolveApproval: (approvalId: string, payload: ApprovalResolveInput) =>
    apiRequest<PendingApproval>(
      `/api/v1/approvals/${encodeURIComponent(approvalId)}/resolve`,
      { method: "POST", body: payload }
    ),

  getRhythmPreview: (kind: "morning" | "evening") =>
    apiRequest<RhythmPreviewResponse>(
      `/api/v1/rhythm/preview?kind=${encodeURIComponent(kind)}`
    ),

  getTelemetrySummary: (month: string) =>
    apiRequest<TelemetrySummary>(
      `/api/v1/telemetry/summary?month=${encodeURIComponent(month)}`
    ),

  getTelemetryTraces: (limit = 50) =>
    apiRequest<AgentTraceItem[]>(
      `/api/v1/telemetry/traces?limit=${encodeURIComponent(String(limit))}`
    ),

  getTelemetryTracesPaged: (page = 1, pageSize = 15) =>
    apiRequest<PagedAgentTracesResponse>(
      `/api/v1/telemetry/traces/paged?page=${encodeURIComponent(String(page))}&page_size=${encodeURIComponent(String(pageSize))}`
    ),

  getAiSurfaces: (month: string) =>
    apiRequest<AiSurfacesResponse>(
      `/api/v1/telemetry/ai-surfaces?month=${encodeURIComponent(month)}`
    ),

  getAgentConfig: () => apiRequest<AgentConfigResponse>("/api/v1/agent-config"),

  updateAgentConfig: (payload: AgentConfigUpdateInput) =>
    apiRequest<AgentConfigResponse>("/api/v1/agent-config", {
      method: "PUT",
      body: payload,
    }),

  testAgentConnection: (payload: AgentTestConnectionInput) =>
    apiRequest<AgentTestConnectionResponse>("/api/v1/agent-config/test-connection", {
      method: "POST",
      body: payload,
    }),

  testTelegram: (payload: TelegramTestInput) =>
    apiRequest<TelegramTestResponse>("/api/v1/agent-config/test-telegram", {
      method: "POST",
      body: payload,
    }),

  sandboxTestAgent: (payload: AgentSandboxTestInput) =>
    apiRequest<AgentSandboxTestResponse>("/api/v1/agent-config/sandbox-test", {
      method: "POST",
      body: payload,
    }),

  getDigestFeed: (params?: { date?: string; saved_only?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set("date", params.date);
    if (params?.saved_only) qs.set("saved_only", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<DigestFeedResponse>(`/api/v1/digest${suffix}`);
  },

  toggleDigestSave: (itemId: string) =>
    apiRequest<DigestItem>(`/api/v1/digest/${encodeURIComponent(itemId)}/toggle-save`, {
      method: "POST",
    }),

  markDigestRead: (itemId: string) =>
    apiRequest<DigestItem>(`/api/v1/digest/${encodeURIComponent(itemId)}/mark-read`, {
      method: "POST",
    }),

  getDigestSources: () => apiRequest<DigestSource[]>("/api/v1/digest/sources"),

  createDigestSource: (payload: DigestSourceCreateInput) =>
    apiRequest<DigestSource>("/api/v1/digest/sources", {
      method: "POST",
      body: payload,
    }),

  updateDigestSource: (sourceId: string, payload: DigestSourceUpdateInput) =>
    apiRequest<DigestSource>(`/api/v1/digest/sources/${encodeURIComponent(sourceId)}`, {
      method: "PATCH",
      body: payload,
    }),

  deleteDigestSource: (sourceId: string) =>
    apiRequest<DigestSourceDeleteResponse>(
      `/api/v1/digest/sources/${encodeURIComponent(sourceId)}`,
      { method: "DELETE" }
    ),

  refreshDigest: () =>
    apiRequest<DigestRefreshResponse>("/api/v1/digest/refresh", {
      method: "POST",
    }),

  uploadContextDocument: (
    file: File,
    opts?: {
      life_area?: LifeArea;
      task_id?: string | null;
      chunk_size?: number;
      chunk_overlap?: number;
    }
  ) => {
    const formData = new FormData();
    formData.append("file", file);
    if (opts?.life_area) formData.append("life_area", opts.life_area);
    if (opts?.task_id) formData.append("task_id", opts.task_id);
    if (opts?.chunk_size !== undefined) formData.append("chunk_size", String(opts.chunk_size));
    if (opts?.chunk_overlap !== undefined)
      formData.append("chunk_overlap", String(opts.chunk_overlap));
    return apiRequest<DocumentUploadResponse>("/api/v1/context-items/upload-document", {
      method: "POST",
      body: formData,
    });
  },

  askContextDocuments: (payload: ContextAskInput) =>
    apiRequest<ContextAskResponse>("/api/v1/context-items/ask", {
      method: "POST",
      body: payload,
    }),

  getWatchdogConfig: () => apiRequest<WatchdogConfig>("/api/v1/watchdog/config"),

  updateWatchdogConfig: (payload: WatchdogConfigUpdateInput) =>
    apiRequest<WatchdogConfig>("/api/v1/watchdog/config", {
      method: "PUT",
      body: payload,
    }),

  testWatchdogAlert: (payload: WatchdogTestAlertInput) =>
    apiRequest<WatchdogTestAlertResponse>("/api/v1/watchdog/test-alert", {
      method: "POST",
      body: payload,
    }),

  deleteWatchdogSession: (sessionKey: string) =>
    apiRequest<WatchdogDeleteResponse>(
      `/api/v1/watchdog/sessions/${encodeURIComponent(sessionKey)}`,
      { method: "DELETE" }
    ),

  getMcpTools: () => apiRequest<McpToolsDiscoveryResponse>("/api/v1/mcp/tools"),

  getMcpServers: () => apiRequest<McpServersListResponse>("/api/v1/mcp/servers"),

  pingMcpServer: (serverId: string) =>
    apiRequest<McpServerPingResponse>(
      `/api/v1/mcp/servers/${encodeURIComponent(serverId)}/ping`,
      { method: "POST" }
    ),

  listAgentChatThreads: () => apiRequest<ChatThreadSummary[]>("/api/v1/agent-chat/threads"),

  createAgentChatThread: (title?: string | null) =>
    apiRequest<ChatThreadSummary>("/api/v1/agent-chat/threads", {
      method: "POST",
      body: title !== undefined ? { title } : {},
    }),

  deleteAgentChatThread: (threadId: string) =>
    apiRequest<ChatThreadDeleteResponse>(
      `/api/v1/agent-chat/threads/${encodeURIComponent(threadId)}`,
      { method: "DELETE" }
    ),

  getAgentChatHistory: (threadId = "default", limit = 30) =>
    apiRequest<AgentChatHistoryResponse>(
      `/api/v1/agent-chat/history?thread_id=${encodeURIComponent(threadId)}&limit=${encodeURIComponent(String(limit))}`
    ),

  sendAgentChatMessage: (message: string, threadId = "default") =>
    apiRequest<AgentChatTurnResponse>("/api/v1/agent-chat/messages", {
      method: "POST",
      body: { message, thread_id: threadId },
    }),

  clearAgentChatHistory: (threadId = "default") =>
    apiRequest<{ cleared: boolean; thread_id: string }>(
      `/api/v1/agent-chat/history?thread_id=${encodeURIComponent(threadId)}`,
      { method: "DELETE" }
    ),

  getAgentMemories: () => apiRequest<UserMemoryItem[]>("/api/v1/agent-chat/memories"),

  createAgentMemory: (payload: UserMemoryCreateInput) => {
    const asciiSlug = payload.content
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 64);
    const suffix = Date.now().toString(36);
    const derivedKey = `${payload.category}:${asciiSlug || "note"}_${suffix}`.slice(0, 128);
    return apiRequest<UserMemoryItem>("/api/v1/agent-chat/memories", {
      method: "POST",
      body: {
        ...payload,
        memory_key: payload.memory_key?.trim() || derivedKey,
      },
    });
  },

  deleteAgentMemory: (memoryId: string) =>
    apiRequest<{ deleted: boolean; id: string }>(
      `/api/v1/agent-chat/memories/${encodeURIComponent(memoryId)}`,
      { method: "DELETE" }
    ),

  consolidateAgentMemories: () =>
    apiRequest<MemoryConsolidationResponse>("/api/v1/agent-chat/memories/consolidate", {
      method: "POST",
    }),
};
