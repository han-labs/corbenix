import { useMemo, useState, type DragEvent, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  FileText,
  GripVertical,
  Inbox,
  MoveRight,
  Newspaper,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Star,
  Sun,
  X,
} from "lucide-react";
import { useTasksQuery } from "../api/hooks";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
  type ActiveBoardStatus,
  type DashboardResponse,
  type InboxCaptureResponse,
  type LifeArea,
  type TaskCreateInput,
  type TaskSummary,
  type TaskUpdateInput,
} from "../types/corbenix";
import { formatApprovalActionType, formatRelativeDeadline, formatVnDateTime, formatVnFullDate, formatVnGreeting } from "../utils/format";
import { AreaBadge } from "./AreaBadge";

export type BoardColumnId = "priority" | "todo" | "in_progress" | "done";

interface ColumnDef {
  id: BoardColumnId;
  title: string;
  dotClass: string;
  headerBgClass: string;
  emptyText: string;
}

const BOARD_COLUMNS: readonly ColumnDef[] = [
  {
    id: "priority",
    title: "Ưu tiên hôm nay",
    dotClass: "bg-ochre",
    headerBgClass: "bg-ochre-tint/70 border-ochre/40",
    emptyText: "Kéo việc quan trọng vào đây hoặc bấm + Thêm thẻ bên dưới.",
  },
  {
    id: "todo",
    title: "Cần làm",
    dotClass: "bg-olive",
    headerBgClass: "bg-olive-tint/70 border-olive/40",
    emptyText: "Chưa có việc nào trong cột Cần làm.",
  },
  {
    id: "in_progress",
    title: "Đang làm",
    dotClass: "bg-slate-blue",
    headerBgClass: "bg-slate-tint/80 border-slate-blue/40",
    emptyText: "Kéo việc đang thực hiện sang cột này.",
  },
  {
    id: "done",
    title: "Đã xong",
    dotClass: "bg-olive-ink",
    headerBgClass: "bg-parchment/75 border-aged-stone",
    emptyText: "Các việc đã hoàn tất sẽ nằm gọn tại đây.",
  },
] as const;

const PREVIEW_TECH_SNIPPETS = [
  {
    id: "dig-1",
    handle: "@karpathy",
    title: "Thiết kế agent cá nhân đáng tin: ít phép thuật, giữ checkpoint bền",
    time: "Xem trước",
  },
  {
    id: "dig-2",
    handle: "@simonw",
    title: "So sánh chi phí mô hình nhỏ & hybrid SQLite/pgvector trên máy cục bộ",
    time: "Xem trước",
  },
  {
    id: "dig-3",
    handle: "@LangChainAI",
    title: "Mẫu Human-in-the-Loop bền vững qua restart với PostgresSaver",
    time: "Xem trước",
  },
] as const;

interface BoardViewProps {
  dashboard: DashboardResponse;
  busyTaskId: string | null;
  isCreatingTask: boolean;
  isCapturingAi: boolean;
  captureError: string | null;
  captureResult: InboxCaptureResponse | null;
  resolvingApprovalId: string | null;
  approvalError: string | null;
  showNewsWidget: boolean;
  onToggleNewsWidget: () => void;
  onOpenRhythmPreview: () => void;
  onOpenDigestTab: () => void;
  onBrainDump: (text: string) => Promise<boolean>;
  onCreateColumnTask: (payload: TaskCreateInput) => Promise<boolean>;
  onQuickPatchTask: (taskId: string, payload: TaskUpdateInput) => Promise<void>;
  onResolveApproval: (approvalId: string, decision: "approved" | "rejected") => void;
  onOpenTaskDetail: (task: TaskSummary) => void;
  onInspectRaw: (rawId: string) => void;
}

