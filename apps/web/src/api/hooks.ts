import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { corbenixApi } from "./client";
import type {
  AgentChatHistoryResponse,
  AgentChatMessage,
  AgentConfigUpdateInput,
  AgentSandboxTestInput,
  AgentTestConnectionInput,
  ApprovalResolveInput,
  ContextAskInput,
  ContextItemCreateInput,
  DigestSourceCreateInput,
  DigestSourceUpdateInput,
  InboxCaptureInput,
  LifeArea,
  TaskCreateInput,
  TaskStatus,
  TaskUpdateInput,
  TelegramTestInput,
  UserMemoryCreateInput,
  WatchdogConfigUpdateInput,
  WatchdogTestAlertInput,
} from "../types/corbenix";

export const queryKeys = {
  health: ["health"] as const,
  dashboard: ["dashboard"] as const,
  tasks: ["tasks"] as const,
  tasksFiltered: (status?: TaskStatus, lifeArea?: LifeArea) =>
    ["tasks", status ?? "all", lifeArea ?? "all"] as const,
  taskDetail: (taskId: string) => ["task-detail", taskId] as const,
  contextItems: (query: string) => ["context-items", query] as const,
  inboxRaw: (rawId: string) => ["inbox-raw", rawId] as const,
  approvals: ["approvals"] as const,
  rhythm: (kind: "morning" | "evening") => ["rhythm", kind] as const,
  telemetrySummary: (month: string) => ["telemetry-summary", month] as const,
  telemetryTraces: (limit: number) => ["telemetry-traces", limit] as const,
  telemetryTracesPaged: (page: number, pageSize: number) =>
    ["telemetry-traces-paged", page, pageSize] as const,
  aiSurfaces: (month: string) => ["telemetry-ai-surfaces", month] as const,
  agentConfig: ["agent-config"] as const,
  digestFeed: (date?: string, savedOnly?: boolean) =>
    ["digest-feed", date ?? "latest", Boolean(savedOnly)] as const,
  digestSources: ["digest-sources"] as const,
  agentChatHistory: (threadId = "default") =>
    ["agent-chat-history", threadId] as const,
  agentChatThreads: ["agent-chat-threads"] as const,
  agentMemories: ["agent-memories"] as const,
  trash: ["tasks-trash"] as const,
  mcpTools: ["mcp-tools"] as const,
  mcpServers: ["mcp-servers"] as const,
  watchdogConfig: ["watchdog-config"] as const,
};

export function useHealthQuery() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: () => corbenixApi.getHealth(),
    staleTime: 30_000,
  });
}

export function useDashboardQuery(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.dashboard,
    queryFn: () => corbenixApi.getDashboard(),
    enabled,
    staleTime: 10_000,
    refetchInterval: enabled ? 20_000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
    placeholderData: (prev) => prev,
  });
}

export function useTasksQuery(
  params: { status?: TaskStatus; life_area?: LifeArea } | undefined,
  enabled: boolean
) {
  return useQuery({
    queryKey: queryKeys.tasksFiltered(params?.status, params?.life_area),
    queryFn: () => corbenixApi.listTasks(params),
    enabled,
    staleTime: 10_000,
    refetchInterval: enabled ? 20_000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
    placeholderData: (prev) => prev,
  });
}

export function useTaskDetailQuery(taskId: string | null) {
  return useQuery({
    queryKey: queryKeys.taskDetail(taskId ?? ""),
    queryFn: () => corbenixApi.getTask(taskId!),
    enabled: Boolean(taskId),
  });
}

export function useCreateTaskMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: TaskCreateInput) => corbenixApi.createTask(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
    },
  });
}

export function useUpdateTaskMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: TaskUpdateInput }) =>
      corbenixApi.updateTask(id, payload),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
      void qc.invalidateQueries({ queryKey: queryKeys.taskDetail(vars.id) });
    },
  });
}

