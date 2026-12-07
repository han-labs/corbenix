import {
  useMemo,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  GripVertical,
  Inbox,
  MoveRight,
  Newspaper,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Star,
  Sun,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import {
  useDigestFeedQuery,
  useTasksQuery,
  useTrashedTasksQuery,
} from "../api/hooks";
import { useLocale } from "../i18n/LocaleContext";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
  LIFE_AREA_LABELS_EN,
  type ActiveBoardStatus,
  type DashboardResponse,
  type DigestItem,
  type InboxCaptureResponse,
  type LifeArea,
  type TaskCreateInput,
  type TaskSummary,
  type TaskUpdateInput,
  type WatcherSessionSummary,
} from "../types/corbenix";
import {
  formatRelativeDeadline,
  formatVnDateTime,
  formatVnFullDate,
  formatVnGreeting,
  formatVnShortDate,
} from "../utils/format";
import { AreaBadge } from "./AreaBadge";
import { LiodHubPopup } from "./LiodHubPopup";
import { TrashModal } from "./TrashModal";
import { WatcherStatusBadge } from "./WatcherStatusBadge";

export type BoardColumnId = "priority" | "todo" | "in_progress" | "done";

interface ColumnDef {
  id: BoardColumnId;
  title: string;
  titleEn: string;
  dotClass: string;
  headerBgClass: string;
  emptyText: string;
  emptyTextEn: string;
}

const BOARD_COLUMNS: readonly ColumnDef[] = [
  {
    id: "priority",
    title: "Ưu tiên hôm nay",
    titleEn: "Today Focus",
    dotClass: "bg-ochre",
    headerBgClass: "bg-ochre-tint/70 border-ochre/40",
    emptyText: "Kéo việc quan trọng vào đây.",
    emptyTextEn: "Drag priority tasks here.",
  },
  {
    id: "todo",
    title: "Cần làm",
    titleEn: "To Do",
    dotClass: "bg-olive",
    headerBgClass: "bg-olive-tint/70 border-olive/40",
    emptyText: "Chưa có việc nào trong cột này.",
    emptyTextEn: "No tasks in this column yet.",
  },
  {
    id: "in_progress",
    title: "Đang làm",
    titleEn: "In Progress",
    dotClass: "bg-slate-blue",
    headerBgClass: "bg-slate-tint/80 border-slate-blue/40",
    emptyText: "Kéo việc đang thực hiện vào đây.",
    emptyTextEn: "Drag active work here.",
  },
  {
    id: "done",
    title: "Đã xong",
    titleEn: "Done",
    dotClass: "bg-olive-ink",
    headerBgClass: "bg-parchment/75 border-aged-stone",
    emptyText: "Việc hoàn tất sẽ nằm gọn tại đây.",
    emptyTextEn: "Completed tasks will appear here.",
  },
] as const;

interface BoardViewProps {
  dashboard: DashboardResponse;
  busyTaskId: string | null;
  isCreatingTask: boolean;
  isRefreshingBoard?: boolean;
  isCapturingAi: boolean;
  captureError: string | null;
  captureResult: InboxCaptureResponse | null;
  resolvingApprovalId: string | null;
  approvalError: string | null;
  showNewsWidget: boolean;
  onToggleNewsWidget: () => void;
  onRefreshBoard?: () => void;
  onOpenRhythmPreview: () => void;
  onOpenDigestTab: () => void;
  onOpenDigestReader: (item: DigestItem) => void;
  onBrainDump: (text: string) => Promise<boolean>;
  onCreateColumnTask: (payload: TaskCreateInput) => Promise<boolean>;
  onQuickPatchTask: (taskId: string, payload: TaskUpdateInput) => Promise<void>;
  onResolveApproval: (approvalId: string, decision: "approved" | "rejected") => void;
  onOpenTaskDetail: (task: TaskSummary) => void;
  onInspectRaw: (rawId: string) => void;
  watcherSessions?: WatcherSessionSummary[];
  dismissingSessionKey?: string | null;
  onDismissWatcherSession?: (sessionKey: string) => void;
}

