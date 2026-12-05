import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  ApiError,
  clearStoredToken,
  corbenixApi,
  getStoredToken,
  setStoredToken,
} from "./api/client";
import {
  queryKeys,
  useCreateContextItemMutation,
  useCreateTaskMutation,
  useDashboardQuery,
  useDeleteTaskMutation,
  useHealthQuery,
  useQuickCaptureMutation,
  useResolveApprovalMutation,
  useUpdateTaskMutation,
} from "./api/hooks";
import { AgentsStationView } from "./components/AgentsStationView";
import { AllTasksView } from "./components/AllTasksView";
import { ApprovalsView } from "./components/ApprovalsView";
import { AuthGate } from "./components/AuthGate";
import { ContextItemModal } from "./components/ContextItemModal";
import { DeleteConfirmModal } from "./components/DeleteConfirmModal";
import { RawProvenanceDrawer } from "./components/RawProvenanceDrawer";
import { RhythmPreviewModal } from "./components/RhythmPreviewModal";
import { Sidebar } from "./components/Sidebar";
import { TaskModal } from "./components/TaskModal";
import { TelemetryView } from "./components/TelemetryView";
import { TodayView } from "./components/TodayView";
import type {
  AppView,
  ContextItemCreateInput,
  InboxCaptureResponse,
  LifeArea,
  TaskCreateInput,
  TaskSummary,
  TaskUpdateInput,
} from "./types/corbenix";