export function useDeleteTaskMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => corbenixApi.deleteTask(taskId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
      void qc.invalidateQueries({ queryKey: queryKeys.trash });
    },
  });
}

export function useTrashedTasksQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.trash,
    queryFn: () => corbenixApi.getTrashedTasks(),
    enabled,
    staleTime: 10_000,
    refetchOnWindowFocus: "always",
    placeholderData: (prev) => prev,
  });
}

export function useRestoreTaskMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => corbenixApi.restoreTrashedTask(taskId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
      void qc.invalidateQueries({ queryKey: queryKeys.trash });
    },
  });
}

export function usePermanentDeleteTaskMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => corbenixApi.permanentlyDeleteTask(taskId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.trash });
    },
  });
}

export function useQuickCaptureMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: InboxCaptureInput) => corbenixApi.captureInbox(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
      void qc.invalidateQueries({ queryKey: ["context-items"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-summary"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-traces"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-ai-surfaces"] });
    },
  });
}

export function useContextItemsQuery(query: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.contextItems(query),
    queryFn: () => corbenixApi.searchContextItems(query),
    enabled,
    staleTime: 15_000,
  });
}

export function useCreateContextItemMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ContextItemCreateInput) =>
      corbenixApi.createContextItem(payload),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: ["context-items"] });
      if (vars.task_id) {
        void qc.invalidateQueries({ queryKey: queryKeys.taskDetail(vars.task_id) });
      }
    },
  });
}

export function useInboxRawQuery(rawId: string | null) {
  return useQuery({
    queryKey: queryKeys.inboxRaw(rawId ?? ""),
    queryFn: () => corbenixApi.getInboxRaw(rawId!),
    enabled: Boolean(rawId),
  });
}

export function useResolveApprovalMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      approvalId,
      payload,
    }: {
      approvalId: string;
      payload: ApprovalResolveInput;
    }) => corbenixApi.resolveApproval(approvalId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: queryKeys.approvals });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
      void qc.invalidateQueries({ queryKey: ["agent-chat-history"] });
    },
  });
}

export function useRhythmPreviewQuery(kind: "morning" | "evening", enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.rhythm(kind),
    queryFn: () => corbenixApi.getRhythmPreview(kind),
    enabled,
  });
}

export function useTelemetrySummaryQuery(month: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.telemetrySummary(month),
    queryFn: () => corbenixApi.getTelemetrySummary(month),
    enabled,
    staleTime: 15_000,
  });
}

export function useTelemetryTracesQuery(limit: number, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.telemetryTraces(limit),
    queryFn: () => corbenixApi.getTelemetryTraces(limit),
    enabled,
    staleTime: 15_000,
  });
}

export function useTelemetryTracesPagedQuery(
  page: number,
  pageSize: number,
  enabled: boolean
) {
  return useQuery({
    queryKey: queryKeys.telemetryTracesPaged(page, pageSize),
    queryFn: () => corbenixApi.getTelemetryTracesPaged(page, pageSize),
    enabled,
    staleTime: 15_000,
  });
}

export function useAiSurfacesQuery(month: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.aiSurfaces(month),
    queryFn: () => corbenixApi.getAiSurfaces(month),
    enabled,
    staleTime: 15_000,
  });
}

export function useAgentConfigQuery(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.agentConfig,
    queryFn: () => corbenixApi.getAgentConfig(),
    enabled,
    staleTime: 15_000,
  });
}

export function useUpdateAgentConfigMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AgentConfigUpdateInput) =>
      corbenixApi.updateAgentConfig(payload),
    onSuccess: (updated) => {
      qc.setQueryData(queryKeys.agentConfig, updated);
      void qc.invalidateQueries({ queryKey: ["telemetry-ai-surfaces"] });
    },
  });
}

export function useTestAgentConnectionMutation() {
  return useMutation({
    mutationFn: (payload: AgentTestConnectionInput) =>
      corbenixApi.testAgentConnection(payload),
  });
}

