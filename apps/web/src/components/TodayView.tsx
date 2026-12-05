import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Footprints,
  Hourglass,
  Inbox,
  Pin,
  Plus,
  Sparkles,
  Star,
  Sun,
} from "lucide-react";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
  type DashboardResponse,
  type InboxCaptureResponse,
  type LifeArea,
  type TaskCreateInput,
  type TaskSummary,
} from "../types/corbenix";
import {
  formatRelativeDeadline,
  formatVnFullDate,
  formatVnGreeting,
  fromDateInputToEndOfDayIso,
} from "../utils/format";
import { AreaBadge } from "./AreaBadge";
import { TaskActionButtons } from "./TaskActionButtons";

interface TodayViewProps {
  dashboard: DashboardResponse;
  busyTaskId: string | null;
  isCreatingTask: boolean;
  isCapturingAi: boolean;
  captureError: string | null;
  captureResult: InboxCaptureResponse | null;
  onCreateTask: (payload: TaskCreateInput) => Promise<boolean>;
  onQuickCaptureAi: (text: string) => Promise<boolean>;
  onComplete: (task: TaskSummary) => void;
  onTogglePin: (task: TaskSummary) => void;
  onToggleImportant: (task: TaskSummary) => void;
  onEdit: (task: TaskSummary) => void;
  onDelete: (task: TaskSummary) => void;
  onInspectRaw: (rawId: string) => void;
  onOpenRhythmPreview: () => void;
  onOpenAllTasks: (filter?: { area?: LifeArea | "all"; status?: "open" | "done" }) => void;
}

