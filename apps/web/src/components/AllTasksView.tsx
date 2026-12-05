import { useMemo, useState } from "react";
import {
  BookOpen,
  BookPlus,
  Check,
  Clock,
  ExternalLink,
  Inbox,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Star,
} from "lucide-react";
import { useContextItemsQuery, useTasksQuery } from "../api/hooks";
import {
  LIFE_AREAS,
  LIFE_AREA_LABELS,
  type DashboardResponse,
  type LifeArea,
  type TaskSummary,
} from "../types/corbenix";
import { formatRelativeDeadline } from "../utils/format";
import { AreaBadge } from "./AreaBadge";
import { TaskActionButtons } from "./TaskActionButtons";

interface AllTasksViewProps {
  dashboard: DashboardResponse;
  selectedArea: LifeArea | "all";
  statusFilter: "open" | "done";
  busyTaskId: string | null;
  onSelectArea: (area: LifeArea | "all") => void;
  onSelectStatus: (status: "open" | "done") => void;
  onComplete: (task: TaskSummary) => void;
  onReopen: (task: TaskSummary) => void;
  onTogglePin: (task: TaskSummary) => void;
  onToggleImportant: (task: TaskSummary) => void;
  onEdit: (task: TaskSummary) => void;
  onDelete: (task: TaskSummary) => void;
  onInspectRaw: (rawId: string) => void;
  onOpenNewTask: () => void;
  onOpenNewContextItem: () => void;
}

