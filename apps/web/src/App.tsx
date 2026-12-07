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
  useCreateTaskMutation,
  useDashboardQuery,
  useDeleteTaskMutation,
  useDeleteWatchdogSessionMutation,
  useHealthQuery,
  useMarkDigestReadMutation,
  useQuickCaptureMutation,
  useResolveApprovalMutation,
  useToggleDigestSaveMutation,
  useUpdateTaskMutation,
} from "./api/hooks";
import { useWatchdogWebSocket } from "./hooks/useWatchdogWebSocket";
import { AgentConfigView } from "./components/AgentConfigView";
import { AgentStationView } from "./components/AgentStationView";
import { AuthGate } from "./components/AuthGate";
import { BoardView } from "./components/BoardView";
import { CardDetailModal } from "./components/CardDetailModal";
import { DeleteConfirmModal } from "./components/DeleteConfirmModal";
import { DigestReaderModal } from "./components/DigestReaderModal";
import { DigestView } from "./components/DigestView";
import { MonitorView } from "./components/MonitorView";
import { RawProvenanceDrawer } from "./components/RawProvenanceDrawer";
import { RhythmPreviewModal } from "./components/RhythmPreviewModal";
import { Sidebar } from "./components/Sidebar";
import { LocaleProvider, useLocale } from "./i18n/LocaleContext";
import type {
  AppView,
  DigestItem,
  InboxCaptureResponse,
  TaskCreateInput,
  TaskSummary,
  TaskUpdateInput,
} from "./types/corbenix";

const NEWS_WIDGET_KEY = "corbenix_show_news_widget";

function readInitialNewsToggle(): boolean {
  try {
    return window.localStorage.getItem(NEWS_WIDGET_KEY) === "true";
  } catch {
    return false;
  }
}