export function BoardView({
  dashboard,
  busyTaskId,
  isCreatingTask,
  isCapturingAi,
  captureError,
  captureResult,
  resolvingApprovalId,
  approvalError,
  showNewsWidget,
  onToggleNewsWidget,
  onOpenRhythmPreview,
  onOpenDigestTab,
  onBrainDump,
  onCreateColumnTask,
  onQuickPatchTask,
  onResolveApproval,
  onOpenTaskDetail,
  onInspectRaw,
}: BoardViewProps) {
  const [brainText, setBrainText] = useState("");
  const [brainExpanded, setBrainExpanded] = useState(false);
  const [brainError, setBrainError] = useState<string | null>(null);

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
        (t.description ?? "").toLowerCase().includes(q) ||
        (t.first_step ?? "").toLowerCase().includes(q)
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

  const hasOverload = dashboard.alerts.overload_days.length > 0;
  const hasStale = dashboard.alerts.stale_tasks.length > 0;
  const totalAlerts = dashboard.alerts.overload_days.length + dashboard.alerts.stale_tasks.length;

  const handleBrainDumpSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = brainText.trim();
    if (!trimmed) {
      setBrainError("Hãy nhập vài dòng suy nghĩ hoặc đầu việc cần sắp xếp.");
      return;
    }
    setBrainError(null);
    const ok = await onBrainDump(trimmed);
    if (ok) {
      setBrainText("");
      setBrainExpanded(false);
    }
  };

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
    <div className="space-y-5">
      {/* Top Corbenic Castle Watercolor Header Banner */}
      <header className="codex-card relative overflow-hidden min-h-[126px]">
        <img
          src="/corbenic-banner.jpg"
          alt="Minh họa màu nước lâu đài Corbenic bên hồ"
          className="absolute inset-0 w-full h-full object-cover object-right pointer-events-none"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "linear-gradient(90deg, #FAF6EC 0%, rgba(250,246,236,0.94) 38%, rgba(250,246,236,0.45) 66%, rgba(250,246,236,0.12) 100%)",
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-h-[126px]">
          <div>
            <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink tracking-tight">
              {formatVnGreeting()}
            </h1>
            <p className="mt-1 text-sm text-muted-stone capitalize">
              {formatVnFullDate()}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenRhythmPreview}
              className="inline-flex items-center gap-2 rounded-xl border-[1.5px] border-aged-stone bg-ivory/95 hover:bg-ivory px-3.5 py-2 text-sm font-medium text-iron-ink shadow-codex transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
            >
              <Sun className="w-4 h-4 text-ochre-ink shrink-0" aria-hidden="true" />
              <span>Tóm tắt ngày</span>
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
              <span>{showNewsWidget ? "Tin nhanh: Bật" : "Tin nhanh: Tắt"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Brain-Dump Box ("Xả nhanh khi rối") */}
      <section aria-label="Xả nhanh khi rối" className="codex-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-plum/50 bg-plum-tint px-2.5 py-0.5 text-[13px] font-medium text-plum-ink">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xả nhanh khi rối</span>
            </span>
            <p className="text-[13px] text-muted-stone hidden sm:block">
              Trợ lý tự tách từng việc vào đúng mảng và giữ nguyên bản tin nhắn gốc.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleBrainDumpSubmit(e)} className="space-y-3" noValidate>
          <label htmlFor="brain-dump-textarea" className="sr-only">
            Xả suy nghĩ, đầu việc hoặc liên kết để trợ lý tự tách vào bảng
          </label>
          <textarea
            id="brain-dump-textarea"
            rows={brainExpanded || brainText.includes("\n") ? 3 : 2}
            value={brainText}
            onFocus={() => setBrainExpanded(true)}
            onChange={(e) => {
              setBrainText(e.target.value);
              if (brainError) setBrainError(null);
            }}
            placeholder="Đang rối? Cứ xả hết suy nghĩ, đầu việc hay link vào đây — Corbenix sẽ tự tách thành từng thẻ đúng cột..."
            className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-4 py-2.5 text-sm text-iron-ink placeholder:text-muted-stone/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] text-muted-stone">
              Có thể nhập nhiều việc cách nhau bằng dấu chấm phẩy (;) hoặc xuống dòng, kèm hạn chót hoặc URL.
            </span>
            <button
              type="submit"
              disabled={isCapturingAi}
              className="inline-flex items-center gap-2 rounded-xl bg-plum hover:bg-plum-ink disabled:opacity-60 text-white px-4 py-2 text-sm font-medium shadow-codex transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-ink"
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isCapturingAi ? "Đang tách việc..." : "Tự sắp vào bảng (AI)"}</span>
            </button>
          </div>
        </form>

        {(brainError || captureError) && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{brainError ?? captureError}</span>
          </div>
        )}

        {captureResult && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-olive/50 bg-olive-tint px-4 py-2.5 text-sm text-olive-ink"
          >
            <span>{captureResult.summary_message}</span>
            <button
              type="button"
              onClick={() => onInspectRaw(captureResult.raw_id)}
              className="inline-flex items-center gap-1.5 font-semibold underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive-ink rounded px-1"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>Xem tin nhắn gốc</span>
            </button>
          </div>
        )}
      </section>

      {/* Inline Chờ duyệt Strip (renders ONLY when pending_approvals exist) */}
      {activeApprovals.length > 0 && (
        <section
          aria-label="Đề xuất chờ duyệt"
          className="rounded-[14px] border-[1.5px] border-ochre bg-ochre-tint/90 p-4 space-y-3 shadow-codex"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-[16px] font-semibold text-ochre-ink">
                Chờ duyệt ({activeApprovals.length})
              </h2>
              <p className="text-[13px] text-ochre-ink/90">
                Các đề xuất chỉnh sửa hoặc xóa việc cũ từ trợ lý AI cần bạn bấm xác nhận.
              </p>
            </div>
          </div>

          {approvalError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2 text-sm text-crimson-ink"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{approvalError}</span>
            </div>
          )}

          <ul className="space-y-2.5">
            {activeApprovals.map((approval) => {
              const isResolving =
                approval.status === "resolving" || resolvingApprovalId === approval.id;
              return (
                <li
                  key={approval.id}
                  className="rounded-xl border border-ochre/50 bg-ivory px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                      <span className="inline-flex rounded-md border border-ochre/45 bg-ochre-tint px-2 py-0.5 font-medium text-ochre-ink">
                        {formatApprovalActionType(approval.action_type)}
                      </span>
                      <span className="text-muted-stone tabular-nums">
                        Hết hạn: {formatVnDateTime(approval.expires_at)}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-iron-ink break-words">
                      {approval.summary_text}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => onResolveApproval(approval.id, "approved")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-olive-ink hover:opacity-90 disabled:opacity-50 px-3.5 py-1.5 text-sm font-medium text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive-ink"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>{isResolving ? "Đang xử lý..." : "Duyệt"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => onResolveApproval(approval.id, "rejected")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-wax-crimson/50 bg-ivory hover:bg-crimson-tint disabled:opacity-50 px-3.5 py-1.5 text-sm font-medium text-crimson-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-crimson-ink"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                      <span>Từ chối</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Compact Filter Bar + Conditional Alert Badge */}
      <section aria-label="Bộ lọc bảng việc" className="codex-card p-3.5 sm:px-4 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Lọc theo mảng cuộc sống"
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
              <span>Tất cả</span>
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
                <span>{LIFE_AREA_LABELS[area]}</span>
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
                <span className="tabular-nums">{totalAlerts} cảnh báo lịch</span>
              </button>
            )}

            <div className="relative min-w-[210px] flex-1 sm:flex-initial">
              <Search
                className="w-4 h-4 text-muted-stone absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="board-search-input" className="sr-only">
                Tìm kiếm thẻ trên bảng việc
              </label>
              <input
                id="board-search-input"
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm nhanh việc..."
                className="w-full rounded-xl border border-aged-stone bg-white/85 pl-9 pr-3 py-1.5 text-sm text-iron-ink placeholder:text-muted-stone/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
              />
            </div>
          </div>
        </div>

        {showAlertDetails && totalAlerts > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-wax-crimson/40 bg-crimson-tint/80 px-3.5 py-2.5 text-sm text-crimson-ink space-y-1"
          >
            {hasOverload && (
              <p>
                <span className="font-semibold">Dồn hạn trong ngày: </span>
                <span className="tabular-nums">
                  {dashboard.alerts.overload_days
                    .map((d) => `${d.date} (${d.task_count} việc)`)
                    .join(", ")}
                </span>
              </p>
            )}
            {hasStale && (
              <p>
                <span className="font-semibold">Bỏ quên lâu: </span>
                {dashboard.alerts.stale_tasks.slice(0, 4).map((t) => t.title).join(", ")}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Main Trello Board + Optional Mini Tin nhanh Corner Widget */}
        <div
          className={
            showNewsWidget
              ? "grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_248px] gap-3.5 items-start"
              : ""
          }
        >
        <section
          aria-label="Bảng công việc 4 cột"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-start"
        >
          {BOARD_COLUMNS.map((column) => {
            const colTasks = columnsMap[column.id];
            const isDropActive = dragOverColumn === column.id;
            const quickAddOpen = quickAddColumn === column.id;
            const quickAddValue = quickAddTextByCol[column.id] ?? "";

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
                className={`codex-card p-2.5 flex flex-col gap-2.5 min-h-[260px] transition-colors ${
                  isDropActive ? "ring-2 ring-forest-moss bg-vellum/70" : ""
                }`}
              >
                {/* Column Header */}
                <div
                  className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-1.5 ${column.headerBgClass}`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${column.dotClass}`} />
                    <h2 className="font-serif text-[15px] leading-tight font-semibold text-iron-ink">
                      {column.title}
                    </h2>
                  </div>
                  <span className="inline-flex items-center justify-center rounded-full bg-ivory/90 border border-aged-stone px-2 py-0.5 text-[13px] font-medium text-iron-ink tabular-nums shrink-0">
                    {colTasks.length}
                  </span>
                </div>

                {/* Cards Stack */}
                <div className="space-y-2.5 flex-1">
                  {colTasks.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-aged-stone/80 bg-vellum/45 px-3 py-4 text-center text-[13px] text-muted-stone">
                      {column.emptyText}
                    </p>
                  ) : (
                    colTasks.map((task) => {
                      const deadline = formatRelativeDeadline(task.due_at);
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
                          {/* Top card metadata row */}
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
                                  <span>Hộp thư</span>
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
                                    ? `Bỏ đánh dấu quan trọng "${task.title}"`
                                    : `Đánh dấu quan trọng "${task.title}"`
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
                                aria-label={`Sửa nhanh tiêu đề "${task.title}"`}
                                className="p-1 rounded-md text-muted-stone/70 hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {/* Card Title (double-click or pencil button edits inline!) */}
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
                              aria-label="Sửa nhanh tiêu đề thẻ"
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

                          {/* Optional first_step (omitted cleanly when null — WBR-02!) */}
                          {task.first_step?.trim() && (
                            <p className="rounded-lg bg-vellum/75 border border-aged-stone/70 px-2.5 py-1.5 text-[13px] text-muted-stone leading-snug break-words">
                              Bước đầu: <span className="text-iron-ink">{task.first_step}</span>
                            </p>
                          )}

                          {/* Bottom deadline + accessible quick move buttons */}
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
                              <span className="text-[13px] text-muted-stone/80">Chạm để mở</span>
                            )}

                            <div className="flex items-center gap-1">
                              {column.id !== "priority" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleMoveToColumn(task.id, "priority")}
                                  title="Đưa lên Ưu tiên hôm nay"
                                  aria-label={`Đưa "${task.title}" lên Ưu tiên hôm nay`}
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
                                  title="Chuyển sang Đang làm"
                                  aria-label={`Chuyển "${task.title}" sang Đang làm`}
                                  className="p-1 rounded-md border border-aged-stone/70 bg-ivory hover:border-slate-blue text-muted-stone hover:text-slate-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                                >
                                  <MoveRight className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                              {column.id !== "done" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleMoveToColumn(task.id, "done")}
                                  title="Hoàn thành"
                                  aria-label={`Đánh dấu hoàn thành "${task.title}"`}
                                  className="p-1 rounded-md border border-olive/50 bg-olive-tint hover:bg-olive-ink text-olive-ink hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive-ink"
                                >
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>

                {/* Direct "+ Thêm thẻ" input at bottom of EVERY column */}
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
                        placeholder="Nhập tiêu đề thẻ + Enter..."
                        aria-label={`Thêm thẻ mới vào cột ${column.title}`}
                        className="w-full rounded-xl border-[1.5px] border-forest-moss bg-white px-3 py-2 text-sm text-iron-ink placeholder:text-muted-stone/75 focus-visible:outline-none"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQuickAddColumn(null)}
                          className="rounded-lg px-2.5 py-1 text-[13px] font-medium text-muted-stone hover:text-iron-ink cursor-pointer"
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          disabled={isCreatingTask || !quickAddValue.trim()}
                          className="rounded-lg bg-forest-moss hover:bg-forest-deep disabled:opacity-50 px-3 py-1 text-[13px] font-medium text-sidebar-ink cursor-pointer"
                        >
                          Thêm thẻ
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
                      <span>Thêm thẻ</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {/* Optional Mini "Tin nhanh" Corner Widget */}
        {showNewsWidget && (
          <aside
            aria-label="Tin nhanh công nghệ"
            className="codex-card p-4 space-y-3"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Newspaper className="w-4 h-4 text-forest-ink shrink-0" aria-hidden="true" />
                  <h2 className="font-serif text-[16px] font-semibold text-iron-ink">
                    Tin nhanh
                  </h2>
                </div>
                <span className="rounded-full border border-aged-stone bg-vellum px-2 py-0.5 text-[12px] text-muted-stone shrink-0">
                  Phase 3
                </span>
              </div>
              <p className="text-[12px] text-muted-stone">Xem trước bảng tin công nghệ</p>
            </div>

            <ul className="space-y-2.5">
              {PREVIEW_TECH_SNIPPETS.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-aged-stone/75 bg-white/75 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-1 text-[13px] text-muted-stone">
                    <span className="font-medium text-forest-ink">{item.handle}</span>
                    <span>{item.time}</span>
                  </div>
                  <p className="text-sm text-iron-ink leading-snug">{item.title}</p>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={onOpenDigestTab}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-aged-stone bg-vellum/80 hover:bg-parchment px-3 py-2 text-sm font-medium text-iron-ink transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
            >
              <span>Mở Bảng tin</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </aside>
        )}
      </div>
    </div>
  );
}