export function BoardView({
  dashboard,
  busyTaskId,
  isCreatingTask,
  isRefreshingBoard = false,
  isCapturingAi,
  captureError,
  captureResult,
  resolvingApprovalId,
  approvalError,
  showNewsWidget,
  onToggleNewsWidget,
  onRefreshBoard,
  onOpenRhythmPreview,
  onOpenDigestTab,
  onOpenDigestReader,
  onBrainDump,
  onCreateColumnTask,
  onQuickPatchTask,
  onResolveApproval,
  onOpenTaskDetail,
  onInspectRaw,
  watcherSessions = [],
  dismissingSessionKey = null,
  onDismissWatcherSession,
}: BoardViewProps) {
  const { locale, t } = useLocale();
  const [watcherExpanded, setWatcherExpanded] = useState(true);

  const [selectedArea, setSelectedArea] = useState<LifeArea | "all">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [showAlertDetails, setShowAlertDetails] = useState(false);

  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<BoardColumnId | null>(null);

  const [editingTitleTaskId, setEditingTitleTaskId] = useState<string | null>(null);
  const [editingTitleValue, setEditingTitleValue] = useState("");

  const [quickAddColumn, setQuickAddColumn] = useState<BoardColumnId | null>(null);
  const [quickAddTextByCol, setQuickAddTextByCol] = useState<Record<BoardColumnId, string>>({
    priority: "",
    todo: "",
    in_progress: "",
    done: "",
  });

  const tasksQuery = useTasksQuery(undefined, true);
  const trashQuery = useTrashedTasksQuery(true);
  const miniDigestQuery = useDigestFeedQuery(undefined, showNewsWidget);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const trashedCount = Array.isArray(trashQuery.data?.items)
    ? trashQuery.data.items.length
    : 0;

  const fallbackOpenTasks = useMemo<TaskSummary[]>(() => {
    const merged: TaskSummary[] = [...dashboard.tier1];
    const seen = new Set(merged.map((t) => t.id));
    for (const area of LIFE_AREAS) {
      for (const item of dashboard.tier2[area]?.items ?? []) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      }
    }
    return merged;
  }, [dashboard]);

  const allTasks = useMemo(
    () => (tasksQuery.data ?? fallbackOpenTasks).filter((t) => t.status !== "archived"),
    [tasksQuery.data, fallbackOpenTasks]
  );

  const tier1Ids = useMemo(() => new Set(dashboard.tier1.map((t) => t.id)), [dashboard.tier1]);

  const searchedTasks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return allTasks;
    return allTasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.description ?? "").toLowerCase().includes(q)
    );
  }, [allTasks, searchTerm]);

  const countByArea = useMemo(() => {
    const counts: Record<LifeArea | "all", number> = {
      all: searchedTasks.length,
      work: 0,
      study: 0,
      personal_project: 0,
      life: 0,
    };
    for (const task of searchedTasks) {
      counts[task.life_area] += 1;
    }
    return counts;
  }, [searchedTasks]);

  const visibleTasks = useMemo(() => {
    if (selectedArea === "all") return searchedTasks;
    return searchedTasks.filter((t) => t.life_area === selectedArea);
  }, [searchedTasks, selectedArea]);

  const columnsMap = useMemo(() => {
    const map: Record<BoardColumnId, TaskSummary[]> = {
      priority: [],
      todo: [],
      in_progress: [],
      done: [],
    };
    for (const task of visibleTasks) {
      if (task.status === "done") {
        map.done.push(task);
      } else if (task.status === "in_progress") {
        if (task.tier1_pinned_at) {
          map.priority.push(task);
        } else {
          map.in_progress.push(task);
        }
      } else if (
        Boolean(task.tier1_pinned_at) ||
        (tier1Ids.has(task.id) && (Boolean(task.due_at) || task.is_important))
      ) {
        map.priority.push(task);
      } else {
        map.todo.push(task);
      }
    }
    return map;
  }, [visibleTasks, tier1Ids]);

  const activeApprovals = useMemo(
    () =>
      dashboard.pending_approvals.filter(
        (item) => item.status === "pending" || item.status === "resolving"
      ),
    [dashboard.pending_approvals]
  );

  const miniDigestItems = useMemo(
    () => (miniDigestQuery.data?.items ?? []).slice(0, 2),
    [miniDigestQuery.data]
  );

  const hasOverload = dashboard.alerts.overload_days.length > 0;
  const hasStale = dashboard.alerts.stale_tasks.length > 0;
  const totalAlerts = dashboard.alerts.overload_days.length + dashboard.alerts.stale_tasks.length;

  const getMovePatch = (targetCol: BoardColumnId): TaskUpdateInput => {
    switch (targetCol) {
      case "priority":
        return { tier1_pinned: true, status: "open" };
      case "todo":
        return { tier1_pinned: false, status: "open" };
      case "in_progress":
        return { tier1_pinned: false, status: "in_progress" };
      case "done":
        return { tier1_pinned: false, status: "done" };
    }
  };

  const handleMoveToColumn = async (taskId: string, targetCol: BoardColumnId) => {
    const task = allTasks.find((t) => t.id === taskId);
    if (!task) return;
    await onQuickPatchTask(taskId, getMovePatch(targetCol));
  };

  const handleDropOnColumn = (event: DragEvent<HTMLDivElement>, targetCol: BoardColumnId) => {
    event.preventDefault();
    const droppedId = event.dataTransfer.getData("text/plain") || draggingTaskId;
    setDragOverColumn(null);
    setDraggingTaskId(null);
    if (droppedId) {
      void handleMoveToColumn(droppedId, targetCol);
    }
  };

  const handleAddCardSubmit = async (colId: BoardColumnId, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const raw = (quickAddTextByCol[colId] ?? "").trim();
    if (!raw) return;

    const statusMap: Record<BoardColumnId, ActiveBoardStatus> = {
      priority: "open",
      todo: "open",
      in_progress: "in_progress",
      done: "done",
    };

    const ok = await onCreateColumnTask({
      title: raw,
      life_area: selectedArea === "all" ? "work" : selectedArea,
      status: statusMap[colId],
      tier1_pinned: colId === "priority",
    });

    if (ok) {
      setQuickAddTextByCol((prev) => ({ ...prev, [colId]: "" }));
      setQuickAddColumn(null);
    }
  };

  const startInlineEdit = (task: TaskSummary) => {
    setEditingTitleTaskId(task.id);
    setEditingTitleValue(task.title);
  };

  const commitInlineEdit = async (task: TaskSummary) => {
    const trimmed = editingTitleValue.trim();
    setEditingTitleTaskId(null);
    if (!trimmed || trimmed === task.title) return;
    await onQuickPatchTask(task.id, { title: trimmed });
  };

  return (
    <div className="space-y-4 pb-20">
      {/* Top Corbenic Castle Watercolor Header Banner */}
      <header className="codex-card relative overflow-hidden min-h-[118px]">
        <img
          src="/corbenic-login-bg.jpg"
          alt={t(
            "Minh họa màu nước lâu đài Corbenic bên hồ",
            "Watercolor illustration of Corbenic castle by the lake"
          )}
          className="absolute inset-0 w-full h-full object-cover object-[25%_38%] pointer-events-none"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "linear-gradient(90deg, #FAF6EC 0%, rgba(250,246,236,0.94) 38%, rgba(250,246,236,0.45) 66%, rgba(250,246,236,0.12) 100%)",
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-h-[118px]">
          <div>
            <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink tracking-tight">
              {formatVnGreeting(undefined, locale)}
            </h1>
            <p className="mt-1 text-sm text-muted-stone capitalize">
              {formatVnFullDate(undefined, locale)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenRhythmPreview}
              className="inline-flex items-center gap-2 rounded-xl border-[1.5px] border-aged-stone bg-ivory/95 hover:bg-ivory px-3.5 py-2 text-sm font-medium text-iron-ink shadow-codex transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
            >
              <Sun className="w-4 h-4 text-ochre-ink shrink-0" aria-hidden="true" />
              <span>{t("Tóm tắt ngày", "Daily Brief")}</span>
            </button>

            <button
              type="button"
              aria-pressed={showNewsWidget}
              onClick={onToggleNewsWidget}
              className={`inline-flex items-center gap-2 rounded-xl border-[1.5px] px-3.5 py-2 text-sm font-medium shadow-codex transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss ${
                showNewsWidget
                  ? "border-forest-moss bg-forest-moss text-sidebar-ink"
                  : "border-aged-stone bg-ivory/95 hover:bg-ivory text-iron-ink"
              }`}
            >
              <Newspaper className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {showNewsWidget
                  ? t("Tin nhanh: Bật", "Quick Digest: On")
                  : t("Tin nhanh: Tắt", "Quick Digest: Off")}
              </span>
            </button>
          </div>
        </div>
      </header>

      {watcherSessions.length > 0 && (
        <section
          aria-label={t("Trạm Agent cục bộ", "Local Agent Station")}
          className="codex-card bg-vellum px-4 py-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex h-2 w-2 rounded-full bg-olive-ink shrink-0" aria-hidden="true" />
              <Terminal className="w-4 h-4 text-forest-ink shrink-0" aria-hidden="true" />
              <h2 className="font-serif text-[16px] font-semibold text-iron-ink">
                {t("Trạm Agent cục bộ", "Local Agent Station")}
              </h2>
              <span className="rounded-full border border-aged-stone bg-parchment px-2.5 py-0.5 text-[12px] font-medium text-iron-ink tabular-nums">
                {watcherSessions.length}{" "}
                {t(
                  "phiên đang hoạt động",
                  watcherSessions.length === 1 ? "active session" : "active sessions"
                )}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setWatcherExpanded((prev) => !prev)}
              aria-expanded={watcherExpanded}
              className="inline-flex items-center gap-1 rounded-lg border border-aged-stone bg-ivory hover:bg-parchment px-2.5 py-1 text-[12px] font-medium text-iron-ink cursor-pointer"
            >
              <span>{watcherExpanded ? t("Thu gọn", "Collapse") : t("Mở rộng", "Expand")}</span>
              {watcherExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {watcherExpanded && (
            <div className="divide-y divide-aged-stone/60 border-t border-aged-stone/60 pt-2 space-y-2">
              {watcherSessions.map((session) => {
                const isDismissing = dismissingSessionKey === session.session_key;
                return (
                  <div
                    key={session.session_key}
                    className="pt-2 first:pt-0 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2">
                      <WatcherStatusBadge status={session.status} />
                      <span className="text-[13px] font-semibold text-iron-ink">
                        {session.tool_name}
                      </span>
                      {session.project_name && (
                        <span className="rounded-md border border-aged-stone/80 bg-ivory px-2 py-0.5 text-[12px] text-muted-stone">
                          {session.project_name}
                        </span>
                      )}
                      {session.summary && (
                        <span className="text-[13px] text-iron-ink/90 truncate max-w-full sm:max-w-[540px]">
                          {session.summary}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[12px] text-muted-stone tabular-nums">
                        {formatVnDateTime(session.last_heartbeat_at, locale)}
                      </span>
                      {onDismissWatcherSession && (
                        <button
                          type="button"
                          disabled={isDismissing}
                          onClick={() => onDismissWatcherSession(session.session_key)}
                          aria-label={t(
                            `Xóa phiên ${session.tool_name}${session.project_name ? ` ${session.project_name}` : ""}`,
                            `Dismiss session ${session.tool_name}${session.project_name ? ` ${session.project_name}` : ""}`
                          )}
                          title={t("Xóa phiên này", "Dismiss session")}
                          className="inline-flex items-center justify-center h-6 w-6 rounded-md border border-aged-stone bg-ivory hover:bg-crimson-tint hover:text-crimson-ink text-muted-stone transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Compact Filter Bar */}
      <section aria-label={t("Bộ lọc bảng việc", "Board filters")} className="codex-card p-3 sm:px-4 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            role="group"
            aria-label={t("Lọc theo mảng cuộc sống", "Filter by life area")}
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              aria-pressed={selectedArea === "all"}
              onClick={() => setSelectedArea("all")}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss ${
                selectedArea === "all"
                  ? "bg-forest-moss border-forest-moss text-sidebar-ink"
                  : "bg-vellum/60 border-aged-stone text-iron-ink hover:bg-parchment"
              }`}
            >
              <span>{t("Tất cả", "All")}</span>
              <span className="tabular-nums opacity-85">{countByArea.all}</span>
            </button>

            {LIFE_AREAS.map((area) => (
              <button
                key={area}
                type="button"
                aria-pressed={selectedArea === area}
                onClick={() => setSelectedArea(area)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss ${
                  selectedArea === area
                    ? "bg-forest-moss border-forest-moss text-sidebar-ink"
                    : "bg-vellum/60 border-aged-stone text-iron-ink hover:bg-parchment"
                }`}
              >
                <span>{locale === "en" ? LIFE_AREA_LABELS_EN[area] : LIFE_AREA_LABELS[area]}</span>
                <span className="tabular-nums opacity-85">{countByArea[area]}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {totalAlerts > 0 && (
              <button
                type="button"
                aria-expanded={showAlertDetails}
                onClick={() => setShowAlertDetails((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-full border border-wax-crimson/45 bg-crimson-tint px-3 py-1 text-[13px] font-medium text-crimson-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-crimson-ink"
              >
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="tabular-nums">
                  {totalAlerts}{" "}
                  {t(
                    "cảnh báo lịch",
                    totalAlerts === 1 ? "schedule alert" : "schedule alerts"
                  )}
                </span>
              </button>
            )}

            <div className="relative min-w-[210px] flex-1 sm:flex-initial">
              <Search
                className="w-4 h-4 text-muted-stone absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="board-search-input" className="sr-only">
                {t("Tìm kiếm thẻ trên bảng việc", "Search tasks on board")}
              </label>
              <input
                id="board-search-input"
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t("Tìm nhanh việc...", "Search tasks...")}
                className="w-full rounded-xl border border-aged-stone bg-white/85 pl-9 pr-3 py-1.5 text-sm text-iron-ink placeholder:text-muted-stone/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                onRefreshBoard?.();
                void tasksQuery.refetch();
                void trashQuery.refetch();
              }}
              aria-label={t("Làm mới bảng việc", "Refresh board")}
              title={t("Làm mới bảng việc", "Refresh board")}
              className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-aged-stone bg-white/85 hover:bg-parchment text-forest-ink transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
            >
              <RefreshCw
                className={`w-4 h-4 ${
                  isRefreshingBoard || tasksQuery.isFetching
                    ? "animate-spin text-forest-moss"
                    : ""
                }`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => setTrashModalOpen(true)}
              aria-label={
                trashedCount > 0
                  ? t(
                      `Thùng rác (tự xóa sau 7 ngày) — ${trashedCount} mục`,
                      `Trash (auto-deletes after 7 days) — ${trashedCount} items`
                    )
                  : t("Thùng rác (tự xóa sau 7 ngày)", "Trash (auto-deletes after 7 days)")
              }
              title={t("Thùng rác (tự xóa sau 7 ngày)", "Trash (auto-deletes after 7 days)")}
              className="relative inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-aged-stone bg-white/85 hover:bg-parchment text-muted-stone hover:text-crimson-ink transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              {trashedCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full border border-aged-stone bg-ochre text-[11px] font-semibold text-white flex items-center justify-center tabular-nums">
                  {trashedCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {showAlertDetails && totalAlerts > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-wax-crimson/40 bg-crimson-tint/80 px-3.5 py-2.5 text-sm text-crimson-ink space-y-1"
          >
            {hasOverload && (
              <p>
                <span className="font-semibold">
                  {t("Dồn hạn trong ngày: ", "Overloaded days: ")}
                </span>
                <span className="tabular-nums">
                  {dashboard.alerts.overload_days
                    .map(
                      (d) =>
                        `${d.date} (${d.task_count} ${t("việc", d.task_count === 1 ? "task" : "tasks")})`
                    )
                    .join(", ")}
                </span>
              </p>
            )}
            {hasStale && (
              <p>
                <span className="font-semibold">{t("Bỏ quên lâu: ", "Stale tasks: ")}</span>
                {dashboard.alerts.stale_tasks.slice(0, 4).map((taskItem) => taskItem.title).join(", ")}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Main Trello Board IMMEDIATELY AT TOP + Optional Mini Tin nhanh Widget */}
      <div
        className={
          showNewsWidget
            ? "grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_248px] gap-3.5 items-start"
            : ""
        }
      >
        <section
          aria-label={t("Bảng công việc 4 cột", "4-column task board")}
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-start"
        >
          {BOARD_COLUMNS.map((column) => {
            const colTasks = columnsMap[column.id];
            const isDropActive = dragOverColumn === column.id;
            const quickAddOpen = quickAddColumn === column.id;
            const quickAddValue = quickAddTextByCol[column.id] ?? "";
            const columnTitle = locale === "en" ? column.titleEn : column.title;
            const columnEmptyText = locale === "en" ? column.emptyTextEn : column.emptyText;

            return (
              <div
                key={column.id}
                data-column-id={column.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverColumn !== column.id) setDragOverColumn(column.id);
                }}
                onDragLeave={() => {
                  if (dragOverColumn === column.id) setDragOverColumn(null);
                }}
                onDrop={(e) => handleDropOnColumn(e, column.id)}
                className={`codex-card p-2.5 flex flex-col gap-2.5 min-h-[300px] transition-colors ${
                  isDropActive ? "ring-2 ring-forest-moss bg-vellum/70" : ""
                }`}
              >
                <div
                  className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-1.5 ${column.headerBgClass}`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${column.dotClass}`} />
                    <h2 className="font-serif text-[15px] leading-tight font-semibold text-iron-ink">
                      {columnTitle}
                    </h2>
                  </div>
                  <span className="inline-flex items-center justify-center rounded-full bg-ivory/90 border border-aged-stone px-2 py-0.5 text-[13px] font-medium text-iron-ink tabular-nums shrink-0">
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-2.5 flex-1">
                  {colTasks.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-aged-stone/80 bg-vellum/45 px-3 py-4 text-center text-[13px] text-muted-stone">
                      {columnEmptyText}
                    </p>
                  ) : (
                    colTasks.map((task) => {
                      const deadline = formatRelativeDeadline(task.due_at, undefined, locale);
                      const isDone = column.id === "done";
                      const isEditingHere = editingTitleTaskId === task.id;
                      const isBusy = busyTaskId === task.id;

                      return (
                        <article
                          key={task.id}
                          draggable={!isEditingHere && !isBusy}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", task.id);
                            setDraggingTaskId(task.id);
                          }}
                          onDragEnd={() => {
                            setDraggingTaskId(null);
                            setDragOverColumn(null);
                          }}
                          className={`group rounded-xl border-[1.5px] border-aged-stone bg-white/85 hover:bg-white p-3 space-y-2 shadow-sm transition-colors cursor-pointer ${
                            draggingTaskId === task.id ? "opacity-55" : ""
                          }`}
                          onClick={() => {
                            if (!isEditingHere) onOpenTaskDetail(task);
                          }}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <GripVertical
                                className="w-3.5 h-3.5 text-muted-stone/60 shrink-0 cursor-grab"
                                aria-hidden="true"
                              />
                              <AreaBadge area={task.life_area} />
                              {task.inbox_unreviewed && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-plum/45 bg-plum-tint px-1.5 py-0.5 text-[13px] font-medium text-plum-ink">
                                  <Inbox className="w-3 h-3" aria-hidden="true" />
                                  <span>{t("Hộp thư", "Inbox")}</span>
                                </span>
                              )}
                            </div>

                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void onQuickPatchTask(task.id, {
                                    is_important: !task.is_important,
                                  })
                                }
                                aria-label={
                                  task.is_important
                                    ? t(
                                        `Bỏ đánh dấu quan trọng "${task.title}"`,
                                        `Unmark important "${task.title}"`
                                      )
                                    : t(
                                        `Đánh dấu quan trọng "${task.title}"`,
                                        `Mark important "${task.title}"`
                                      )
                                }
                                className={`p-1 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss ${
                                  task.is_important
                                    ? "text-ochre-ink"
                                    : "text-muted-stone/60 hover:text-ochre-ink"
                                }`}
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    task.is_important ? "fill-ochre text-ochre-ink" : ""
                                  }`}
                                  aria-hidden="true"
                                />
                              </button>

                              <button
                                type="button"
                                onClick={() => startInlineEdit(task)}
                                aria-label={t(
                                  `Sửa nhanh tiêu đề "${task.title}"`,
                                  `Quick edit title "${task.title}"`
                                )}
                                className="p-1 rounded-md text-muted-stone/70 hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {isEditingHere ? (
                            <input
                              type="text"
                              autoFocus
                              value={editingTitleValue}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setEditingTitleValue(e.target.value)}
                              onBlur={() => void commitInlineEdit(task)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void commitInlineEdit(task);
                                } else if (e.key === "Escape") {
                                  setEditingTitleTaskId(null);
                                }
                              }}
                              aria-label={t("Sửa nhanh tiêu đề thẻ", "Quick edit card title")}
                              className="w-full rounded-lg border-[1.5px] border-forest-moss bg-ivory px-2.5 py-1 text-sm font-medium text-iron-ink focus-visible:outline-none"
                            />
                          ) : (
                            <h3
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                startInlineEdit(task);
                              }}
                              className={`text-sm font-medium leading-snug break-words ${
                                isDone ? "line-through text-muted-stone" : "text-iron-ink"
                              }`}
                            >
                              {task.title}
                            </h3>
                          )}

                          <div
                            className="flex flex-wrap items-center justify-between gap-1.5 pt-1 text-[13px]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {task.due_at ? (
                              <span
                                className={`inline-flex items-center gap-1 tabular-nums rounded-md px-1.5 py-0.5 ${
                                  !isDone && deadline.isOverdue
                                    ? "bg-crimson-tint text-crimson-ink font-medium"
                                    : !isDone && deadline.isUrgentSoon
                                      ? "bg-ochre-tint text-ochre-ink font-medium"
                                      : "text-muted-stone"
                                }`}
                              >
                                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>{deadline.label}</span>
                              </span>
                            ) : (
                              <span />
                            )}

                            <div className="flex items-center gap-1 ml-auto">
                              {column.id !== "priority" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleMoveToColumn(task.id, "priority")}
                                  title={t("Đưa lên Ưu tiên hôm nay", "Move to Today Focus")}
                                  aria-label={t(
                                    `Đưa "${task.title}" lên Ưu tiên hôm nay`,
                                    `Move "${task.title}" to Today Focus`
                                  )}
                                  className="p-1 rounded-md border border-aged-stone/70 bg-ivory hover:border-ochre text-muted-stone hover:text-ochre-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                                >
                                  <Pin className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                              {column.id !== "in_progress" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleMoveToColumn(task.id, "in_progress")}
                                  title={t("Chuyển sang Đang làm", "Move to In Progress")}
                                  aria-label={t(
                                    `Chuyển "${task.title}" sang Đang làm`,
                                    `Move "${task.title}" to In Progress`
                                  )}
                                  className="p-1 rounded-md border border-aged-stone/70 bg-ivory hover:border-slate-blue text-muted-stone hover:text-slate-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                                >
                                  <MoveRight className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                              {column.id !== "done" ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleMoveToColumn(task.id, "done")}
                                  title={t("Hoàn thành", "Mark Done")}
                                  aria-label={t(
                                    `Đánh dấu hoàn thành "${task.title}"`,
                                    `Mark "${task.title}" done`
                                  )}
                                  className="p-1 rounded-md border border-olive/50 bg-olive-tint hover:bg-olive-ink text-olive-ink hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive-ink"
                                >
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void onQuickPatchTask(task.id, { status: "archived" })
                                  }
                                  title={t(
                                    "Ẩn khỏi cột Đã xong (giữ vào lưu trữ cho tổng kết & Liod)",
                                    "Archive from Done (kept in archive for reviews & Liod)"
                                  )}
                                  aria-label={t(
                                    `Lưu trữ khỏi cột Đã xong "${task.title}"`,
                                    `Archive "${task.title}" from Done`
                                  )}
                                  className="p-1 rounded-md border border-olive/50 bg-olive-tint hover:bg-forest-moss text-olive-ink hover:text-sidebar-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                                >
                                  <Archive className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>

                <div className="pt-1 border-t border-aged-stone/60">
                  {quickAddOpen ? (
                    <form
                      onSubmit={(e) => void handleAddCardSubmit(column.id, e)}
                      className="space-y-2"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={quickAddValue}
                        onChange={(e) =>
                          setQuickAddTextByCol((prev) => ({
                            ...prev,
                            [column.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setQuickAddColumn(null);
                        }}
                        placeholder={t("Nhập tiêu đề thẻ + Enter...", "Enter card title + Enter...")}
                        aria-label={t(
                          `Thêm thẻ mới vào cột ${columnTitle}`,
                          `Add new card to ${columnTitle}`
                        )}
                        className="w-full rounded-xl border-[1.5px] border-forest-moss bg-white px-3 py-2 text-sm text-iron-ink placeholder:text-muted-stone/75 focus-visible:outline-none"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQuickAddColumn(null)}
                          className="rounded-lg px-2.5 py-1 text-[13px] font-medium text-muted-stone hover:text-iron-ink cursor-pointer"
                        >
                          {t("Hủy", "Cancel")}
                        </button>
                        <button
                          type="submit"
                          disabled={isCreatingTask || !quickAddValue.trim()}
                          className="rounded-lg bg-forest-moss hover:bg-forest-deep disabled:opacity-50 px-3 py-1 text-[13px] font-medium text-sidebar-ink cursor-pointer"
                        >
                          {t("Thêm thẻ", "+ Add card")}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setQuickAddColumn(column.id)}
                      className="w-full inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-medium text-muted-stone hover:text-iron-ink hover:bg-parchment/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>{t("Thêm thẻ", "Add card")}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {/* Mini "Tin nhanh" Corner Widget (1–2 core items from GET /api/v1/digest, directly clickable) */}
        {showNewsWidget && (
          <aside aria-label={t("Tin nhanh công nghệ", "Quick tech digest")} className="codex-card p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-forest-ink shrink-0" aria-hidden="true" />
                <h2 className="font-serif text-[16px] font-semibold text-iron-ink">
                  {t("Tin nhanh", "Quick Digest")}
                </h2>
              </div>
              <button
                type="button"
                onClick={onOpenDigestTab}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-slate-ink hover:underline cursor-pointer"
              >
                <span>{t("Tất cả", "All")}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {miniDigestQuery.isLoading ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-20 rounded-xl bg-parchment/60" />
              </div>
            ) : miniDigestItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-aged-stone bg-vellum/50 p-3 text-[13px] text-muted-stone text-center">
                {t("Chưa có bản tin hôm nay.", "No digest items today.")}
              </p>
            ) : (
              <ul className="space-y-2">
                {miniDigestItems.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onOpenDigestReader(item)}
                      className="w-full text-left rounded-xl border border-aged-stone/80 bg-white/80 hover:bg-white hover:border-forest-moss/60 p-3 space-y-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                    >
                      <div className="flex items-center justify-between gap-1 text-[13px] text-muted-stone">
                        <span className="font-medium text-forest-ink truncate">
                          {item.source_name}
                        </span>
                        <span className="tabular-nums shrink-0">
                          {formatVnShortDate(item.published_date)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-iron-ink leading-snug line-clamp-2">
                        {item.title}
                      </p>
                      <p className="text-[13px] text-muted-stone line-clamp-2">{item.summary}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
      </div>

      {/* Unified Circular Floating Liod Command Hub Popup (Chat Liod + Nhập nhanh + Chờ duyệt) */}
      <LiodHubPopup
        activeApprovals={activeApprovals}
        isCapturingAi={isCapturingAi}
        captureError={captureError}
        captureResult={captureResult}
        resolvingApprovalId={resolvingApprovalId}
        approvalError={approvalError}
        onBrainDump={onBrainDump}
        onResolveApproval={onResolveApproval}
        onInspectRaw={onInspectRaw}
      />

      <TrashModal isOpen={trashModalOpen} onClose={() => setTrashModalOpen(false)} />
    </div>
  );
}
