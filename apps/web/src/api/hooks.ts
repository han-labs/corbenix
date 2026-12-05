import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { corbenixApi } from "./client";
import type {
  ApprovalResolveInput,
  InboxCaptureInput,
  TaskCreateInput,
  TaskUpdateInput,
} from "../types/corbenix";

export const queryKeys = {
  health: ["health"] as const,
  dashboard: ["dashboard"] as const,
  tasks: ["tasks"] as const,
  inboxRaw: (rawId: string) => ["inbox-raw", rawId] as const,
  approvals: ["approvals"] as const,
  rhythm: (kind: "morning" | "evening") => ["rhythm", kind] as const,
  telemetrySummary: (month: string) => ["telemetry-summary", month] as const,
  telemetryTraces: (limit: number) => ["telemetry-traces", limit] as const,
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
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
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
      void qc.invalidateQueries({ queryKey: ["telemetry-summary"] });
      void qc.invalidateQueries({ queryKey: ["telemetry-traces"] });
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
