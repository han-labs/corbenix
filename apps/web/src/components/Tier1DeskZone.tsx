import { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Footprints,
  Inbox,
  Pin,
  Plus,
  Star,
} from "lucide-react";
import { LIFE_AREA_LABELS, type TaskSummary, type TaskWithContext } from "../types/corbenix";
import { formatRelativeDeadline } from "../utils/format";
import { TaskActionButtons } from "./TaskActionButtons";

interface Tier1DeskZoneProps {
  tasks: TaskWithContext[];
  overflowCount?: number;
  busyTaskId: string | null;
  onComplete: (task: TaskSummary) => void;
  onTogglePin: (task: TaskSummary) => void;
  onToggleImportant: (task: TaskSummary) => void;
  onEdit: (task: TaskSummary) => void;
  onDelete: (task: TaskSummary) => void;
  onInspectRaw: (rawId: string) => void;
  onOpenNewTask: () => void;
}

export function Tier1DeskZone({
  tasks,
  overflowCount = 0,
  busyTaskId,
  onComplete,
  onTogglePin,
  onToggleImportant,
  onEdit,
  onDelete,
  onInspectRaw,
  onOpenNewTask,
}: Tier1DeskZoneProps) {
  const [expandedContextIds, setExpandedContextIds] = useState<Record<string, boolean>>({});
  const visibleTasks = tasks.slice(0, 3);
  const extraCount = overflowCount > 0 ? overflowCount : Math.max(0, tasks.length - 3);

  const toggleContextPack = (taskId: string) => {
    setExpandedContextIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  return (
    <section
      aria-labelledby="zone-tier1-heading"
      className="bg-ivory border border-aged-stone rounded-xl p-4 sm:p-6 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="zone-tier1-heading"
            className="font-serif text-xl font-semibold text-iron-ink"
          >
            Tier 1 — Today&apos;s Desk
          </h2>
          <p className="text-xs text-muted-stone">
            Max 3 deterministic priority slots with 2–5 min micro-steps &amp; Context Packs
          </p>
        </div>

        <div className="flex items-center gap-2">
          {extraCount > 0 && (
            <span className="inline-flex items-center rounded-full bg-parchment border border-aged-stone px-2.5 py-1 text-xs font-mono text-muted-stone tabular-nums">
              +{extraCount} more in Ledger
            </span>
          )}
          <span className="inline-flex items-center rounded-full bg-castle-slate px-2.5 py-1 text-xs font-mono text-white tabular-nums">
            {visibleTasks.length} / 3
          </span>
        </div>
      </div>

      {visibleTasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-aged-stone bg-parchment/40 p-6 text-center space-y-3">
          <p className="text-sm text-muted-stone">
            Today&apos;s Desk is empty. Add a new task or pin an urgent item from Tier 2.
          </p>
          <button
            type="button"
            onClick={onOpenNewTask}
            className="inline-flex items-center gap-1.5 rounded-lg bg-castle-slate px-3.5 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-heraldic-teal cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add First Task</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleTasks.map((task, idx) => {
            const deadline = formatRelativeDeadline(task.due_at);
            const isPinned = Boolean(task.tier1_pinned_at);
            const isExpanded = Boolean(expandedContextIds[task.id]);
            const contextPack = task.context_pack ?? [];

            return (
              <article
                key={task.id}
                className="rounded-xl border border-aged-stone bg-ivory p-4 space-y-3 transition-colors duration-150 hover:border-castle-slate/50"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-castle-slate text-white font-mono text-xs font-semibold tabular-nums">
                      #{idx + 1}
                    </span>
                    <span className="inline-flex items-center rounded-md bg-parchment border border-aged-stone px-2 py-0.5 text-xs font-medium text-iron-ink">
                      {LIFE_AREA_LABELS[task.life_area]}
                    </span>
                    {isPinned && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-parchment border border-castle-slate/30 px-2 py-0.5 text-xs font-medium text-castle-slate">
                        <Pin className="w-3 h-3" aria-hidden="true" />
                        <span>Pinned</span>
                      </span>
                    )}
                    {task.is_important && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-gold-tint border border-burnished-gold/35 px-2 py-0.5 text-xs font-medium text-burnished-gold">
                        <Star className="w-3 h-3" aria-hidden="true" />
                        <span>Important</span>
                      </span>
                    )}
                    {task.inbox_unreviewed && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-verdigris-tint border border-verdigris/30 px-2 py-0.5 text-xs font-medium text-verdigris">
                        <Inbox className="w-3 h-3" aria-hidden="true" />
                        <span>Mới từ Hộp thư</span>
                      </span>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs tabular-nums border ${
                      deadline.isOverdue
                        ? "bg-crimson-tint border-wax-crimson/35 text-wax-crimson font-semibold"
                        : deadline.isUrgentSoon
                          ? "bg-gold-tint border-burnished-gold/35 text-burnished-gold font-medium"
                          : "bg-parchment/70 border-aged-stone text-muted-stone"
                    }`}
                  >
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    <span>{deadline.label}</span>
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-iron-ink leading-snug break-words">
                    {task.title}
                  </h3>
                  {task.description && (
                    <p className="text-xs text-muted-stone leading-relaxed break-words">
                      {task.description}
                    </p>
                  )}
                </div>

                <div className="rounded-lg bg-parchment/80 border border-aged-stone px-3 py-2 flex items-start gap-2">
                  <Footprints
                    className="w-4 h-4 text-heraldic-teal shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="text-xs min-w-0">
                    <span className="font-semibold text-heraldic-teal">First Step (2–5m): </span>
                    <span className="text-iron-ink break-words">
                      {task.first_step?.trim() ||
                        "Open the primary artifact and outline the first concrete bullet."}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-aged-stone/70">
                  <button
                    type="button"
                    onClick={() => toggleContextPack(task.id)}
                    aria-expanded={isExpanded}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-heraldic-teal hover:text-castle-slate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate rounded px-1.5 py-1"
                  >
                    <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Context Pack ({contextPack.length})</span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>

                  <TaskActionButtons
                    task={task}
                    busy={busyTaskId === task.id}
                    onComplete={onComplete}
                    onTogglePin={onTogglePin}
                    onToggleImportant={onToggleImportant}
                    onInspectRaw={onInspectRaw}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                </div>

                {isExpanded && (
                  <div className="rounded-lg bg-vellum/70 border border-aged-stone p-3 space-y-2">
                    {contextPack.length === 0 ? (
                      <p className="text-xs text-muted-stone">
                        No linked context notes or URLs matched above relevance floor yet.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {contextPack.map((ctx) => (
                          <li
                            key={ctx.id}
                            className="rounded-md bg-ivory border border-aged-stone/80 p-2.5 text-xs space-y-1"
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
                                  <span>Source</span>
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                            <p className="text-muted-stone line-clamp-2 break-words">
                              {ctx.content}
                            </p>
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
  );
}
