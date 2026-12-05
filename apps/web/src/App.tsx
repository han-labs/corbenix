import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  LogOut,
  Plus,
  RefreshCw,
  ScrollText,
} from "lucide-react";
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
  useHealthQuery,
  useQuickCaptureMutation,
  useResolveApprovalMutation,
  useUpdateTaskMutation,
} from "./api/hooks";
import { AlertsRhythmZone } from "./components/AlertsRhythmZone";
import { AuthGate } from "./components/AuthGate";
import { DeleteConfirmModal } from "./components/DeleteConfirmModal";
import { RawProvenanceDrawer } from "./components/RawProvenanceDrawer";
import { RhythmPreviewModal } from "./components/RhythmPreviewModal";
import { TaskModal } from "./components/TaskModal";
import { TelemetryView } from "./components/TelemetryView";
import { Tier1DeskZone } from "./components/Tier1DeskZone";
import { Tier2LedgerZone } from "./components/Tier2LedgerZone";
import { WatchdogZone } from "./components/WatchdogZone";
import type {
  InboxCaptureResponse,
  TaskCreateInput,
  TaskSummary,
  TaskUpdateInput,
} from "./types/corbenix";

type ActiveTab = "ledger" | "telemetry";

export function App() {
  const queryClient = useQueryClient();
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getStoredToken()));
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("ledger");

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskSummary | null>(null);
  const [taskModalError, setTaskModalError] = useState<string | null>(null);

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
      setAuthError("Bearer token rejected (HTTP 401). Please enter a valid token.");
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
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthError(
          `Authentication rejected (HTTP ${err.status}): ${err.detail}. Check CORBENIX_API_TOKEN.`
        );
      } else if (err instanceof ApiError) {
        setAuthError(`API error (${err.status || "network"}): ${err.detail}`);
      } else {
        setAuthError("Unable to authenticate against Corbenix API.");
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

  const handleCreateTask = async (payload: TaskCreateInput) => {
    setTaskModalError(null);
    try {
      await createTaskMutation.mutateAsync(payload);
      setTaskModalOpen(false);
    } catch (err) {
      setTaskModalError(err instanceof Error ? err.message : "Failed to create task.");
    }
  };

  const handleUpdateTask = async (taskId: string, payload: TaskUpdateInput) => {
    setTaskModalError(null);
    try {
      await updateTaskMutation.mutateAsync({ id: taskId, payload });
      setTaskModalOpen(false);
      setEditingTask(null);
    } catch (err) {
      setTaskModalError(err instanceof Error ? err.message : "Failed to update task.");
    }
  };

  const runQuickPatch = async (taskId: string, payload: TaskUpdateInput) => {
    setBusyTaskId(taskId);
    setActionError(null);
    try {
      await updateTaskMutation.mutateAsync({ id: taskId, payload });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update task.");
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
      setDeleteError(err instanceof Error ? err.message : "Failed to delete task.");
    }
  };

  const handleQuickCapture = async (text: string): Promise<boolean> => {
    setCaptureError(null);
    setCaptureResult(null);
    try {
      const res = await quickCaptureMutation.mutateAsync({ text, source_channel: "web" });
      setCaptureResult(res);
      return true;
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : "Quick capture failed.");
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
      setApprovalError(err instanceof Error ? err.message : "Failed to resolve approval.");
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

  return (
    <div className="min-h-screen flex flex-col justify-between bg-vellum text-iron-ink px-3 sm:px-6 py-4 sm:py-6">
      <div className="max-w-7xl w-full mx-auto space-y-5">
        {/* Top Floating Header */}
        <header className="bg-ivory/95 border border-aged-stone rounded-xl px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/corbenix-castle-mark.png"
              alt="Corbenix castle crest emblem"
              className="w-9 h-9 rounded-lg border border-aged-stone bg-castle-slate shrink-0 object-cover"
            />
            <div className="min-w-0">
              <h1 className="font-serif text-lg sm:text-xl font-semibold text-iron-ink leading-tight truncate">
                Corbenix
              </h1>
              <p className="text-[11px] text-muted-stone truncate">
                Honest Chief of Staff · Illuminated Ledger
              </p>
            </div>
          </div>

          <nav
            aria-label="Primary dashboard views"
            role="tablist"
            className="flex items-center gap-1 rounded-lg bg-parchment p-1 border border-aged-stone"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "ledger"}
              onClick={() => setActiveTab("ledger")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                activeTab === "ledger"
                  ? "bg-castle-slate text-white shadow-sm"
                  : "text-iron-ink hover:bg-ivory/70"
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ledger</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "telemetry"}
              onClick={() => setActiveTab("telemetry")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                activeTab === "telemetry"
                  ? "bg-castle-slate text-white shadow-sm"
                  : "text-iron-ink hover:bg-ivory/70"
              }`}
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Telemetry</span>
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-castle-slate px-3 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-heraldic-teal cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Task</span>
            </button>

            <button
              type="button"
              onClick={() => void queryClient.invalidateQueries()}
              aria-label="Refresh dashboard data"
              className="p-2 rounded-lg border border-aged-stone bg-ivory text-muted-stone hover:text-iron-ink hover:bg-parchment cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              <RefreshCw
                className={`w-4 h-4 ${dashboardQuery.isFetching ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Lock dashboard and clear token"
              className="p-2 rounded-lg border border-aged-stone bg-ivory text-muted-stone hover:text-wax-crimson hover:border-wax-crimson/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {actionError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-wax-crimson/35 bg-crimson-tint px-4 py-2.5 text-xs text-wax-crimson"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="underline font-medium cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <main>
          {activeTab === "telemetry" ? (
            <TelemetryView />
          ) : dashboardQuery.isLoading ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-pulse">
              <div className="lg:col-span-4 h-36 rounded-xl bg-parchment border border-aged-stone" />
              <div className="lg:col-span-8 h-36 rounded-xl bg-parchment border border-aged-stone" />
              <div className="lg:col-span-7 h-96 rounded-xl bg-parchment border border-aged-stone" />
              <div className="lg:col-span-5 h-96 rounded-xl bg-parchment border border-aged-stone" />
            </div>
          ) : dashboardQuery.isError || !dashboard ? (
            <div
              role="alert"
              className="bg-ivory border border-wax-crimson/40 rounded-xl p-6 space-y-3"
            >
              <div className="flex items-center gap-2 text-wax-crimson font-semibold text-sm">
                <AlertCircle className="w-5 h-5" aria-hidden="true" />
                <span>Unable to load Illuminated Ledger Dashboard</span>
              </div>
              <p className="text-xs text-muted-stone">
                {dashboardQuery.error instanceof Error
                  ? dashboardQuery.error.message
                  : "Unexpected error querying /api/v1/dashboard."}
              </p>
              <button
                type="button"
                onClick={() => void dashboardQuery.refetch()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-castle-slate px-3.5 py-2 text-xs font-medium text-white hover:bg-heraldic-teal cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
              {/* Top Row: Zone 1 Watchdog Tower (4 cols) + Zone 3 Alerts & Rhythm (8 cols) */}
              <div className="lg:col-span-4">
                <WatchdogZone
                  mode={dashboard.watchdog.mode}
                  sessions={dashboard.watchdog.sessions}
                />
              </div>
              <div className="lg:col-span-8">
                <AlertsRhythmZone
                  alerts={dashboard.alerts}
                  onOpenRhythmPreview={() => setRhythmOpen(true)}
                  onEditTask={handleOpenEditModal}
                />
              </div>

              {/* Main Row: Zone 2 Tier-1 Desk (7 cols) + Zone 4 Tier-2 & HITL (5 cols) */}
              <div className="lg:col-span-7">
                <Tier1DeskZone
                  tasks={dashboard.tier1}
                  overflowCount={dashboard.tier1_overflow_count}
                  busyTaskId={busyTaskId}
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
                  onOpenNewTask={handleOpenCreateModal}
                />
              </div>

              <div className="lg:col-span-5">
                <Tier2LedgerZone
                  tier2={dashboard.tier2}
                  pendingApprovals={dashboard.pending_approvals}
                  busyTaskId={busyTaskId}
                  resolvingApprovalId={resolvingApprovalId}
                  isCapturing={quickCaptureMutation.isPending}
                  captureError={captureError}
                  captureResult={captureResult}
                  approvalError={approvalError}
                  onQuickCapture={handleQuickCapture}
                  onResolveApproval={(id, decision) =>
                    void handleResolveApproval(id, decision)
                  }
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
                  onOpenNewTask={handleOpenCreateModal}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      <footer className="max-w-7xl w-full mx-auto pt-8 pb-2 text-center text-xs text-muted-stone font-mono">
        Corbenix · by Huynh Gia Han
      </footer>

      <TaskModal
        isOpen={taskModalOpen}
        editingTask={editingTask}
        isSaving={createTaskMutation.isPending || updateTaskMutation.isPending}
        errorMessage={taskModalError}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
        }}
        onCreate={handleCreateTask}
        onUpdate={handleUpdateTask}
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

      <RhythmPreviewModal
        isOpen={rhythmOpen}
        onClose={() => setRhythmOpen(false)}
      />
    </div>
  );
}

export default App;
