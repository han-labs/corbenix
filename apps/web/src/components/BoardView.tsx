import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  GripVertical,
  Inbox,
  Mic,
  MicOff,
  MoveRight,
  Newspaper,
  Pencil,
  Pin,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Terminal,
  X,
} from "lucide-react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};
import { useDigestFeedQuery, useTasksQuery } from "../api/hooks";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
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
  formatApprovalActionType,
  formatRelativeDeadline,
  formatVnDateTime,
  formatVnFullDate,
  formatVnGreeting,
  formatVnShortDate,
} from "../utils/format";
import { AreaBadge } from "./AreaBadge";
import { WatcherStatusBadge } from "./WatcherStatusBadge";

export type BoardColumnId = "priority" | "todo" | "in_progress" | "done";
type BookmarkDrawerKind = "quick_capture" | "approvals" | null;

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
    emptyText: "Kéo việc quan trọng vào đây.",
  },
  {
    id: "todo",
    title: "Cần làm",
    dotClass: "bg-olive",
    headerBgClass: "bg-olive-tint/70 border-olive/40",
    emptyText: "Chưa có việc nào trong cột này.",
  },
  {
    id: "in_progress",
    title: "Đang làm",
    dotClass: "bg-slate-blue",
    headerBgClass: "bg-slate-tint/80 border-slate-blue/40",
    emptyText: "Kéo việc đang thực hiện vào đây.",
  },
  {
    id: "done",
    title: "Đã xong",
    dotClass: "bg-olive-ink",
    headerBgClass: "bg-parchment/75 border-aged-stone",
    emptyText: "Việc hoàn tất sẽ nằm gọn tại đây.",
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
  isCapturingAi,
  captureError,
  captureResult,
  resolvingApprovalId,
  approvalError,
  showNewsWidget,
  onToggleNewsWidget,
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
  const [openBookmarkDrawer, setOpenBookmarkDrawer] = useState<BookmarkDrawerKind>(null);
  const [watcherExpanded, setWatcherExpanded] = useState(true);
  const [captureText, setCaptureText] = useState("");
  const [captureValidationError, setCaptureValidationError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceStatusMessage, setVoiceStatusMessage] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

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
  const miniDigestQuery = useDigestFeedQuery(undefined, showNewsWidget);

  useEffect(() => {
    if (openBookmarkDrawer !== "quick_capture" && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop error on closed session
      }
      recognitionRef.current = null;
      setIsListening(false);
    }
    if (!openBookmarkDrawer) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setOpenBookmarkDrawer(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openBookmarkDrawer]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore unmount stop error
        }
        recognitionRef.current = null;
      }
    };
  }, []);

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

  const submitQuickCapture = async () => {
    const trimmed = captureText.trim();
    if (!trimmed) {
      setCaptureValidationError("Vui lòng nhập nội dung hoặc liên kết cần ghi nhận.");
      return;
    }
    setCaptureValidationError(null);
    const ok = await onBrainDump(trimmed);
    if (ok) {
      setCaptureText("");
    }
  };

  const handleCaptureSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitQuickCapture();
  };

  const handleCaptureKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!isCapturingAi) {
        void submitQuickCapture();
      }
    }
  };

  const handleToggleVoice = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
      setIsListening(false);
      return;
    }

    const speechWindow = window as SpeechWindow;
    const RecognitionCtor =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

    if (!RecognitionCtor) {
      setVoiceStatusMessage(
        "Trình duyệt chưa hỗ trợ thu âm trực tiếp — sẵn sàng kết nối Whisper ở phase sau."
      );
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = "vi-VN";
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onresult = (event) => {
        const chunks: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const chunk = event.results[i]?.[0]?.transcript?.trim();
          if (chunk) chunks.push(chunk);
        }
        if (chunks.length > 0) {
          const transcript = chunks.join(" ");
          setCaptureText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
          setCaptureValidationError(null);
          setVoiceStatusMessage(null);
        }
      };

      recognition.onerror = () => {
        setIsListening(false);
        recognitionRef.current = null;
        setVoiceStatusMessage(
          "Không thể thu âm từ micro lúc này — bạn vẫn có thể nhập tay hoặc nhấn Enter để lưu."
        );
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setVoiceStatusMessage(null);
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
      setVoiceStatusMessage(
        "Trình duyệt chưa hỗ trợ thu âm trực tiếp — sẵn sàng kết nối Whisper ở phase sau."
      );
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
    <div className="space-y-4">
      {/* Top Corbenic Castle Watercolor Header Banner */}
      <header className="codex-card relative overflow-hidden min-h-[118px]">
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

        <div className="relative z-10 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-h-[118px]">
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

      {watcherSessions.length > 0 && (
        <section
          aria-label="Trạm tác tử cục bộ"
          className="codex-card bg-vellum px-4 py-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex h-2 w-2 rounded-full bg-olive-ink shrink-0" aria-hidden="true" />
              <Terminal className="w-4 h-4 text-forest-ink shrink-0" aria-hidden="true" />
              <h2 className="font-serif text-[16px] font-semibold text-iron-ink">
                Trạm tác tử cục bộ
              </h2>
              <span className="rounded-full border border-aged-stone bg-parchment px-2.5 py-0.5 text-[12px] font-medium text-iron-ink tabular-nums">
                {watcherSessions.length} phiên đang hoạt động
              </span>
            </div>

            <button
              type="button"
              onClick={() => setWatcherExpanded((prev) => !prev)}
              aria-expanded={watcherExpanded}
              className="inline-flex items-center gap-1 rounded-lg border border-aged-stone bg-ivory hover:bg-parchment px-2.5 py-1 text-[12px] font-medium text-iron-ink cursor-pointer"
            >
              <span>{watcherExpanded ? "Thu gọn" : "Mở rộng"}</span>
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
                        {formatVnDateTime(session.last_heartbeat_at)}
                      </span>
                      {onDismissWatcherSession && (
                        <button
                          type="button"
                          disabled={isDismissing}
                          onClick={() => onDismissWatcherSession(session.session_key)}
                          aria-label={`Xóa phiên ${session.tool_name}${session.project_name ? ` ${session.project_name}` : ""}`}
                          title="Xóa phiên này"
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
      <section aria-label="Bộ lọc bảng việc" className="codex-card p-3 sm:px-4 space-y-2.5">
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

      {/* Main Trello Board IMMEDIATELY AT TOP + Optional Mini Tin nhanh Widget */}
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
                      {column.title}
                    </h2>
                  </div>
                  <span className="inline-flex items-center justify-center rounded-full bg-ivory/90 border border-aged-stone px-2 py-0.5 text-[13px] font-medium text-iron-ink tabular-nums shrink-0">
                    {colTasks.length}
                  </span>
                </div>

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

        {/* Mini "Tin nhanh" Corner Widget (1–2 core items from GET /api/v1/digest, directly clickable) */}
        {showNewsWidget && (
          <aside aria-label="Tin nhanh công nghệ" className="codex-card p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-forest-ink shrink-0" aria-hidden="true" />
                <h2 className="font-serif text-[16px] font-semibold text-iron-ink">
                  Tin nhanh
                </h2>
              </div>
              <button
                type="button"
                onClick={onOpenDigestTab}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-slate-ink hover:underline cursor-pointer"
              >
                <span>Tất cả</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {miniDigestQuery.isLoading ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-20 rounded-xl bg-parchment/60" />
              </div>
            ) : miniDigestItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-aged-stone bg-vellum/50 p-3 text-[13px] text-muted-stone text-center">
                Chưa có bản tin hôm nay.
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

      {/* Two Equal-Sized Right-Edge Vertical Vintage Book-Bookmark Tabs */}
      <div
        aria-label="Thanh đánh dấu nhanh"
        className="fixed right-0 bottom-8 z-30 flex flex-col items-end gap-2"
      >
        <button
          type="button"
          onClick={() =>
            setOpenBookmarkDrawer((prev) =>
              prev === "quick_capture" ? null : "quick_capture"
            )
          }
          aria-expanded={openBookmarkDrawer === "quick_capture"}
          className={`w-[164px] h-[44px] inline-flex items-center justify-between gap-2 rounded-l-xl border-[1.5px] border-r-0 px-3.5 text-sm font-medium whitespace-nowrap shadow-codex transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum-ink ${
            openBookmarkDrawer === "quick_capture"
              ? "bg-plum text-white border-plum-ink"
              : "bg-plum-tint text-plum-ink border-aged-stone hover:bg-plum hover:text-white"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Nhập nhanh</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            setOpenBookmarkDrawer((prev) => (prev === "approvals" ? null : "approvals"))
          }
          aria-expanded={openBookmarkDrawer === "approvals"}
          className={`w-[164px] h-[44px] inline-flex items-center justify-between gap-2 rounded-l-xl border-[1.5px] border-r-0 px-3.5 text-sm font-medium whitespace-nowrap shadow-codex transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ochre-ink ${
            openBookmarkDrawer === "approvals"
              ? "bg-ochre text-white border-ochre-ink"
              : "bg-ochre-tint text-ochre-ink border-aged-stone hover:bg-ochre hover:text-white"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Chờ duyệt</span>
          </span>
          {activeApprovals.length > 0 && (
            <span className="inline-flex items-center justify-center rounded-full bg-ivory text-ochre-ink border border-ochre/60 px-2 py-0.5 text-[13px] font-semibold tabular-nums">
              {activeApprovals.length}
            </span>
          )}
        </button>
      </div>

      {/* Right Slide-Over Drawer for Bookmark #1 (Nhập nhanh) & Bookmark #2 (Chờ duyệt) */}
      {openBookmarkDrawer && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-iron-ink/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bookmark-drawer-heading"
          onClick={() => setOpenBookmarkDrawer(null)}
        >
          <div
            className="bg-ivory border-l-[1.5px] border-aged-stone w-full max-w-md h-full flex flex-col shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-aged-stone bg-parchment/55">
              <div className="flex items-center gap-2">
                {openBookmarkDrawer === "quick_capture" ? (
                  <Sparkles className="w-5 h-5 text-plum-ink" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-ochre-ink" aria-hidden="true" />
                )}
                <h2
                  id="bookmark-drawer-heading"
                  className="font-serif text-[20px] font-semibold text-iron-ink"
                >
                  {openBookmarkDrawer === "quick_capture"
                    ? "Nhập nhanh"
                    : `Chờ duyệt (${activeApprovals.length})`}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setOpenBookmarkDrawer(null)}
                aria-label="Đóng ngăn kéo"
                className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              {openBookmarkDrawer === "quick_capture" ? (
                <>
                  <form onSubmit={handleCaptureSubmit} className="space-y-3" noValidate>
                    <label htmlFor="bookmark-capture-textarea" className="sr-only">
                      Nhập nhanh công việc, ghi chú hoặc đường dẫn
                    </label>
                    <textarea
                      id="bookmark-capture-textarea"
                      rows={5}
                      autoFocus
                      value={captureText}
                      onChange={(e) => {
                        setCaptureText(e.target.value);
                        if (captureValidationError) setCaptureValidationError(null);
                      }}
                      onKeyDown={handleCaptureKeyDown}
                      placeholder="Nhập nhanh công việc, ghi chú hoặc đường dẫn cần lưu..."
                      className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/90 px-4 py-3 text-sm text-iron-ink placeholder:text-muted-stone/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss resize-y"
                    />
                    <p className="text-[12px] text-muted-stone">
                      Nhấn Enter để AI tự xếp vào cột · Shift+Enter xuống dòng
                    </p>

                    {voiceStatusMessage && (
                      <p
                        role="status"
                        className="rounded-xl border border-aged-stone bg-parchment/70 px-3.5 py-2 text-[13px] text-iron-ink"
                      >
                        {voiceStatusMessage}
                      </p>
                    )}

                    {(captureValidationError || captureError) && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{captureValidationError ?? captureError}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={isListening}
                        onClick={handleToggleVoice}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer shrink-0 ${
                          isListening
                            ? "border-wax-crimson bg-crimson-tint text-crimson-ink animate-pulse"
                            : "border-aged-stone bg-vellum hover:bg-parchment text-iron-ink"
                        }`}
                      >
                        {isListening ? (
                          <MicOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Mic className="w-4 h-4 text-plum-ink" aria-hidden="true" />
                        )}
                        <span>{isListening ? "Đang nghe..." : "Giọng nói"}</span>
                      </button>

                      <button
                        type="submit"
                        disabled={isCapturingAi}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-plum hover:bg-plum-ink disabled:opacity-60 text-white px-4 py-2.5 text-sm font-medium shadow-codex transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>{isCapturingAi ? "Đang tách việc..." : "Tự sắp vào bảng (AI)"}</span>
                      </button>
                    </div>
                  </form>

                  {captureResult && (
                    <div
                      role="status"
                      className="rounded-xl border border-olive/50 bg-olive-tint p-4 space-y-2 text-sm text-olive-ink"
                    >
                      <p>{captureResult.summary_message}</p>
                      <button
                        type="button"
                        onClick={() => onInspectRaw(captureResult.raw_id)}
                        className="inline-flex items-center gap-1.5 font-semibold underline cursor-pointer"
                      >
                        <FileText className="w-4 h-4" aria-hidden="true" />
                        <span>Xem tin nhắn gốc</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {approvalError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{approvalError}</span>
                    </div>
                  )}

                  {activeApprovals.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-aged-stone bg-vellum/50 p-6 text-center text-sm text-muted-stone">
                      Không có đề xuất nào đang chờ duyệt.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {activeApprovals.map((approval) => {
                        const isResolving =
                          approval.status === "resolving" || resolvingApprovalId === approval.id;
                        return (
                          <li
                            key={approval.id}
                            className="rounded-xl border-[1.5px] border-ochre/65 bg-ochre-tint/45 p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                              <span className="inline-flex rounded-md border border-ochre/45 bg-ivory px-2 py-0.5 font-medium text-ochre-ink">
                                {formatApprovalActionType(approval.action_type)}
                              </span>
                              <span className="text-muted-stone tabular-nums">
                                Hết hạn: {formatVnDateTime(approval.expires_at)}
                              </span>
                            </div>

                            <p className="text-sm font-medium text-iron-ink break-words">
                              {approval.summary_text}
                            </p>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isResolving}
                                onClick={() => onResolveApproval(approval.id, "approved")}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-olive-ink hover:opacity-90 disabled:opacity-50 px-3.5 py-1.5 text-sm font-medium text-white cursor-pointer"
                              >
                                <Check className="w-4 h-4" aria-hidden="true" />
                                <span>{isResolving ? "Đang xử lý..." : "Duyệt"}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isResolving}
                                onClick={() => onResolveApproval(approval.id, "rejected")}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-wax-crimson/50 bg-ivory hover:bg-crimson-tint disabled:opacity-50 px-3.5 py-1.5 text-sm font-medium text-crimson-ink cursor-pointer"
                              >
                                <X className="w-4 h-4" aria-hidden="true" />
                                <span>Từ chối</span>
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