export function AllTasksView({
  dashboard,
  selectedArea,
  statusFilter,
  busyTaskId,
  onSelectArea,
  onSelectStatus,
  onComplete,
  onReopen,
  onTogglePin,
  onToggleImportant,
  onEdit,
  onDelete,
  onInspectRaw,
  onOpenNewTask,
  onOpenNewContextItem,
}: AllTasksViewProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const trimmedSearch = searchTerm.trim();

  const tasksQuery = useTasksQuery({ status: statusFilter }, true);
  const contextQuery = useContextItemsQuery(trimmedSearch, true);

  const dashboardOpenTasks = useMemo<TaskSummary[]>(() => {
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

  const rawTasks: TaskSummary[] = useMemo(() => {
    if (tasksQuery.data) return tasksQuery.data;
    return statusFilter === "open" ? dashboardOpenTasks : [];
  }, [tasksQuery.data, statusFilter, dashboardOpenTasks]);

  const searchedTasks = useMemo(() => {
    if (!trimmedSearch) return rawTasks;
    const needle = trimmedSearch.toLowerCase();
    return rawTasks.filter(
      (t) =>
        t.title.toLowerCase().includes(needle) ||
        (t.description ?? "").toLowerCase().includes(needle) ||
        (t.first_step ?? "").toLowerCase().includes(needle)
    );
  }, [rawTasks, trimmedSearch]);

  const countByArea: Record<LifeArea | "all", number> = useMemo(() => {
    const counts: Record<LifeArea | "all", number> = {
      all: searchedTasks.length,
      work: 0,
      study: 0,
      personal_project: 0,
      life: 0,
    };
    for (const t of searchedTasks) {
      counts[t.life_area] += 1;
    }
    return counts;
  }, [searchedTasks]);

  const filteredTasks = useMemo(() => {
    if (selectedArea === "all") return searchedTasks;
    return searchedTasks.filter((t) => t.life_area === selectedArea);
  }, [searchedTasks, selectedArea]);

  const filteredContextItems = useMemo(() => {
    const items = contextQuery.data ?? [];
    if (selectedArea === "all") return items;
    return items.filter((ctx) => ctx.life_area === selectedArea);
  }, [contextQuery.data, selectedArea]);

  return (
    <div className="space-y-6">
      <header className="pb-5 manuscript-divider border-t-0 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[26px] leading-tight font-semibold text-iron-ink">
            Tất cả việc
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Toàn bộ công việc và tài liệu ngữ cảnh được phân gọn theo 4 mảng cuộc sống.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenNewContextItem}
            className="inline-flex items-center gap-2 rounded-lg border border-antique-gold/60 bg-gold-tint hover:bg-parchment px-4 py-2 text-sm font-medium text-gold-ink transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <BookPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>+ Thêm tài liệu ngữ cảnh</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewTask}
            className="inline-flex items-center gap-2 rounded-lg bg-castle-slate hover:bg-castle-deep text-sidebar-ink border border-antique-gold/50 px-4 py-2 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <Plus className="w-4 h-4 text-sidebar-gold shrink-0" aria-hidden="true" />
            <span>Thêm việc mới</span>
          </button>
        </div>
      </header>

      {/* Search + Status + Area Filter Card */}
      <div className="ivory-card p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-muted-stone absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="all-tasks-search-input" className="sr-only">
              Tìm kiếm việc và tài liệu
            </label>
            <input
              id="all-tasks-search-input"
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm theo tên việc, mô tả hoặc tài liệu..."
              className="w-full rounded-lg border border-aged-stone bg-ivory pl-10 pr-4 py-2.5 text-sm text-iron-ink placeholder:text-muted-stone/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
            />
          </div>

          <div
            role="group"
            aria-label="Lọc theo trạng thái"
            className="inline-flex rounded-lg border border-aged-stone bg-parchment/70 p-1 shrink-0"
          >
            <button
              type="button"
              aria-pressed={statusFilter === "open"}
              onClick={() => onSelectStatus("open")}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                statusFilter === "open"
                  ? "bg-castle-slate text-sidebar-ink"
                  : "text-muted-stone hover:text-iron-ink"
              }`}
            >
              Đang mở
            </button>
            <button
              type="button"
              aria-pressed={statusFilter === "done"}
              onClick={() => onSelectStatus("done")}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                statusFilter === "done"
                  ? "bg-verdigris text-white"
                  : "text-muted-stone hover:text-iron-ink"
              }`}
            >
              Đã xong
            </button>
          </div>
        </div>

        <div
          role="group"
          aria-label="Lọc theo mảng cuộc sống"
          className="flex flex-wrap gap-2"
        >
          <button
            type="button"
            aria-pressed={selectedArea === "all"}
            onClick={() => onSelectArea("all")}
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
              selectedArea === "all"
                ? "bg-castle-slate border-antique-gold text-sidebar-gold"
                : "bg-ivory border-aged-stone text-iron-ink hover:border-antique-gold"
            }`}
          >
            <span>Tất cả</span>
            <span className="font-mono text-sm tabular-nums opacity-85">
              {countByArea.all}
            </span>
          </button>

          {LIFE_AREAS.map((area) => (
            <button
              key={area}
              type="button"
              aria-pressed={selectedArea === area}
              onClick={() => onSelectArea(area)}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate ${
                selectedArea === area
                  ? "bg-castle-slate border-antique-gold text-sidebar-gold"
                  : "bg-ivory border-aged-stone text-iron-ink hover:border-antique-gold"
              }`}
            >
              <span>{LIFE_AREA_LABELS[area]}</span>
              <span className="font-mono text-sm tabular-nums opacity-85">
                {countByArea[area]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Tasks List */}
      <section aria-labelledby="all-tasks-list-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            id="all-tasks-list-heading"
            className="font-serif text-[19px] font-semibold text-iron-ink"
          >
            Danh sách công việc ({filteredTasks.length})
          </h2>
        </div>

        {tasksQuery.isLoading && filteredTasks.length === 0 ? (
          <div className="space-y-3 animate-pulse">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl bg-parchment border border-aged-stone"
              />
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="ivory-card border-dashed border-aged-bronze p-7 text-center space-y-2">
            <p className="text-base text-muted-stone">
              {statusFilter === "done"
                ? "Chưa có việc nào hoàn thành trong bộ lọc này."
                : "Không có việc nào đang mở trong bộ lọc này."}
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {filteredTasks.map((task) => {
              const deadline = formatRelativeDeadline(task.due_at);
              const isPinned = Boolean(task.tier1_pinned_at);
              const isBusy = busyTaskId === task.id;
              const isDone = task.status === "done";

              return (
                <li
                  key={task.id}
                  className="ivory-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-antique-gold transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    {!isDone ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onComplete(task)}
                        aria-label={`Đánh dấu hoàn thành "${task.title}"`}
                        className="mt-0.5 w-6 h-6 rounded-md border-2 border-verdigris/70 bg-ivory hover:bg-verdigris hover:text-white text-verdigris flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                      >
                        <Check className="w-4 h-4" aria-hidden="true" />
                      </button>
                    ) : (
                      <span className="mt-0.5 w-6 h-6 rounded-md bg-verdigris text-white flex items-center justify-center shrink-0">
                        <Check className="w-4 h-4" aria-hidden="true" />
                      </span>
                    )}

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <AreaBadge area={task.life_area} />
                        {isPinned && !isDone && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-castle-slate/30 bg-parchment px-2.5 py-0.5 text-sm font-medium text-castle-slate">
                            <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Đang ghim hôm nay</span>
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

                      <h3
                        className={`text-base font-semibold leading-snug break-words ${
                          isDone ? "line-through text-muted-stone" : "text-iron-ink"
                        }`}
                      >
                        {task.title}
                      </h3>

                      {task.description && (
                        <p className="text-sm text-muted-stone line-clamp-2 break-words">
                          {task.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-stone pt-0.5">
                        <span
                          className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                            !isDone && deadline.isOverdue
                              ? "text-wax-crimson font-semibold"
                              : !isDone && deadline.isUrgentSoon
                                ? "text-gold-ink font-medium"
                                : "text-muted-stone"
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{deadline.label}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0">
                    {isDone ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onReopen(task)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-aged-stone bg-parchment hover:bg-aged-stone/50 px-3 py-1.5 text-sm font-medium text-iron-ink cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Mở lại</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onDelete(task)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-wax-crimson/35 bg-ivory hover:bg-crimson-tint px-3 py-1.5 text-sm font-medium text-wax-crimson cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                        >
                          <span>Xóa</span>
                        </button>
                      </div>
                    ) : (
                      <TaskActionButtons
                        task={task}
                        busy={isBusy}
                        compact
                        onComplete={onComplete}
                        onTogglePin={onTogglePin}
                        onToggleImportant={onToggleImportant}
                        onInspectRaw={onInspectRaw}
                        onEdit={onEdit}
                        onDelete={onDelete}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Context Items Shelf */}
      <section aria-labelledby="all-context-items-heading" className="space-y-3 pt-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-heraldic-teal" aria-hidden="true" />
            <h2
              id="all-context-items-heading"
              className="font-serif text-[19px] font-semibold text-iron-ink"
            >
              Tài liệu ngữ cảnh ({filteredContextItems.length})
            </h2>
          </div>
        </div>

        {contextQuery.isLoading ? (
          <div className="h-24 rounded-xl bg-parchment border border-aged-stone animate-pulse" />
        ) : filteredContextItems.length === 0 ? (
          <div className="ivory-card p-5 text-sm text-muted-stone">
            Chưa có tài liệu ngữ cảnh nào phù hợp. Bấm{" "}
            <button
              type="button"
              onClick={onOpenNewContextItem}
              className="font-semibold text-heraldic-teal underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded"
            >
              + Thêm tài liệu ngữ cảnh
            </button>{" "}
            để lưu ghi chú hoặc đường dẫn tham khảo.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredContextItems.map((ctx) => (
              <article key={ctx.id} className="ivory-card p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <AreaBadge area={ctx.life_area} />
                    <h3 className="text-base font-semibold text-iron-ink break-words">
                      {ctx.title}
                    </h3>
                  </div>
                  {ctx.source_url && (
                    <a
                      href={ctx.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm font-medium text-heraldic-teal hover:underline shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded"
                    >
                      <span>Mở liên kết</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
                {ctx.content && (
                  <p className="text-sm text-muted-stone line-clamp-3 break-words">
                    {ctx.content}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