export function useTestTelegramMutation() {
  return useMutation({
    mutationFn: (payload: TelegramTestInput) =>
      corbenixApi.testTelegram(payload),
  });
}

export function useSandboxTestAgentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AgentSandboxTestInput) =>
      corbenixApi.sandboxTestAgent(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["telemetry-summary"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-traces"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-traces-paged"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-ai-surfaces"] });
    },
  });
}

export function useDigestFeedQuery(
  params: { date?: string; saved_only?: boolean } | undefined,
  enabled: boolean
) {
  return useQuery({
    queryKey: queryKeys.digestFeed(params?.date, params?.saved_only),
    queryFn: () => corbenixApi.getDigestFeed(params),
    enabled,
    staleTime: 30_000,
  });
}

export function useToggleDigestSaveMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => corbenixApi.toggleDigestSave(itemId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["digest-feed"] });
    },
  });
}

export function useMarkDigestReadMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => corbenixApi.markDigestRead(itemId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["digest-feed"] });
    },
  });
}

export function useDeleteWatchdogSessionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sessionKey: string) => corbenixApi.deleteWatchdogSession(sessionKey),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: ["telemetry-ai-surfaces"] });
    },
  });
}

export function useWatchdogConfigQuery(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.watchdogConfig,
    queryFn: () => corbenixApi.getWatchdogConfig(),
    enabled,
    staleTime: 15_000,
  });
}

export function useUpdateWatchdogConfigMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: WatchdogConfigUpdateInput) =>
      corbenixApi.updateWatchdogConfig(payload),
    onSuccess: (updated) => {
      qc.setQueryData(queryKeys.watchdogConfig, updated);
    },
  });
}

export function useTestWatchdogAlertMutation() {
  return useMutation({
    mutationFn: (payload: WatchdogTestAlertInput) =>
      corbenixApi.testWatchdogAlert(payload),
  });
}

export function useMcpToolsQuery(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.mcpTools,
    queryFn: () => corbenixApi.getMcpTools(),
    enabled,
    staleTime: 30_000,
  });
}

export function useMcpServersQuery(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.mcpServers,
    queryFn: () => corbenixApi.getMcpServers(),
    enabled,
    staleTime: 30_000,
  });
}

export function usePingMcpServerMutation() {
  return useMutation({
    mutationFn: (serverId: string) => corbenixApi.pingMcpServer(serverId),
  });
}

export function useDigestSourcesQuery(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.digestSources,
    queryFn: () => corbenixApi.getDigestSources(),
    enabled,
    staleTime: 30_000,
  });
}

export function useCreateDigestSourceMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: DigestSourceCreateInput) =>
      corbenixApi.createDigestSource(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.digestSources });
    },
  });
}

export function useUpdateDigestSourceMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      sourceId,
      payload,
    }: {
      sourceId: string;
      payload: DigestSourceUpdateInput;
    }) => corbenixApi.updateDigestSource(sourceId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.digestSources });
    },
  });
}

export function useDeleteDigestSourceMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sourceId: string) => corbenixApi.deleteDigestSource(sourceId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.digestSources });
    },
  });
}

export function useRefreshDigestMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => corbenixApi.refreshDigest(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["digest-feed"] });
      void qc.invalidateQueries({ queryKey: queryKeys.digestSources });
      void qc.invalidateQueries({ queryKey: ["telemetry-ai-surfaces"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-summary"] });
    },
  });
}

export function useUploadContextDocumentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      file,
      life_area,
      task_id,
    }: {
      file: File;
      life_area?: LifeArea;
      task_id?: string | null;
    }) => corbenixApi.uploadContextDocument(file, { life_area, task_id }),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: ["context-items"] });
      if (vars.task_id) {
        void qc.invalidateQueries({ queryKey: queryKeys.taskDetail(vars.task_id) });
      }
    },
  });
}

