import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  AlertCircle,
  ArrowDown,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Maximize2,
  MessageSquare,
  Minimize2,
  Plus,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import {
  useAgentChatHistoryQuery,
  useAgentChatThreadsQuery,
  useClearAgentChatMutation,
  useCreateAgentChatThreadMutation,
  useDeleteAgentChatThreadMutation,
  useSendAgentChatMutation,
} from "../api/hooks";
import { useLocale } from "../i18n/LocaleContext";
import { useVoiceDictation } from "../hooks/useVoiceDictation";
import type {
  AgentChatMessage,
  ChatInlineApproval,
  InboxCaptureResponse,
  PendingApproval,
} from "../types/corbenix";
import { formatApprovalActionType, formatVnDateTime } from "../utils/format";
import { MarkdownLite } from "./MarkdownLite";
import { VoiceListeningBanner, VoiceMicButton } from "./VoiceListeningControls";

export type LiodHubTab = "chat" | "quick_capture" | "approvals";
export type LiodPopupSize = "small" | "medium";

function ArcheryArrowIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M2.5 8.5L6.5 12L2.5 15.5" />
      <path d="M5.5 9.5L8.5 12L5.5 14.5" />
      <path d="M4.5 12H18.5" />
      <path d="M15 8L21.5 12L15 16L16.8 12Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function collectInlineApprovals(
  msg: AgentChatMessage,
  activeApprovalMap: Map<string, PendingApproval>,
  resolvedSnapshots: Record<string, ChatInlineApproval>
): ChatInlineApproval[] {
  const byId = new Map<string, ChatInlineApproval>();
  for (const ap of msg.pending_approvals ?? []) {
    const live = activeApprovalMap.get(ap.id);
    const settled = resolvedSnapshots[ap.id];
    byId.set(
      ap.id,
      live ? { ...ap, status: live.status } : settled ? { ...ap, status: settled.status } : ap
    );
  }
  for (const id of msg.approval_ids ?? []) {
    if (!byId.has(id)) {
      const live = activeApprovalMap.get(id);
      if (live) {
        byId.set(id, {
          id: live.id,
          action_type: live.action_type,
          summary_text: live.summary_text,
          status: live.status,
          expires_at: live.expires_at,
        });
      } else if (resolvedSnapshots[id]) {
        byId.set(id, resolvedSnapshots[id]);
      }
    }
  }
  return Array.from(byId.values());
}

function resolveDefaultThreadId(): string {
  if (typeof window === "undefined") return "default";
  const param = new URLSearchParams(window.location.search).get("liod_thread")?.trim();
  return param || "default";
}

interface LiodHubPopupProps {
  activeApprovals: PendingApproval[];
  isCapturingAi: boolean;
  captureError: string | null;
  captureResult: InboxCaptureResponse | null;
  resolvingApprovalId: string | null;
  approvalError: string | null;
  onBrainDump: (text: string) => Promise<boolean>;
  onResolveApproval: (approvalId: string, decision: "approved" | "rejected") => void;
  onInspectRaw: (rawId: string) => void;
  threadId?: string;
}