export function App() {
  const queryClient = useQueryClient();
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getStoredToken()));
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>("today");
  const [allTasksArea, setAllTasksArea] = useState<LifeArea | "all">("all");
  const [allTasksStatus, setAllTasksStatus] = useState<"open" | "done">("open");

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskSummary | null>(null);
  const [taskModalError, setTaskModalError] = useState<string | null>(null);

  const [contextModalOpen, setContextModalOpen] = useState(false);
  const [contextModalError, setContextModalError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<TaskSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [inspectingRawId, setInspectingRawId] = useState<string | null>(null);
  const [rhythmOpen, setRhythmOpen] = useState(false);

  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [captureResult, setCaptureResult] = useState<InboxCaptureResponse | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [resolvingApprovalId, setResolvingApprovalId] = useState<string | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);

  const healthQuery = useHealthQuery();
  const dashboardQuery = useDashboardQuery(hasToken);

  const createTaskMutation = useCreateTaskMutation();
  const updateTaskMutation = useUpdateTaskMutation();
  const deleteTaskMutation = useDeleteTaskMutation();
  const quickCaptureMutation = useQuickCaptureMutation();
  const createContextMutation = useCreateContextItemMutation();
  const resolveApprovalMutation = useResolveApprovalMutation();

  useEffect(() => {
    if (
      hasToken &&
      dashboardQuery.isError &&
      dashboardQuery.error instanceof ApiError &&
      dashboardQuery.error.status === 401
    ) {
      clearStoredToken();
      setHasToken(false);
      setAuthError("Phiên đăng nhập đã hết hạn hoặc mã không hợp lệ. Vui lòng nhập lại mã truy cập cục bộ.");
    }
  }, [hasToken, dashboardQuery.isError, dashboardQuery.error]);

  const handleAuthenticate = async (token: string) => {
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const dashboardData = await corbenixApi.getDashboard(token);
      setStoredToken(token);
      queryClient.setQueryData(queryKeys.dashboard, dashboardData);
      setHasToken(true);
      setActiveView("today");
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthError("Mã truy cập chưa hợp lệ. Vui lòng kiểm tra lại và thử lại.");
      } else if (err instanceof ApiError) {
        setAuthError(`Không thể kết nối máy chủ (${err.status || "lỗi mạng"}): ${err.detail}`);
      } else {
        setAuthError("Không thể xác thực với máy chủ Corbenix.");
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = () => {
    clearStoredToken();
    queryClient.clear();
    setHasToken(false);
    setAuthError(null);
    setCaptureResult(null);
    setCaptureError(null);
    setActionError(null);
  };

  const handleOpenCreateModal = () => {
    setEditingTask(null);
    setTaskModalError(null);
    setTaskModalOpen(true);
  };

  const handleOpenEditModal = (task: TaskSummary) => {
    setEditingTask(task);
    setTaskModalError(null);
    setTaskModalOpen(true);
  };

  const handleQuickCreateTask = async (payload: TaskCreateInput): Promise<boolean> => {
    setActionError(null);
    try {
      await createTaskMutation.mutateAsync(payload);
      return true;
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Không thể thêm công việc mới."
      );
      return false;
    }
  };

  const handleModalCreateTask = async (payload: TaskCreateInput) => {
    setTaskModalError(null);
    try {
      await createTaskMutation.mutateAsync(payload);
      setTaskModalOpen(false);
    } catch (err) {
      setTaskModalError(err instanceof Error ? err.message : "Không thể tạo công việc.");
    }
  };

  const handleUpdateTask = async (taskId: string, payload: TaskUpdateInput) => {
    setTaskModalError(null);
    try {
      await updateTaskMutation.mutateAsync({ id: taskId, payload });
      setTaskModalOpen(false);
      setEditingTask(null);
    } catch (err) {
      setTaskModalError(err instanceof Error ? err.message : "Không thể cập nhật công việc.");
    }
  };

  const handleCreateContextItem = async (payload: ContextItemCreateInput) => {
    setContextModalError(null);
    try {
      await createContextMutation.mutateAsync(payload);
      setContextModalOpen(false);
    } catch (err) {
      setContextModalError(
        err instanceof Error ? err.message : "Không thể lưu tài liệu ngữ cảnh."
      );
    }
  };

  const runQuickPatch = async (taskId: string, payload: TaskUpdateInput) => {
    setBusyTaskId(taskId);
    setActionError(null);
    try {
      await updateTaskMutation.mutateAsync({ id: taskId, payload });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không thể cập nhật công việc.");
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleConfirmDelete = async (taskId: string) => {
    setDeleteError(null);
    try {
      await deleteTaskMutation.mutateAsync(taskId);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Không thể xóa công việc.");
    }
  };

  const handleQuickCaptureAi = async (text: string): Promise<boolean> => {
    setCaptureError(null);
    setCaptureResult(null);
    try {
      const res = await quickCaptureMutation.mutateAsync({ text, source_channel: "web" });
      setCaptureResult(res);
      return true;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 501)) {
        setCaptureError(
          "Tính năng tách nhiều việc tự động (AI) đang chờ kích hoạt trên máy chủ. Bạn có thể tắt chế độ AI để thêm từng việc trực tiếp."
        );
      } else {
        setCaptureError(
          err instanceof Error ? err.message : "Chưa tách được nội dung tự động."
        );
      }
      return false;
    }
  };

  const handleResolveApproval = async (
    approvalId: string,
    decision: "approved" | "rejected"
  ) => {
    setResolvingApprovalId(approvalId);
    setApprovalError(null);
    try {
      await resolveApprovalMutation.mutateAsync({
        approvalId,
        payload: { decision, source: "web" },
      });
    } catch (err) {
      setApprovalError(
        err instanceof Error ? err.message : "Không thể xử lý yêu cầu duyệt này."
      );
    } finally {
      setResolvingApprovalId(null);
    }
  };

  const handleOpenAllTasks = (filter?: { area?: LifeArea | "all"; status?: "open" | "done" }) => {
    if (filter?.area !== undefined) setAllTasksArea(filter.area);
    if (filter?.status !== undefined) setAllTasksStatus(filter.status);
    setActiveView("all_tasks");
  };

  if (!hasToken) {
    return (
      <AuthGate
        health={healthQuery.data}
        healthLoading={healthQuery.isLoading}
        isSubmitting={authSubmitting}
        errorMessage={authError}
        onSubmitToken={handleAuthenticate}
      />
    );
  }

  const dashboard = dashboardQuery.data;
  const pendingApprovalsCount =
    dashboard?.pending_approvals.filter(
      (item) => item.status === "pending" || item.status === "resolving"
    ).length ?? 0;
  const activeAgentsCount =
    dashboard?.watchdog.mode === "phase2_standby"
      ? 0
      : (dashboard?.watchdog.sessions.length ?? 0);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-vellum text-iron-ink">
      <Sidebar
        activeView={activeView}
        pendingApprovalsCount={pendingApprovalsCount}
        activeAgentSessionsCount={activeAgentsCount}
        onSelectView={setActiveView}
        onLockSession={handleSignOut}
      />

      <main className="flex-1 min-w-0 px-4 sm:px-8 lg:px-10 py-6 lg:py-8">
        <div className="max-w-5xl w-full mx-auto space-y-5">
          {actionError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-wax-crimson/35 bg-crimson-tint px-4 py-3 text-sm text-wax-crimson"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="font-medium underline cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wax-crimson rounded"
              >
                Đóng
              </button>
            </div>
          )}

          {dashboardQuery.isLoading && !dashboard && (
            <div className="space-y-4 animate-pulse">
              <div className="h-24 rounded-xl bg-parchment border border-aged-stone" />
              <div className="h-44 rounded-xl bg-parchment border border-aged-stone" />
              <div className="h-64 rounded-xl bg-parchment border border-aged-stone" />
            </div>
          )}

          {dashboardQuery.isError && !dashboard && (
            <div
              role="alert"
              className="ivory-card border-wax-crimson/40 p-6 space-y-3"
            >
              <div className="flex items-center gap-2 text-wax-crimson font-semibold text-base">
                <AlertCircle className="w-5 h-5" aria-hidden="true" />
                <span>Không tải được dữ liệu bàn làm việc</span>
              </div>
              <p className="text-sm text-muted-stone">
                {dashboardQuery.error instanceof Error
                  ? dashboardQuery.error.message
                  : "Lỗi kết nối máy chủ."}
              </p>
              <button
                type="button"
                onClick={() => void dashboardQuery.refetch()}
                className="inline-flex items-center gap-2 rounded-lg border border-aged-stone bg-parchment px-4 py-2 text-sm font-medium text-iron-ink hover:bg-aged-stone/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Tải lại</span>
              </button>
            </div>
          )}

          {dashboard && activeView === "today" && (
            <TodayView
              dashboard={dashboard}
              busyTaskId={busyTaskId}
              isCreatingTask={createTaskMutation.isPending}
              isCapturingAi={quickCaptureMutation.isPending}
              captureError={captureError}
              captureResult={captureResult}
              onCreateTask={handleQuickCreateTask}
              onQuickCaptureAi={handleQuickCaptureAi}
              onComplete={(t) => void runQuickPatch(t.id, { status: "done" })}
              onTogglePin={(t) =>
                void runQuickPatch(t.id, { tier1_pinned: !t.tier1_pinned_at })
              }
              onToggleImportant={(t) =>
                void runQuickPatch(t.id, { is_important: !t.is_important })
              }
              onEdit={handleOpenEditModal}
              onDelete={(t) => {
                setDeleteError(null);
                setDeleteTarget(t);
              }}
              onInspectRaw={(rawId) => setInspectingRawId(rawId)}
              onOpenRhythmPreview={() => setRhythmOpen(true)}
              onOpenAllTasks={handleOpenAllTasks}
            />
          )}

          {dashboard && activeView === "all_tasks" && (
            <AllTasksView
              dashboard={dashboard}
              selectedArea={allTasksArea}
              statusFilter={allTasksStatus}
              busyTaskId={busyTaskId}
              onSelectArea={setAllTasksArea}
              onSelectStatus={setAllTasksStatus}
              onComplete={(t) => void runQuickPatch(t.id, { status: "done" })}
              onReopen={(t) => void runQuickPatch(t.id, { status: "open" })}
              onTogglePin={(t) =>
                void runQuickPatch(t.id, { tier1_pinned: !t.tier1_pinned_at })
              }
              onToggleImportant={(t) =>
                void runQuickPatch(t.id, { is_important: !t.is_important })
              }
              onEdit={handleOpenEditModal}
              onDelete={(t) => {
                setDeleteError(null);
                setDeleteTarget(t);
              }}
              onInspectRaw={(rawId) => setInspectingRawId(rawId)}
              onOpenNewTask={handleOpenCreateModal}
              onOpenNewContextItem={() => {
                setContextModalError(null);
                setContextModalOpen(true);
              }}
            />
          )}

          {dashboard && activeView === "approvals" && (
            <ApprovalsView
              approvals={dashboard.pending_approvals}
              resolvingApprovalId={resolvingApprovalId}
              approvalError={approvalError}
              onResolveApproval={(id, decision) => void handleResolveApproval(id, decision)}
            />
          )}

          {dashboard && activeView === "agents" && (
            <AgentsStationView
              mode={dashboard.watchdog.mode}
              sessions={dashboard.watchdog.sessions}
            />
          )}

          {activeView === "stats" && <TelemetryView />}
        </div>
      </main>

      <TaskModal
        isOpen={taskModalOpen}
        editingTask={editingTask}
        defaultArea={allTasksArea === "all" ? "work" : allTasksArea}
        isSaving={createTaskMutation.isPending || updateTaskMutation.isPending}
        errorMessage={taskModalError}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
        }}
        onCreate={handleModalCreateTask}
        onUpdate={handleUpdateTask}
      />

      <ContextItemModal
        isOpen={contextModalOpen}
        defaultArea={allTasksArea === "all" ? "work" : allTasksArea}
        isSaving={createContextMutation.isPending}
        errorMessage={contextModalError}
        onClose={() => setContextModalOpen(false)}
        onCreate={handleCreateContextItem}
      />

      <DeleteConfirmModal
        task={deleteTarget}
        isDeleting={deleteTaskMutation.isPending}
        errorMessage={deleteError}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      <RawProvenanceDrawer
        rawId={inspectingRawId}
        onClose={() => setInspectingRawId(null)}
      />

      <RhythmPreviewModal isOpen={rhythmOpen} onClose={() => setRhythmOpen(false)} />
    </div>
  );
}

export default App;