function AppContent() {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getStoredToken()));
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>("board");
  const [showNewsWidget, setShowNewsWidget] = useState<boolean>(() => readInitialNewsToggle());

  const [detailTask, setDetailTask] = useState<TaskSummary | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<TaskSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [inspectingRawId, setInspectingRawId] = useState<string | null>(null);
  const [rhythmOpen, setRhythmOpen] = useState(false);
  const [readingDigestItem, setReadingDigestItem] = useState<DigestItem | null>(null);

  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [captureResult, setCaptureResult] = useState<InboxCaptureResponse | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [resolvingApprovalId, setResolvingApprovalId] = useState<string | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [dismissingSessionKey, setDismissingSessionKey] = useState<string | null>(null);

  const healthQuery = useHealthQuery();
  const dashboardQuery = useDashboardQuery(hasToken);

  const storedToken = hasToken ? (getStoredToken() ?? "") : "";
  const watchdog = useWatchdogWebSocket({
    enabled: hasToken && Boolean(storedToken),
    token: storedToken,
    initialSessions: dashboardQuery.data?.watchdog?.sessions,
    initialMode: dashboardQuery.data?.watchdog?.mode,
  });

  const createTaskMutation = useCreateTaskMutation();
  const updateTaskMutation = useUpdateTaskMutation();
  const deleteTaskMutation = useDeleteTaskMutation();
  const deleteWatchdogMutation = useDeleteWatchdogSessionMutation();
  const quickCaptureMutation = useQuickCaptureMutation();
  const resolveApprovalMutation = useResolveApprovalMutation();
  const toggleDigestSaveMutation = useToggleDigestSaveMutation();
  const markDigestReadMutation = useMarkDigestReadMutation();

  useEffect(() => {
    if (
      hasToken &&
      dashboardQuery.isError &&
      dashboardQuery.error instanceof ApiError &&
      dashboardQuery.error.status === 401
    ) {
      clearStoredToken();
      setHasToken(false);
      setAuthError(
        t(
          "Phiên đăng nhập đã hết hạn hoặc mã không hợp lệ. Vui lòng nhập lại mã truy cập cục bộ.",
          "Your session expired or the token is invalid. Please enter your local access token again."
        )
      );
    }
  }, [hasToken, dashboardQuery.isError, dashboardQuery.error, t]);

  const handleToggleNewsWidget = () => {
    setShowNewsWidget((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(NEWS_WIDGET_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleAuthenticate = async (token: string) => {
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const dashboardData = await corbenixApi.getDashboard(token);
      setStoredToken(token);
      queryClient.setQueryData(queryKeys.dashboard, dashboardData);
      setHasToken(true);
      setActiveView("board");
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthError(
          t(
            "Mã truy cập chưa hợp lệ. Vui lòng kiểm tra lại và thử lại.",
            "Invalid access token. Please check and try again."
          )
        );
      } else if (err instanceof ApiError) {
        setAuthError(
          t(
            `Không thể kết nối máy chủ (${err.status || "lỗi mạng"}): ${err.detail}`,
            `Unable to connect to server (${err.status || "network error"}): ${err.detail}`
          )
        );
      } else {
        setAuthError(
          t(
            "Không thể xác thực với máy chủ Corbenix.",
            "Could not authenticate with the Corbenix server."
          )
        );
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
    setDetailTask(null);
    setDeleteTarget(null);
    setReadingDigestItem(null);
    setDismissingSessionKey(null);
  };

  const handleDismissWatcherSession = async (sessionKey: string) => {
    setDismissingSessionKey(sessionKey);
    setActionError(null);
    try {
      await deleteWatchdogMutation.mutateAsync(sessionKey);
      watchdog.removeLocalSession(sessionKey);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : t("Không thể xóa phiên agent cục bộ.", "Could not dismiss local agent session.")
      );
    } finally {
      setDismissingSessionKey((curr) => (curr === sessionKey ? null : curr));
    }
  };

  const handleOpenDigestReader = (item: DigestItem) => {
    setReadingDigestItem(item);
  };

  const handleToggleDigestSave = async (itemId: string) => {
    setActionError(null);
    try {
      const updated = await toggleDigestSaveMutation.mutateAsync(itemId);
      setReadingDigestItem((prev) => (prev && prev.id === itemId ? updated : prev));
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : t("Không thể cập nhật trạng thái lưu bài.", "Could not update saved state.")
      );
    }
  };

  const handleMarkDigestRead = (itemId: string) => {
    markDigestReadMutation.mutate(itemId);
    setReadingDigestItem((prev) => (prev && prev.id === itemId ? { ...prev, is_read: true } : prev));
  };

  const handleCreateColumnTask = async (payload: TaskCreateInput): Promise<boolean> => {
    setActionError(null);
    try {
      await createTaskMutation.mutateAsync(payload);
      return true;
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : t("Không thể thêm thẻ công việc mới.", "Could not create new task card.")
      );
      return false;
    }
  };

  const handleQuickPatchTask = async (taskId: string, payload: TaskUpdateInput) => {
    setBusyTaskId(taskId);
    setActionError(null);
    try {
      await updateTaskMutation.mutateAsync({ id: taskId, payload });
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : t("Không thể cập nhật thẻ.", "Could not update task card.")
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleSaveDetailTask = async (taskId: string, payload: TaskUpdateInput) => {
    setDetailError(null);
    try {
      await updateTaskMutation.mutateAsync({ id: taskId, payload });
      setDetailTask(null);
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : t("Không thể lưu thay đổi thẻ.", "Could not save task changes.")
      );
    }
  };

  const handleConfirmDelete = async (taskId: string) => {
    setDeleteError(null);
    try {
      await deleteTaskMutation.mutateAsync(taskId);
      setDeleteTarget(null);
      setDetailTask(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : t("Không thể xóa công việc.", "Could not delete task.")
      );
    }
  };

  const handleBrainDump = async (text: string): Promise<boolean> => {
    setCaptureError(null);
    setCaptureResult(null);
    try {
      const res = await quickCaptureMutation.mutateAsync({ text, source_channel: "web" });
      setCaptureResult(res);
      return true;
    } catch (err) {
      setCaptureError(
        err instanceof Error
          ? err.message
          : t("Chưa tách được nội dung tự động.", "Could not auto-extract structured tasks.")
      );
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
        err instanceof Error
          ? err.message
          : t("Không thể xử lý yêu cầu chờ duyệt này.", "Could not resolve this approval request.")
      );
    } finally {
      setResolvingApprovalId(null);
    }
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

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-vellum text-iron-ink">
      <Sidebar
        activeView={activeView}
        pendingApprovalsCount={pendingApprovalsCount}
        onSelectView={setActiveView}
        onLockSession={handleSignOut}
      />

      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-5 lg:py-6">
        <div className="max-w-7xl w-full mx-auto space-y-5">
          {actionError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="font-medium underline cursor-pointer shrink-0"
              >
                {t("Đóng", "Close")}
              </button>
            </div>
          )}

          {activeView === "board" && dashboardQuery.isLoading && !dashboard && (
            <div className="space-y-4 animate-pulse">
              <div className="h-32 codex-card" />
              <div className="h-28 codex-card" />
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-64 codex-card" />
                ))}
              </div>
            </div>
          )}

          {activeView === "board" && dashboardQuery.isError && !dashboard && (
            <div role="alert" className="codex-card border-wax-crimson/45 p-6 space-y-3">
              <div className="flex items-center gap-2 text-crimson-ink font-semibold text-base">
                <AlertCircle className="w-5 h-5" aria-hidden="true" />
                <span>{t("Không tải được bảng làm việc", "Could not load workspace board")}</span>
              </div>
              <p className="text-sm text-muted-stone">
                {dashboardQuery.error instanceof Error
                  ? dashboardQuery.error.message
                  : t("Lỗi kết nối máy chủ.", "Server connection error.")}
              </p>
              <button
                type="button"
                onClick={() => void dashboardQuery.refetch()}
                className="inline-flex items-center gap-2 rounded-xl border border-aged-stone bg-vellum px-4 py-2 text-sm font-medium text-iron-ink hover:bg-parchment cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>{t("Tải lại", "Reload")}</span>
              </button>
            </div>
          )}

          {dashboard && activeView === "board" && (
            <BoardView
              dashboard={dashboard}
              busyTaskId={busyTaskId}
              isCreatingTask={createTaskMutation.isPending}
              isRefreshingBoard={dashboardQuery.isFetching}
              isCapturingAi={quickCaptureMutation.isPending}
              captureError={captureError}
              captureResult={captureResult}
              resolvingApprovalId={resolvingApprovalId}
              approvalError={approvalError}
              showNewsWidget={showNewsWidget}
              onToggleNewsWidget={handleToggleNewsWidget}
              onRefreshBoard={() => {
                void dashboardQuery.refetch();
              }}
              onOpenRhythmPreview={() => setRhythmOpen(true)}
              onOpenDigestTab={() => setActiveView("digest")}
              onOpenDigestReader={handleOpenDigestReader}
              onBrainDump={handleBrainDump}
              onCreateColumnTask={handleCreateColumnTask}
              onQuickPatchTask={handleQuickPatchTask}
              onResolveApproval={(id, dec) => void handleResolveApproval(id, dec)}
              onOpenTaskDetail={(t) => {
                setDetailError(null);
                setDetailTask(t);
              }}
              onInspectRaw={(rawId) => setInspectingRawId(rawId)}
              watcherSessions={watchdog.sessions}
              dismissingSessionKey={dismissingSessionKey}
              onDismissWatcherSession={(sessionKey) =>
                void handleDismissWatcherSession(sessionKey)
              }
            />
          )}

          {activeView === "agent_config" && <AgentConfigView />}

          {activeView === "digest" && (
            <DigestView onOpenDigestReader={handleOpenDigestReader} />
          )}

          {activeView === "agent_station" && (
            <AgentStationView
              watcherSessions={watchdog.sessions}
              watcherConnectionState={watchdog.connectionState}
              dismissingSessionKey={dismissingSessionKey}
              onDismissWatcherSession={(sessionKey) =>
                void handleDismissWatcherSession(sessionKey)
              }
            />
          )}

          {activeView === "monitor" && (
            <MonitorView onOpenAgentConfig={() => setActiveView("agent_config")} />
          )}
        </div>
      </main>

      <DigestReaderModal
        item={readingDigestItem}
        togglingSave={toggleDigestSaveMutation.isPending}
        onClose={() => setReadingDigestItem(null)}
        onToggleSave={(itemId) => void handleToggleDigestSave(itemId)}
        onMarkRead={handleMarkDigestRead}
      />

      <CardDetailModal
        task={detailTask}
        isSaving={updateTaskMutation.isPending}
        errorMessage={detailError}
        onClose={() => setDetailTask(null)}
        onSave={handleSaveDetailTask}
        onRequestDelete={(t) => {
          setDeleteError(null);
          setDeleteTarget(t);
        }}
        onInspectRaw={(rawId) => setInspectingRawId(rawId)}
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

export function App() {
  return (
    <LocaleProvider>
      <AppContent />
    </LocaleProvider>
  );
}

export default App;