export function LiodHubPopup({
  activeApprovals,
  isCapturingAi,
  captureError,
  captureResult,
  resolvingApprovalId,
  approvalError,
  onBrainDump,
  onResolveApproval,
  onInspectRaw,
  threadId: initialThreadId = resolveDefaultThreadId(),
}: LiodHubPopupProps) {
  const { locale, t } = useLocale();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<LiodHubTab>("chat");
  const [popupSize, setPopupSize] = useState<LiodPopupSize>("small");
  const [activeThreadId, setActiveThreadId] = useState<string>(initialThreadId);
  const [threadMenuOpen, setThreadMenuOpen] = useState(false);
  const [deletingThreadId, setDeletingThreadId] = useState<string | null>(null);

  // Chat Liod state
  const [chatInput, setChatInput] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [optimisticUserMsg, setOptimisticUserMsg] = useState<string | null>(null);
  const [revealingMsgId, setRevealingMsgId] = useState<string | null>(null);
  const [revealedLength, setRevealedLength] = useState(0);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [resolvedInlineSnapshots, setResolvedInlineSnapshots] = useState<
    Record<string, ChatInlineApproval>
  >({});
  const [expandedToolMsgIds, setExpandedToolMsgIds] = useState<Record<string, boolean>>({});
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const pendingTurnScrollRef = useRef(false);
  const initialScrollDoneRef = useRef(false);

  // Quick Capture state
  const [captureText, setCaptureText] = useState("");
  const [captureValidationError, setCaptureValidationError] = useState<string | null>(null);

  const historyQuery = useAgentChatHistoryQuery(activeThreadId, isOpen && activeTab === "chat");
  const threadsQuery = useAgentChatThreadsQuery(isOpen && activeTab === "chat");
  const createThreadMutation = useCreateAgentChatThreadMutation();
  const deleteThreadMutation = useDeleteAgentChatThreadMutation();
  const sendChatMutation = useSendAgentChatMutation();
  const clearChatMutation = useClearAgentChatMutation();

  const starterPrompts = useMemo(
    () => [
      t("Tổng quan & xếp ưu tiên hôm nay", "Today's overview & priorities"),
      t("Tìm tài liệu liên quan", "Search saved docs"),
      t("Tóm tắt tin AI mới nhất", "Latest AI tech digest"),
    ],
    [t]
  );

  const threads = useMemo(() => threadsQuery.data ?? [], [threadsQuery.data]);
  const activeThread = threads.find((th) => th.thread_id === activeThreadId);
  const activeThreadLabel =
    activeThread?.title ||
    (activeThreadId === "default"
      ? t("Cuộc trò chuyện chính", "Main conversation")
      : t("Cuộc trò chuyện mới", "New conversation"));

  const chatVoice = useVoiceDictation({
    onTranscript: (text) => {
      setChatInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      setChatError(null);
    },
  });

  const captureVoice = useVoiceDictation({
    onTranscript: (text) => {
      setCaptureText((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      setCaptureValidationError(null);
    },
  });

  const messages = useMemo(
    () => historyQuery.data?.messages ?? [],
    [historyQuery.data?.messages]
  );
  const activeApprovalMap = useMemo(
    () => new Map(activeApprovals.map((a) => [a.id, a])),
    [activeApprovals]
  );
  const { stopListening: stopChatVoice } = chatVoice;
  const { stopListening: stopCaptureVoice } = captureVoice;

  const updateScrollStatus = useCallback(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsNearBottom(distance < 48);
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = chatScrollRef.current;
    if (el && typeof el.scrollTo === "function") {
      el.scrollTo({ top: el.scrollHeight, behavior });
    } else {
      messagesEndRef.current?.scrollIntoView?.({ behavior });
    }
    setIsNearBottom(true);
  }, []);

  useEffect(() => {
    if (!isOpen || activeTab !== "chat") {
      stopChatVoice();
      initialScrollDoneRef.current = false;
    }
    if (!isOpen || activeTab !== "quick_capture") {
      stopCaptureVoice();
    }
  }, [isOpen, activeTab, stopChatVoice, stopCaptureVoice]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  // Initial scroll to latest history once when popup opens on Chat Liod
  useEffect(() => {
    if (isOpen && activeTab === "chat" && !historyQuery.isLoading && !initialScrollDoneRef.current) {
      scrollToBottom("auto");
      initialScrollDoneRef.current = true;
    }
  }, [isOpen, activeTab, historyQuery.isLoading, scrollToBottom]);

  // Scroll ONCE only when the user sends a new message so user bubble + thinking indicator enter view
  useEffect(() => {
    if (isOpen && activeTab === "chat" && pendingTurnScrollRef.current && optimisticUserMsg) {
      scrollToBottom("smooth");
      pendingTurnScrollRef.current = false;
    }
  }, [isOpen, activeTab, optimisticUserMsg, scrollToBottom]);

  // Keep ↓ jump visibility accurate whenever content height expands without auto-scrolling
  useEffect(() => {
    if (isOpen && activeTab === "chat") {
      updateScrollStatus();
    }
  }, [isOpen, activeTab, messages.length, revealedLength, optimisticUserMsg, updateScrollStatus]);

  // Progressive smooth word-chunked reveal ONLY on newly arrived assistant replies
  const revealingTarget = useMemo(
    () =>
      revealingMsgId
        ? messages.find((m) => m.id === revealingMsgId && m.role === "assistant") ?? null
        : null,
    [revealingMsgId, messages]
  );
  const revealingContent = revealingTarget?.content ?? null;

  useEffect(() => {
    if (!revealingMsgId || revealingContent === null) return;
    const totalLen = revealingContent.length;
    if (totalLen === 0) {
      setRevealingMsgId(null);
      return;
    }

    const step = Math.max(8, Math.ceil(totalLen / 22));
    const timer = window.setInterval(() => {
      setRevealedLength((prev) => {
        if (prev + step >= totalLen) {
          window.clearInterval(timer);
          setRevealingMsgId(null);
          return totalLen;
        }
        const rawNext = prev + step;
        const nextSpace = revealingContent.indexOf(" ", rawNext);
        if (nextSpace !== -1 && nextSpace - rawNext <= 14) {
          return nextSpace + 1;
        }
        return rawNext;
      });
    }, 18);

    return () => window.clearInterval(timer);
  }, [revealingMsgId, revealingContent]);

  const sendChatText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setChatError(
        t("Vui lòng nhập nội dung tin nhắn cho Liod.", "Please enter a message for Liod.")
      );
      return;
    }
    setChatError(null);
    setThreadMenuOpen(false);
    setChatInput("");
    setOptimisticUserMsg(trimmed);
    pendingTurnScrollRef.current = true;
    try {
      const turn = await sendChatMutation.mutateAsync({
        message: trimmed,
        threadId: activeThreadId,
      });
      setRevealedLength(0);
      setRevealingMsgId(turn.assistant_message.id);
      setOptimisticUserMsg(null);
    } catch (err) {
      setOptimisticUserMsg(null);
      setChatInput((curr) => (curr ? curr : trimmed));
      setChatError(
        err instanceof Error
          ? err.message
          : t("Liod chưa thể phản hồi lúc này.", "Liod couldn't respond right now.")
      );
    }
  };

  const handleChatSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!sendChatMutation.isPending) {
      void sendChatText(chatInput);
    }
  };

  const handleChatKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!sendChatMutation.isPending) {
        void sendChatText(chatInput);
      }
    }
  };

  const submitQuickCapture = async () => {
    const trimmed = captureText.trim();
    if (!trimmed) {
      setCaptureValidationError(
        t(
          "Vui lòng nhập nội dung hoặc liên kết cần ghi nhận.",
          "Please enter a note, task, or URL to capture."
        )
      );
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

  const handleClearChat = async () => {
    setChatError(null);
    try {
      await clearChatMutation.mutateAsync(activeThreadId);
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : t("Không thể làm mới cuộc trò chuyện.", "Could not clear this conversation.")
      );
    }
  };

  const handleCreateThread = async () => {
    setChatError(null);
    try {
      const created = await createThreadMutation.mutateAsync(
        locale === "en" ? "New conversation" : "Cuộc trò chuyện mới"
      );
      setActiveThreadId(created.thread_id);
      setThreadMenuOpen(false);
      setOptimisticUserMsg(null);
      setRevealingMsgId(null);
      initialScrollDoneRef.current = false;
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : t("Không thể tạo cuộc trò chuyện mới.", "Could not create a new conversation.")
      );
    }
  };

  const handleSelectThread = (nextThreadId: string) => {
    setActiveThreadId(nextThreadId);
    setThreadMenuOpen(false);
    setChatError(null);
    setOptimisticUserMsg(null);
    setRevealingMsgId(null);
    initialScrollDoneRef.current = false;
  };

  const handleDeleteThread = async (targetThreadId: string) => {
    setChatError(null);
    setDeletingThreadId(targetThreadId);
    try {
      await deleteThreadMutation.mutateAsync(targetThreadId);
      if (activeThreadId === targetThreadId) {
        const remaining = threads.filter((item) => item.thread_id !== targetThreadId);
        setActiveThreadId(remaining[0]?.thread_id ?? "default");
        initialScrollDoneRef.current = false;
      }
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : t("Không thể xóa đoạn chat này.", "Could not delete this conversation.")
      );
    } finally {
      setDeletingThreadId((curr) => (curr === targetThreadId ? null : curr));
    }
  };

  return (
    <>
      {/* Unified Circular Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={
          isOpen
            ? t("Đóng trợ lý Liod", "Close Liod assistant")
            : t("Mở trợ lý Liod", "Open Liod assistant")
        }
        className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-forest-moss hover:bg-forest-deep text-sidebar-ink border-2 border-aged-stone shadow-lg flex items-center justify-center transition-transform hover:scale-[1.03] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-forest-moss"
      >
        {isOpen ? (
          <X className="w-6 h-6" aria-hidden="true" />
        ) : (
          <Shield className="w-6 h-6" aria-hidden="true" />
        )}

        {activeApprovals.length > 0 && (
          <span
            aria-label={t(
              `${activeApprovals.length} mục chờ duyệt`,
              `${activeApprovals.length} pending approvals`
            )}
            className="absolute -top-1.5 -right-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full border border-ochre-ink bg-ochre text-[12px] font-semibold text-white flex items-center justify-center shadow-sm tabular-nums"
          >
            {activeApprovals.length}
          </span>
        )}
      </button>

      {/* Rounded Floating Command Popup */}
      {isOpen && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label={t("Trợ lý Liod", "Liod Assistant")}
          data-popup-size={popupSize}
          className={`fixed bottom-24 right-6 z-40 rounded-2xl codex-card bg-ivory shadow-2xl flex flex-col overflow-hidden transition-[width,height] duration-200 ${
            popupSize === "medium"
              ? "w-[640px] max-w-[calc(100vw-2rem)] h-[720px] max-h-[calc(100vh-6rem)]"
              : "w-[440px] max-w-[calc(100vw-2rem)] h-[600px] max-h-[calc(100vh-8rem)]"
          }`}
        >
          {/* Compact Header + 3-Tab Switcher */}
          <header className="px-4 py-3 border-b border-aged-stone bg-parchment/65 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-forest-moss text-sidebar-ink shrink-0">
                  <Shield className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-serif text-[17px] leading-tight font-semibold text-iron-ink truncate">
                    {t("Liod · Trợ lý Corbenix", "Liod · Corbenix Assistant")}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {activeTab === "chat" && messages.length > 0 && (
                  <button
                    type="button"
                    disabled={clearChatMutation.isPending}
                    onClick={() => void handleClearChat()}
                    title={t("Xóa nội dung đoạn chat này", "Clear messages in this chat")}
                    aria-label={t("Cuộc trò chuyện mới", "Clear chat history")}
                    className="inline-flex items-center gap-1 rounded-lg border border-aged-stone bg-ivory hover:bg-parchment px-2 py-1 text-[12px] font-medium text-iron-ink cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t("Dọn", "Clear")}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setPopupSize((prev) => (prev === "small" ? "medium" : "small"))
                  }
                  title={
                    popupSize === "small"
                      ? t("Mở rộng (Vừa)", "Expand (Medium)")
                      : t("Thu gọn (Nhỏ)", "Compact (Small)")
                  }
                  aria-label={
                    popupSize === "small"
                      ? t("Mở rộng (Vừa)", "Expand (Medium)")
                      : t("Thu gọn (Nhỏ)", "Compact (Small)")
                  }
                  className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer"
                >
                  {popupSize === "small" ? (
                    <Maximize2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Minimize2 className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label={t("Thu gọn trợ lý Liod", "Close Liod assistant")}
                  className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              role="tablist"
              aria-label={t("Chức năng trợ lý Liod", "Liod Assistant tabs")}
              className="grid grid-cols-3 gap-1 rounded-xl border border-aged-stone bg-vellum/80 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "chat"}
                onClick={() => setActiveTab("chat")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
                  activeTab === "chat"
                    ? "bg-forest-moss text-sidebar-ink shadow-sm"
                    : "text-muted-stone hover:text-iron-ink"
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t("Chat Liod", "Liod Chat")}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "quick_capture"}
                onClick={() => setActiveTab("quick_capture")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
                  activeTab === "quick_capture"
                    ? "bg-plum text-white shadow-sm"
                    : "text-muted-stone hover:text-iron-ink"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t("Nhập nhanh", "Quick Capture")}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "approvals"}
                onClick={() => setActiveTab("approvals")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer tabular-nums ${
                  activeTab === "approvals"
                    ? "bg-ochre text-white shadow-sm"
                    : "text-muted-stone hover:text-iron-ink"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {t("Chờ duyệt", "Approvals")}
                  {activeApprovals.length > 0 ? ` (${activeApprovals.length})` : ""}
                </span>
              </button>
            </div>
          </header>

          {/* Tab 1: Chat Liod */}
          {activeTab === "chat" && (
            <div
              role="tabpanel"
              aria-label={t("Chat Liod", "Liod Chat")}
              className="flex-1 min-h-0 flex flex-col"
            >
              {/* Multi-Thread Switcher Bar */}
              <div className="relative border-b border-aged-stone/75 bg-vellum/75 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setThreadMenuOpen((prev) => !prev)}
                  aria-expanded={threadMenuOpen}
                  aria-label={t("Chọn đoạn trò chuyện", "Select conversation")}
                  className="min-w-0 flex-1 inline-flex items-center justify-between gap-1.5 rounded-lg border border-aged-stone bg-ivory hover:bg-parchment px-2.5 py-1.5 text-[12.5px] font-medium text-iron-ink transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <MessageSquare className="w-3.5 h-3.5 text-forest-ink shrink-0" aria-hidden="true" />
                    <span className="truncate">{activeThreadLabel}</span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-muted-stone shrink-0 transition-transform ${
                      threadMenuOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  disabled={createThreadMutation.isPending}
                  onClick={() => void handleCreateThread()}
                  className="inline-flex items-center gap-1 rounded-lg border border-aged-stone bg-ivory hover:bg-parchment px-2.5 py-1.5 text-[12.5px] font-medium text-forest-ink transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t("Mới", "New")}</span>
                </button>

                {threadMenuOpen && (
                  <div
                    role="region"
                    aria-label={t("Danh sách cuộc trò chuyện", "Conversations")}
                    className="absolute left-3 right-3 top-full mt-1 z-20 rounded-xl border-[1.5px] border-aged-stone bg-ivory shadow-xl p-2 space-y-2 max-h-64 overflow-y-auto"
                  >
                    <div className="px-2 pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-stone">
                      {t("Các cuộc trò chuyện", "Conversations")}
                    </div>
                    {threads.length === 0 ? (
                      <p className="px-2 py-2 text-[12.5px] text-muted-stone">
                        {t(
                          "Chưa có cuộc trò chuyện nào được lưu.",
                          "No saved conversations yet."
                        )}
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {threads.map((th) => {
                          const isActive = th.thread_id === activeThreadId;
                          const isDeleting = deletingThreadId === th.thread_id;
                          return (
                            <li
                              key={th.thread_id}
                              className={`flex items-center gap-1.5 rounded-lg border transition-colors ${
                                isActive
                                  ? "border-forest-moss/55 bg-parchment/90"
                                  : "border-transparent hover:bg-vellum"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleSelectThread(th.thread_id)}
                                className="min-w-0 flex-1 px-2.5 py-1.5 text-left cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[12.5px] font-medium text-iron-ink truncate">
                                    {th.title}
                                  </span>
                                  <span className="text-[11px] text-muted-stone tabular-nums shrink-0">
                                    {th.message_count}
                                  </span>
                                </div>
                                {th.last_message_preview && (
                                  <p className="text-[11.5px] text-muted-stone truncate">
                                    {th.last_message_preview}
                                  </p>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => void handleDeleteThread(th.thread_id)}
                                aria-label={t(
                                  `Xóa đoạn chat ${th.title}`,
                                  `Delete conversation ${th.title}`
                                )}
                                title={t("Xóa đoạn chat này", "Delete conversation")}
                                className="p-1.5 mr-1 rounded-md text-muted-stone hover:text-crimson-ink hover:bg-crimson-tint/70 cursor-pointer disabled:opacity-40 shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <p className="border-t border-aged-stone/70 px-2 pt-1.5 text-[11.5px] text-muted-stone">
                      {t(
                        "Trí nhớ dài hạn của Liod vẫn được giữ chung giữa các đoạn chat.",
                        "Liod's long-term memory is shared across all chats."
                      )}
                    </p>
                  </div>
                )}
              </div>

              <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                  ref={chatScrollRef}
                  onScroll={updateScrollStatus}
                  className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3"
                >
                  {historyQuery.isLoading && !optimisticUserMsg && (
                    <p className="text-sm text-muted-stone">
                      {t("Đang tải lịch sử trò chuyện...", "Loading chat history...")}
                    </p>
                  )}

                  {historyQuery.isError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
                    >
                      {historyQuery.error instanceof Error
                        ? historyQuery.error.message
                        : t(
                            "Không tải được lịch sử trò chuyện với Liod.",
                            "Could not load Liod chat history."
                          )}
                    </div>
                  )}

                  {!historyQuery.isLoading &&
                    !historyQuery.isError &&
                    messages.length === 0 &&
                    !optimisticUserMsg && (
                      <div className="rounded-xl border border-aged-stone bg-vellum/65 p-4 space-y-3">
                        <p className="text-sm text-iron-ink text-justify leading-relaxed">
                          {t(
                            "Chào bạn, Liod sẵn sàng hỗ trợ tra cứu việc, tài liệu hoặc tạo việc mới.",
                            "Hi there, Liod is ready to help you review tasks, search saved docs, or create new items."
                          )}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {starterPrompts.map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              disabled={sendChatMutation.isPending}
                              onClick={() => void sendChatText(prompt)}
                              className="rounded-full border border-aged-stone bg-white/90 hover:bg-parchment px-3 py-1 text-[12px] font-medium text-forest-ink transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                  {messages.map((msg) => {
                    const isUser = msg.role === "user";
                    const toolsExpanded = Boolean(expandedToolMsgIds[msg.id]);

                    if (isUser) {
                      return (
                        <div key={msg.id} className="flex justify-end">
                          <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-forest-moss px-3.5 py-2.5 text-sm text-sidebar-ink whitespace-pre-wrap leading-relaxed shadow-sm">
                            {msg.content}
                          </div>
                        </div>
                      );
                    }

                    const isRevealingThis = revealingMsgId === msg.id;
                    const displayContent = isRevealingThis
                      ? msg.content.slice(0, revealedLength)
                      : msg.content;
                    const inlineApprovals = collectInlineApprovals(
                      msg,
                      activeApprovalMap,
                      resolvedInlineSnapshots
                    );

                    return (
                      <div key={msg.id} className="flex justify-start">
                        <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-aged-stone bg-white/95 px-3.5 py-2.5 text-sm text-iron-ink space-y-2.5 shadow-sm">
                          <MarkdownLite text={displayContent} />

                          {!isRevealingThis && msg.tool_calls.length > 0 && (
                            <div className="space-y-1.5">
                              <button
                                type="button"
                                aria-expanded={toolsExpanded}
                                onClick={() =>
                                  setExpandedToolMsgIds((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1.5 rounded-full border border-aged-stone bg-vellum px-2.5 py-0.5 text-[12px] font-medium text-slate-ink hover:bg-parchment cursor-pointer tabular-nums"
                              >
                                <Wrench className="w-3 h-3" aria-hidden="true" />
                                <span>
                                  {t(
                                    `Đã dùng ${msg.tool_calls.length} công cụ`,
                                    `Used ${msg.tool_calls.length} tool${msg.tool_calls.length === 1 ? "" : "s"}`
                                  )}
                                </span>
                                {toolsExpanded ? (
                                  <ChevronUp className="w-3 h-3" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" aria-hidden="true" />
                                )}
                              </button>

                              {toolsExpanded && (
                                <ul className="space-y-1 rounded-xl border border-aged-stone/75 bg-vellum/75 p-2 text-[12px]">
                                  {msg.tool_calls.map((tc, idx) => (
                                    <li key={`${msg.id}-tc-${idx}`} className="space-y-0.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-semibold text-iron-ink">
                                          {tc.tool_name}
                                        </span>
                                        <span className="text-[11px] text-muted-stone">
                                          {tc.status}
                                        </span>
                                      </div>
                                      {tc.summary && (
                                        <p className="text-muted-stone leading-snug">
                                          {tc.summary}
                                        </p>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}

                          {!isRevealingThis && inlineApprovals.length > 0 && (
                            <ul className="space-y-2">
                              {inlineApprovals.map((ap) => {
                                const settledSnap = resolvedInlineSnapshots[ap.id];
                                const effectiveStatus =
                                  activeApprovalMap.get(ap.id)?.status ??
                                  settledSnap?.status ??
                                  ap.status;
                                const isResolving =
                                  effectiveStatus === "resolving" || resolvingApprovalId === ap.id;
                                const isPending =
                                  effectiveStatus === "pending" ||
                                  effectiveStatus === "resolving" ||
                                  isResolving;

                                const handleDecision = (decision: "approved" | "rejected") => {
                                  setResolvedInlineSnapshots((prev) => ({
                                    ...prev,
                                    [ap.id]: { ...ap, status: decision },
                                  }));
                                  onResolveApproval(ap.id, decision);
                                };

                                return (
                                  <li
                                    key={ap.id}
                                    className="rounded-xl border border-ochre/65 bg-ochre-tint/45 p-3 space-y-2"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[12px]">
                                      <span className="inline-flex rounded-md border border-ochre/45 bg-ivory px-2 py-0.5 font-medium text-ochre-ink">
                                        {formatApprovalActionType(ap.action_type, locale)}
                                      </span>
                                      <span className="text-muted-stone tabular-nums">
                                        {t("Hết hạn:", "Expires:")} {formatVnDateTime(ap.expires_at, locale)}
                                      </span>
                                    </div>

                                    <p className="text-[13px] font-medium text-iron-ink break-words leading-snug">
                                      {ap.summary_text}
                                    </p>

                                    {isPending ? (
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={isResolving}
                                          onClick={() => handleDecision("approved")}
                                          className="inline-flex items-center gap-1 rounded-lg bg-olive-ink hover:opacity-90 disabled:opacity-50 px-3 py-1 text-[12px] font-medium text-white cursor-pointer"
                                        >
                                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>
                                            {isResolving
                                              ? t("Đang xử lý...", "Processing...")
                                              : t("Duyệt", "Approve")}
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isResolving}
                                          onClick={() => handleDecision("rejected")}
                                          className="inline-flex items-center gap-1 rounded-lg border border-wax-crimson/50 bg-ivory hover:bg-crimson-tint disabled:opacity-50 px-3 py-1 text-[12px] font-medium text-crimson-ink cursor-pointer"
                                        >
                                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>{t("Từ chối", "Reject")}</span>
                                        </button>
                                      </div>
                                    ) : (
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium ${
                                          effectiveStatus === "approved"
                                            ? "bg-olive-tint text-olive-ink"
                                            : "bg-crimson-tint text-crimson-ink"
                                        }`}
                                      >
                                        {effectiveStatus === "approved"
                                          ? t("Đã duyệt", "Approved")
                                          : effectiveStatus === "rejected"
                                            ? t("Đã từ chối", "Rejected")
                                            : t("Đã hết hạn", "Expired")}
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}

                          {!isRevealingThis &&
                            inlineApprovals.length === 0 &&
                            msg.approval_ids.some((id) => activeApprovalMap.has(id)) && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => setActiveTab("approvals")}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-ochre/65 bg-ochre-tint hover:bg-ochre hover:text-white px-2.5 py-1 text-[12px] font-semibold text-ochre-ink transition-colors cursor-pointer"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{t("Xem mục Chờ duyệt", "View Approvals")}</span>
                                </button>
                              </div>
                            )}

                          {!isRevealingThis &&
                            (msg.provider || msg.model || msg.latency_ms > 0) && (
                              <p className="text-[11px] text-muted-stone tabular-nums">
                                {[msg.provider, msg.model].filter(Boolean).join(" / ")} ·{" "}
                                {msg.latency_ms} ms
                              </p>
                            )}
                        </div>
                      </div>
                    );
                  })}

                  {optimisticUserMsg && (
                    <div className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-forest-moss px-3.5 py-2.5 text-sm text-sidebar-ink whitespace-pre-wrap leading-relaxed shadow-sm">
                        {optimisticUserMsg}
                      </div>
                    </div>
                  )}

                  {sendChatMutation.isPending && (
                    <div className="flex justify-start">
                      <div
                        role="status"
                        className="inline-flex items-center gap-2.5 rounded-2xl rounded-bl-sm border border-aged-stone bg-white/95 px-3.5 py-2.5 text-sm text-iron-ink shadow-sm"
                      >
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-forest-moss/15 text-forest-ink animate-pulse shrink-0">
                          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                        <span className="flex items-center gap-1.5 text-[13px] text-muted-stone">
                          <span>
                            {t(
                              "Liod đang suy nghĩ và kiểm tra Corbenix...",
                              "Liod is thinking and checking Corbenix..."
                            )}
                          </span>
                          <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-forest-moss animate-bounce"
                              style={{ animationDelay: "0ms" }}
                            />
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-forest-moss animate-bounce"
                              style={{ animationDelay: "150ms" }}
                            />
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-forest-moss animate-bounce"
                              style={{ animationDelay: "300ms" }}
                            />
                          </span>
                        </span>
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {!isNearBottom && (
                  <button
                    type="button"
                    onClick={() => scrollToBottom("smooth")}
                    aria-label={t("Cuộn xuống tin nhắn mới nhất", "Scroll to latest messages")}
                    title={t("Cuộn xuống dưới", "Scroll down")}
                    className="absolute bottom-3 right-3 z-10 w-8 h-8 rounded-full border border-aged-stone bg-ivory/95 hover:bg-parchment text-forest-ink shadow-md flex items-center justify-center transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                  >
                    <ArrowDown className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <form
                onSubmit={handleChatSubmit}
                className="border-t border-aged-stone bg-parchment/45 p-3 space-y-2 shrink-0"
                noValidate
              >
                <VoiceListeningBanner
                  isListening={chatVoice.isListening}
                  interimTranscript={chatVoice.interimTranscript}
                  onStop={stopChatVoice}
                />

                {chatVoice.statusMessage && (
                  <p
                    role="status"
                    className="rounded-lg border border-aged-stone bg-white/80 px-2.5 py-1.5 text-[12px] text-iron-ink"
                  >
                    {chatVoice.statusMessage}
                  </p>
                )}

                {chatError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-wax-crimson/45 bg-crimson-tint px-2.5 py-1.5 text-[13px] text-crimson-ink"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{chatError}</span>
                  </div>
                )}

                <div className="flex items-end gap-1.5">
                  <label htmlFor="liod-chat-input" className="sr-only">
                    {t("Nhắn tin cho Liod", "Message Liod")}
                  </label>
                  <textarea
                    id="liod-chat-input"
                    rows={chatInput.includes("\n") || chatInput.length > 28 ? 2 : 1}
                    value={chatInput}
                    onChange={(e) => {
                      setChatInput(e.target.value);
                      if (chatError) setChatError(null);
                    }}
                    onKeyDown={handleChatKeyDown}
                    placeholder={t("Nhắn tin cho Liod...", "Message Liod...")}
                    className={`flex-1 min-w-0 rounded-xl border border-aged-stone bg-white/95 px-3 py-[10px] leading-5 text-sm text-iron-ink placeholder:text-muted-stone/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss resize-none ${
                      chatInput.includes("\n") || chatInput.length > 28
                        ? "min-h-[42px] max-h-28 overflow-y-auto"
                        : "h-[42px] overflow-hidden"
                    }`}
                  />

                  <VoiceMicButton
                    isListening={chatVoice.isListening}
                    onToggle={chatVoice.toggleListening}
                    ariaLabel={t("Giọng nói cho Chat Liod", "Voice input for Liod Chat")}
                    compact
                    className="w-[42px] h-[42px]"
                  />

                  <button
                    type="submit"
                    disabled={sendChatMutation.isPending}
                    aria-label={t("Gửi tin nhắn cho Liod", "Send message to Liod")}
                    className="inline-flex items-center justify-center gap-1.5 h-[42px] px-3.5 rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 text-sm font-medium text-sidebar-ink cursor-pointer shrink-0"
                  >
                    <ArcheryArrowIcon className="w-4 h-4 shrink-0" />
                    <span>{t("Gửi", "Send")}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Tab 2: Nhập nhanh */}
          {activeTab === "quick_capture" && (
            <div
              role="tabpanel"
              aria-label={t("Nhập nhanh", "Quick Capture")}
              className="flex-1 overflow-y-auto p-4 space-y-4"
            >
              <form onSubmit={handleCaptureSubmit} className="space-y-3" noValidate>
                <label htmlFor="bookmark-capture-textarea" className="sr-only">
                  {t(
                    "Nhập nhanh công việc, ghi chú hoặc đường dẫn",
                    "Quick capture task, note, or URL"
                  )}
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
                  placeholder={t(
                    "Nhập nhanh công việc, ghi chú hoặc đường dẫn cần lưu...",
                    "Capture a task, note, or link to sort..."
                  )}
                  className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/90 px-4 py-3 text-sm text-iron-ink placeholder:text-muted-stone/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss resize-y"
                />
                <p className="text-[12px] text-muted-stone">
                  {t(
                    "Nhấn Enter để AI tự xếp vào cột · Shift+Enter xuống dòng",
                    "Press Enter to organize with AI · Shift+Enter for new line"
                  )}
                </p>

                <VoiceListeningBanner
                  isListening={captureVoice.isListening}
                  interimTranscript={captureVoice.interimTranscript}
                  onStop={stopCaptureVoice}
                />

                {captureVoice.statusMessage && (
                  <p
                    role="status"
                    className="rounded-xl border border-aged-stone bg-parchment/70 px-3.5 py-2 text-[13px] text-iron-ink"
                  >
                    {captureVoice.statusMessage}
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
                  <VoiceMicButton
                    isListening={captureVoice.isListening}
                    onToggle={captureVoice.toggleListening}
                    idleIconClassName="text-plum-ink"
                    compact={false}
                  />

                  <button
                    type="submit"
                    disabled={isCapturingAi}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-plum hover:bg-plum-ink disabled:opacity-60 text-white px-4 py-2.5 text-sm font-medium shadow-codex transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {isCapturingAi
                        ? t("Đang tách việc...", "Organizing...")
                        : t("Tự sắp vào bảng (AI)", "Auto-sort to board (AI)")}
                    </span>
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
                    <span>{t("Xem tin nhắn gốc", "View raw capture")}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Chờ duyệt */}
          {activeTab === "approvals" && (
            <div
              role="tabpanel"
              aria-label={t("Chờ duyệt", "Approvals")}
              className="flex-1 overflow-y-auto p-4 space-y-3"
            >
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
                  {t("Không có đề xuất nào đang chờ duyệt.", "No pending approvals.")}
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
                            {formatApprovalActionType(approval.action_type, locale)}
                          </span>
                          <span className="text-muted-stone tabular-nums">
                            {t("Hết hạn:", "Expires:")} {formatVnDateTime(approval.expires_at, locale)}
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
                            <span>
                              {isResolving
                                ? t("Đang xử lý...", "Processing...")
                                : t("Duyệt", "Approve")}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isResolving}
                            onClick={() => onResolveApproval(approval.id, "rejected")}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-wax-crimson/50 bg-ivory hover:bg-crimson-tint disabled:opacity-50 px-3.5 py-1.5 text-sm font-medium text-crimson-ink cursor-pointer"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                            <span>{t("Từ chối", "Reject")}</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}