export function TodayView({
  dashboard,
  busyTaskId,
  isCreatingTask,
  isCapturingAi,
  captureError,
  captureResult,
  onCreateTask,
  onQuickCaptureAi,
  onComplete,
  onTogglePin,
  onToggleImportant,
  onEdit,
  onDelete,
  onInspectRaw,
  onOpenRhythmPreview,
  onOpenAllTasks,
}: TodayViewProps) {
  const [title, setTitle] = useState("");
  const [lifeArea, setLifeArea] = useState<LifeArea>("work");
  const [dueDate, setDueDate] = useState("");
  const [isImportant, setIsImportant] = useState(false);
  const [aiMode, setAiMode] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [expandedContextIds, setExpandedContextIds] = useState<Record<string, boolean>>({});

  const visibleTasks = dashboard.tier1.slice(0, 3);
  const extraPriorityCount =
    dashboard.tier1_overflow_count && dashboard.tier1_overflow_count > 0
      ? dashboard.tier1_overflow_count
      : Math.max(0, dashboard.tier1.length - 3);

  const { alerts, tier2 } = dashboard;
  const hasOverload = alerts.overload_days.length > 0;
  const hasStale = alerts.stale_tasks.length > 0;
  const showAlertStrip = hasOverload || hasStale;
  const totalAlerts = alerts.overload_days.length + alerts.stale_tasks.length;

  const openCountByArea: Record<LifeArea, number> = {
    work:
      dashboard.tier1.filter((t) => t.life_area === "work").length +
      (tier2.work?.count ?? 0),
    study:
      dashboard.tier1.filter((t) => t.life_area === "study").length +
      (tier2.study?.count ?? 0),
    personal_project:
      dashboard.tier1.filter((t) => t.life_area === "personal_project").length +
      (tier2.personal_project?.count ?? 0),
    life:
      dashboard.tier1.filter((t) => t.life_area === "life").length +
      (tier2.life?.count ?? 0),
  };

  const toggleContextPack = (taskId: string) => {
    setExpandedContextIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const handleQuickSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setQuickError("Vui lòng nhập nội dung việc cần làm.");
      return;
    }
    setQuickError(null);

    if (aiMode) {
      const ok = await onQuickCaptureAi(trimmed);
      if (ok) setTitle("");
      return;
    }

    const ok = await onCreateTask({
      title: trimmed,
      life_area: lifeArea,
      due_at: dueDate ? fromDateInputToEndOfDayIso(dueDate) : null,
      is_important: isImportant,
    });
    if (ok) {
      setTitle("");
      setDueDate("");
      setIsImportant(false);
    }
  };

  const isBusySubmit = aiMode ? isCapturingAi : isCreatingTask;

  return (
    <div className="space-y-8">
      {/* Greeting & Manuscript Header */}
      <header className="pb-5 manuscript-divider border-t-0 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[28px] leading-tight font-semibold text-iron-ink tracking-tight">
            {formatVnGreeting()}
          </h1>
          <p className="mt-1 text-sm text-muted-stone capitalize">
            {formatVnFullDate()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenAllTasks({ area: "all", status: "open" })}
            className="inline-flex items-center gap-2 rounded-lg border border-aged-stone bg-ivory hover:border-antique-gold px-3.5 py-2 text-sm text-iron-ink transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <span className="text-muted-stone">Đang mở</span>
            <span className="font-mono font-semibold tabular-nums">{alerts.open_total}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAllTasks({ area: "all", status: "done" })}
            className="inline-flex items-center gap-2 rounded-lg border border-verdigris/35 bg-verdigris-tint hover:border-verdigris px-3.5 py-2 text-sm text-verdigris transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <span>Xong hôm nay</span>
            <span className="font-mono font-semibold tabular-nums">
              {alerts.completed_today}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const alertBox = document.getElementById("today-alert-strip");
              if (alertBox) {
                alertBox.scrollIntoView({ behavior: "smooth", block: "center" });
              } else {
                onOpenAllTasks({ area: "all", status: "open" });
              }
            }}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
              totalAlerts > 0
                ? "border-wax-crimson/40 bg-crimson-tint text-wax-crimson hover:border-wax-crimson"
                : "border-aged-stone bg-ivory text-muted-stone hover:border-antique-gold"
            }`}
          >
            <span>Cảnh báo</span>
            <span className="font-mono font-semibold tabular-nums">{totalAlerts}</span>
          </button>

          <button
            type="button"
            onClick={onOpenRhythmPreview}
            className="inline-flex items-center gap-2 rounded-lg border border-antique-gold/70 bg-gold-tint hover:bg-parchment px-4 py-2 text-sm font-medium text-gold-ink transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <Sun className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Tóm tắt ngày</span>
          </button>
        </div>
      </header>

      {/* Hero 1-Line Quick-Add Bar */}
      <section
        aria-label="Thêm việc nhanh"
        className="ivory-card border-aged-bronze/65 p-5 space-y-3.5 shadow-manuscript"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-[19px] font-semibold text-iron-ink">
            Ghi nhanh đầu việc
          </h2>

          <button
            type="button"
            aria-pressed={aiMode}
            onClick={() => {
              setAiMode((prev) => !prev);
              setQuickError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
              aiMode
                ? "bg-castle-slate border-antique-gold text-sidebar-gold"
                : "bg-parchment/80 border-aged-stone text-iron-ink hover:border-antique-gold"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Tách nhanh nhiều việc (AI)</span>
          </button>
        </div>

        <form onSubmit={(e) => void handleQuickSubmit(e)} noValidate className="space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
            <label htmlFor="hero-quick-add-input" className="sr-only">
              {aiMode
                ? "Nhập ghi chú tự do để trợ lý tách nhiều việc"
                : "Tên việc cần thêm hôm nay"}
            </label>
            <input
              id="hero-quick-add-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (quickError) setQuickError(null);
              }}
              placeholder={
                aiMode
                  ? "Ví dụ: Chiều mai nộp báo cáo quý 3, tối ôn tiếng Anh và mua cà phê..."
                  : "Thêm việc mới (nhấn Enter để lưu ngay)..."
              }
              className="flex-1 min-w-0 rounded-lg border border-aged-stone bg-ivory px-4 py-2.5 text-base text-iron-ink placeholder:text-muted-stone/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />

            {!aiMode && (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="hero-quick-add-area" className="sr-only">
                  Mảng cuộc sống
                </label>
                <select
                  id="hero-quick-add-area"
                  value={lifeArea}
                  onChange={(e) => setLifeArea(e.target.value as LifeArea)}
                  className="rounded-lg border border-aged-stone bg-ivory px-3 py-2.5 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate cursor-pointer"
                >
                  {LIFE_AREAS.map((area) => (
                    <option key={area} value={area}>
                      {LIFE_AREA_LABELS[area]}
                    </option>
                  ))}
                </select>

                <div className="relative flex items-center">
                  <CalendarDays
                    className="w-4 h-4 text-muted-stone absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  />
                  <label htmlFor="hero-quick-add-date" className="sr-only">
                    Hạn hoàn thành
                  </label>
                  <input
                    id="hero-quick-add-date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="rounded-lg border border-aged-stone bg-ivory pl-9 pr-3 py-2 text-sm text-iron-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                  />
                </div>

                <button
                  type="button"
                  aria-pressed={isImportant}
                  onClick={() => setIsImportant((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                    isImportant
                      ? "bg-gold-tint border-antique-gold text-gold-ink"
                      : "bg-ivory border-aged-stone text-muted-stone hover:text-iron-ink"
                  }`}
                >
                  <Star
                    className={`w-4 h-4 ${isImportant ? "fill-antique-gold text-gold-ink" : ""}`}
                    aria-hidden="true"
                  />
                  <span>Quan trọng</span>
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={isBusySubmit}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-castle-slate hover:bg-castle-deep disabled:opacity-60 text-sidebar-ink border border-antique-gold/60 px-5 py-2.5 text-sm font-medium transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              {aiMode ? (
                <Sparkles className="w-4 h-4 text-sidebar-gold" aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4 text-sidebar-gold" aria-hidden="true" />
              )}
              <span>
                {isBusySubmit
                  ? "Đang lưu..."
                  : aiMode
                    ? "Tách & Lưu"
                    : "Thêm việc"}
              </span>
            </button>
          </div>

          {aiMode && (
            <p className="text-sm text-muted-stone">
              Gõ tự nhiên nhiều đầu việc hoặc ghi chú; hệ thống sẽ lưu nguyên bản tin nhắn và tự phân loại vào 4 mảng.
            </p>
          )}
        </form>

        {(quickError || (aiMode && captureError)) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3.5 py-2.5 text-sm text-wax-crimson"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{quickError ?? captureError}</span>
          </div>
        )}

        {captureResult && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-verdigris/35 bg-verdigris-tint px-4 py-2.5 text-sm text-verdigris"
          >
            <span>{captureResult.summary_message}</span>
            <button
              type="button"
              onClick={() => onInspectRaw(captureResult.raw_id)}
              className="inline-flex items-center gap-1.5 font-semibold underline cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded px-1"
            >
              <span>Xem tin nhắn gốc</span>
            </button>
          </div>
        )}
      </section>

      {/* Conditional Alert Strip (only shown if overload or stale exists) */}
      {showAlertStrip && (
        <section
          id="today-alert-strip"
          aria-label="Cảnh báo lịch trình"
          className="space-y-2.5"
        >
          {hasOverload && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-wax-crimson/40 bg-crimson-tint px-4 py-3 text-sm text-wax-crimson"
            >
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <span className="font-semibold">Cảnh báo quá tải hạn: </span>
                {alerts.overload_days.map((d, idx) => (
                  <span key={d.date} className="font-mono">
                    {idx > 0 ? ", " : ""}
                    {d.date} ({d.task_count} việc)
                  </span>
                ))}
              </div>
            </div>
          )}

          {hasStale && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-antique-gold/60 bg-gold-tint px-4 py-3 text-sm text-gold-ink"
            >
              <Hourglass className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-semibold">Việc để quá 5 ngày chưa chạm tới:</span>
                {alerts.stale_tasks.slice(0, 3).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onEdit(t)}
                    className="underline decoration-antique-gold hover:text-iron-ink font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded px-1"
                  >
                    {t.title}
                  </button>
                ))}
                {alerts.stale_tasks.length > 3 && (
                  <span className="font-mono">+{alerts.stale_tasks.length - 3} việc khác</span>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Main Section: 3 Priority Tasks Today */}
      <section aria-labelledby="today-priority-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="today-priority-heading"
              className="font-serif text-[20px] font-semibold text-iron-ink"
            >
              3 việc ưu tiên hôm nay
            </h2>
            <p className="text-sm text-muted-stone">
              Tập trung tối đa 3 việc quan trọng nhất để giữ nhịp độ nhẹ nhàng và rõ ràng.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {extraPriorityCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenAllTasks({ area: "all", status: "open" })}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-heraldic-teal hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded px-2 py-1"
              >
                <span>Xem thêm {extraPriorityCount} việc ưu tiên khác</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <span className="inline-flex items-center rounded-full border border-antique-gold/60 bg-castle-slate px-3 py-1 text-sm font-mono font-medium text-sidebar-gold tabular-nums">
              {visibleTasks.length} / 3
            </span>
          </div>
        </div>

        {visibleTasks.length === 0 ? (
          <div className="ivory-card border-dashed border-aged-bronze p-8 text-center space-y-3">
            <p className="text-base text-muted-stone">
              Bàn làm việc hôm nay đang gọn. Hãy nhập việc mới ở ô phía trên hoặc ghim từ danh sách Tất cả việc.
            </p>
            {alerts.open_total > 0 && (
              <button
                type="button"
                onClick={() => onOpenAllTasks({ area: "all", status: "open" })}
                className="inline-flex items-center gap-2 rounded-lg border border-aged-stone bg-parchment hover:bg-aged-stone/40 px-4 py-2 text-sm font-medium text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
              >
                <span>Mở Tất cả việc ({alerts.open_total})</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleTasks.map((task, idx) => {
              const deadline = formatRelativeDeadline(task.due_at);
              const isPinned = Boolean(task.tier1_pinned_at);
              const isExpanded = Boolean(expandedContextIds[task.id]);
              const contextPack = task.context_pack ?? [];
              const isBusy = busyTaskId === task.id;

              return (
                <article
                  key={task.id}
                  className="ivory-card p-5 sm:p-6 space-y-4 hover:border-antique-gold transition-colors shadow-manuscript"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onComplete(task)}
                        aria-label={`Đánh dấu hoàn thành "${task.title}"`}
                        className="mt-0.5 w-6 h-6 rounded-md border-2 border-verdigris/70 bg-ivory hover:bg-verdigris hover:text-white text-verdigris flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                      >
                        <Check className="w-4 h-4" aria-hidden="true" />
                      </button>

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center justify-center rounded-md bg-castle-slate px-2 py-0.5 text-sm font-mono font-semibold text-sidebar-gold tabular-nums">
                            #{idx + 1}
                          </span>
                          <AreaBadge area={task.life_area} />
                          {isPinned && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-castle-slate/30 bg-parchment px-2.5 py-0.5 text-sm font-medium text-castle-slate">
                              <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Đã ghim</span>
                            </span>
                          )}
                          {task.is_important && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-antique-gold/60 bg-gold-tint px-2.5 py-0.5 text-sm font-medium text-gold-ink">
                              <Star className="w-3.5 h-3.5 fill-antique-gold" aria-hidden="true" />
                              <span>Quan trọng</span>
                            </span>
                          )}
                          {task.inbox_unreviewed && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-verdigris/35 bg-verdigris-tint px-2.5 py-0.5 text-sm font-medium text-verdigris">
                              <Inbox className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Mới từ hộp thư</span>
                            </span>
                          )}
                        </div>

                        <h3 className="text-base font-semibold text-iron-ink leading-snug break-words">
                          {task.title}
                        </h3>

                        {task.description && (
                          <p className="text-sm text-muted-stone leading-relaxed break-words">
                            {task.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-mono text-sm tabular-nums border shrink-0 self-start ${
                        deadline.isOverdue
                          ? "bg-crimson-tint border-wax-crimson/40 text-wax-crimson font-semibold"
                          : deadline.isUrgentSoon
                            ? "bg-gold-tint border-antique-gold/60 text-gold-ink font-medium"
                            : "bg-parchment/70 border-aged-stone text-muted-stone"
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{deadline.label}</span>
                    </span>
                  </div>

                  {/* Warm Parchment Strip: Suggested First Step */}
                  <div className="rounded-lg bg-parchment/75 border border-aged-stone px-4 py-3 flex items-start gap-2.5">
                    <Footprints
                      className="w-4 h-4 text-heraldic-teal shrink-0 mt-1"
                      aria-hidden="true"
                    />
                    <div className="text-sm min-w-0 leading-relaxed">
                      <span className="font-semibold text-heraldic-teal">
                        Gợi ý bước đầu (2–5 phút):{" "}
                      </span>
                      <span className="text-iron-ink break-words">
                        {task.first_step?.trim() ||
                          "Mở tài liệu chính và phác thảo gạch đầu dòng đầu tiên."}
                      </span>
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-aged-stone/70">
                    <button
                      type="button"
                      onClick={() => toggleContextPack(task.id)}
                      aria-expanded={isExpanded}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-heraldic-teal hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded px-2 py-1"
                    >
                      <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Tài liệu liên quan ({contextPack.length})</span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>

                    <TaskActionButtons
                      task={task}
                      busy={isBusy}
                      onComplete={onComplete}
                      onTogglePin={onTogglePin}
                      onToggleImportant={onToggleImportant}
                      onInspectRaw={onInspectRaw}
                      onEdit={onEdit}
                      onDelete={onDelete}
                    />
                  </div>

                  {isExpanded && (
                    <div className="rounded-lg bg-vellum/80 border border-aged-stone p-4 space-y-2.5">
                      {contextPack.length === 0 ? (
                        <p className="text-sm text-muted-stone">
                          Chưa có ghi chú hay liên kết nào gắn với đầu việc này.
                        </p>
                      ) : (
                        <ul className="space-y-2.5">
                          {contextPack.map((ctx) => (
                            <li
                              key={ctx.id}
                              className="rounded-lg bg-ivory border border-aged-stone/80 p-3 text-sm space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-iron-ink break-words">
                                  {ctx.title}
                                </span>
                                {ctx.source_url && (
                                  <a
                                    href={ctx.source_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-heraldic-teal hover:underline shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded"
                                  >
                                    <span>Mở nguồn</span>
                                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                              {ctx.content && (
                                <p className="text-muted-stone line-clamp-2 break-words">
                                  {ctx.content}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom Summary Strip: 4 Life Areas */}
      <section aria-labelledby="today-areas-heading" className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="today-areas-heading"
            className="font-serif text-[19px] font-semibold text-iron-ink"
          >
            Tổng quan 4 mảng
          </h2>
          <button
            type="button"
            onClick={() => onOpenAllTasks({ area: "all", status: "open" })}
            className="inline-flex items-center gap-1 text-sm font-medium text-heraldic-teal hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded px-1.5 py-0.5"
          >
            <span>Xem toàn bộ</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {LIFE_AREAS.map((area) => (
            <button
              key={area}
              type="button"
              onClick={() => onOpenAllTasks({ area, status: "open" })}
              className="ivory-card p-4 text-left hover:border-antique-gold transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-muted-stone group-hover:text-iron-ink">
                  {LIFE_AREA_LABELS[area]}
                </span>
                <ArrowRight
                  className="w-4 h-4 text-muted-stone group-hover:text-gold-ink transition-colors"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-iron-ink tabular-nums">
                {openCountByArea[area]}
              </p>
              <p className="text-sm text-muted-stone">việc đang mở</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