export function useAskContextDocumentsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ContextAskInput) =>
      corbenixApi.askContextDocuments(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["telemetry-summary"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-ai-surfaces"] });
    },
  });
}

export function useAgentChatHistoryQuery(threadId = "default", enabled = true) {
  return useQuery({
    queryKey: queryKeys.agentChatHistory(threadId),
    queryFn: () => corbenixApi.getAgentChatHistory(threadId),
    enabled,
    staleTime: 10_000,
  });
}

export function useSendAgentChatMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      message,
      threadId = "default",
    }: {
      message: string;
      threadId?: string;
    }) => corbenixApi.sendAgentChatMessage(message, threadId),
    onSuccess: (data, vars) => {
      const tid = vars.threadId ?? "default";
      const enrichedAssistant: AgentChatMessage =
        data.pending_approvals && data.pending_approvals.length > 0
          ? {
              ...data.assistant_message,
              pending_approvals: data.pending_approvals,
            }
          : data.assistant_message;

      qc.setQueryData<AgentChatHistoryResponse>(
        queryKeys.agentChatHistory(tid),
        (prev) => {
          const existing = prev?.messages ?? [];
          const existingIds = new Set(existing.map((m) => m.id));
          const additions: AgentChatMessage[] = [];
          if (!existingIds.has(data.user_message.id)) {
            additions.push(data.user_message);
          }
          if (!existingIds.has(enrichedAssistant.id)) {
            additions.push(enrichedAssistant);
          }
          return {
            thread_id: tid,
            messages: additions.length > 0 ? [...existing, ...additions] : existing,
          };
        }
      );
      void qc.invalidateQueries({ queryKey: queryKeys.agentChatHistory(tid) });
      void qc.invalidateQueries({ queryKey: queryKeys.agentChatThreads });
      void qc.invalidateQueries({ queryKey: queryKeys.agentMemories });
      void qc.invalidateQueries({ queryKey: ["telemetry-summary"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-ai-surfaces"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-traces"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-traces-paged"] });
      if (data.board_mutated || data.approval_created) {
        void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
        void qc.invalidateQueries({ queryKey: queryKeys.tasks });
        void qc.invalidateQueries({ queryKey: ["context-items"] });
      }
    },
  });
}

export function useClearAgentChatMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) => corbenixApi.clearAgentChatHistory(threadId),
    onSuccess: (_data, threadId) => {
      void qc.invalidateQueries({ queryKey: queryKeys.agentChatHistory(threadId) });
      void qc.invalidateQueries({ queryKey: queryKeys.agentChatThreads });
    },
  });
}

export function useAgentChatThreadsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.agentChatThreads,
    queryFn: () => corbenixApi.listAgentChatThreads(),
    enabled,
    staleTime: 15_000,
  });
}

export function useCreateAgentChatThreadMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (title?: string | null) => corbenixApi.createAgentChatThread(title),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.agentChatThreads });
    },
  });
}

export function useDeleteAgentChatThreadMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) => corbenixApi.deleteAgentChatThread(threadId),
    onSuccess: (_data, threadId) => {
      void qc.invalidateQueries({ queryKey: queryKeys.agentChatThreads });
      void qc.invalidateQueries({ queryKey: queryKeys.agentChatHistory(threadId) });
    },
  });
}

export function useAgentMemoriesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.agentMemories,
    queryFn: () => corbenixApi.getAgentMemories(),
    enabled,
    staleTime: 15_000,
  });
}

export function useCreateAgentMemoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UserMemoryCreateInput) => corbenixApi.createAgentMemory(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.agentMemories });
    },
  });
}

export function useDeleteAgentMemoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (memoryId: string) => corbenixApi.deleteAgentMemory(memoryId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.agentMemories });
    },
  });
}

export function useConsolidateMemoriesMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => corbenixApi.consolidateAgentMemories(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.agentMemories });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: queryKeys.trash });
    },
  });
}
