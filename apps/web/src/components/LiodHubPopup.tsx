import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import {
  useAgentChatHistoryQuery,
  useClearAgentChatMutation,
  useSendAgentChatMutation,
} from "../api/hooks";
import { useVoiceDictation } from "../hooks/useVoiceDictation";
import type { InboxCaptureResponse, PendingApproval } from "../types/corbenix";
import { formatApprovalActionType, formatVnDateTime } from "../utils/format";

export type LiodHubTab = "chat" | "quick_capture" | "approvals";

const STARTER_PROMPTS: readonly string[] = [
  "Tổng quan việc hôm nay",
  "Tóm tắt tin AI mới nhất",
  "Tìm tài liệu liên quan Corbenix",
] as const;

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
  threadId = "default",
}: LiodHubPopupProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<LiodHubTab>("chat");

  // Chat Liod state
  const [chatInput, setChatInput] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [expandedToolMsgIds, setExpandedToolMsgIds] = useState<Record<string, boolean>>({});
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Quick Capture state
  const [captureText, setCaptureText] = useState("");
  const [captureValidationError, setCaptureValidationError] = useState<string | null>(null);

  const historyQuery = useAgentChatHistoryQuery(threadId, isOpen && activeTab === "chat");
  const sendChatMutation = useSendAgentChatMutation();
  const clearChatMutation = useClearAgentChatMutation();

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

  const messages = historyQuery.data?.messages ?? [];
  const { stopListening: stopChatVoice } = chatVoice;
  const { stopListening: stopCaptureVoice } = captureVoice;

  useEffect(() => {
    if (!isOpen || activeTab !== "chat") {
      stopChatVoice();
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

  useEffect(() => {
    if (isOpen && activeTab === "chat") {
      messagesEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
    }
  }, [isOpen, activeTab, messages.length, sendChatMutation.isPending]);

  const sendChatText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setChatError("Vui lòng nhập nội dung tin nhắn cho Liod.");
      return;
    }
    setChatError(null);
    setChatInput("");
    try {
      await sendChatMutation.mutateAsync({ message: trimmed, threadId });
    } catch (err) {
      setChatInput((curr) => (curr ? curr : trimmed));
      setChatError(
        err instanceof Error ? err.message : "Liod chưa thể phản hồi lúc này."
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

  const handleClearChat = async () => {
    setChatError(null);
    try {
      await clearChatMutation.mutateAsync(threadId);
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : "Không thể làm mới cuộc trò chuyện."
      );
    }
  };

  return (
    <>
      {/* Unified Circular Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={isOpen ? "Đóng trợ lý Liod" : "Mở trợ lý Liod"}
        className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-forest-moss hover:bg-forest-deep text-sidebar-ink border-2 border-aged-stone shadow-lg flex items-center justify-center transition-transform hover:scale-[1.03] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-forest-moss"
      >
        {isOpen ? (
          <X className="w-6 h-6" aria-hidden="true" />
        ) : (
          <Shield className="w-6 h-6" aria-hidden="true" />
        )}

        {activeApprovals.length > 0 && (
          <span
            aria-label={`${activeApprovals.length} mục chờ duyệt`}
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
          aria-label="Trợ lý Liod"
          className="fixed bottom-24 right-6 z-40 w-[440px] max-w-[calc(100vw-2rem)] h-[600px] max-h-[calc(100vh-8rem)] rounded-2xl codex-card bg-ivory shadow-2xl flex flex-col overflow-hidden"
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
                    Liod · Trợ lý Corbenix
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {activeTab === "chat" && messages.length > 0 && (
                  <button
                    type="button"
                    disabled={clearChatMutation.isPending}
                    onClick={() => void handleClearChat()}
                    title="Cuộc trò chuyện mới"
                    aria-label="Cuộc trò chuyện mới"
                    className="inline-flex items-center gap-1 rounded-lg border border-aged-stone bg-ivory hover:bg-parchment px-2 py-1 text-[12px] font-medium text-iron-ink cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Mới</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Thu gọn trợ lý Liod"
                  className="p-1.5 rounded-lg text-muted-stone hover:text-iron-ink hover:bg-aged-stone/40 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Chức năng trợ lý Liod"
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
                <span>Chat Liod</span>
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
                <span>Nhập nhanh</span>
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
                  Chờ duyệt{activeApprovals.length > 0 ? ` (${activeApprovals.length})` : ""}
                </span>
              </button>
            </div>
          </header>

          {/* Tab 1: Chat Liod */}
          {activeTab === "chat" && (
            <div role="tabpanel" aria-label="Chat Liod" className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
                {historyQuery.isLoading && (
                  <p className="text-sm text-muted-stone">Đang tải lịch sử trò chuyện...</p>
                )}

                {historyQuery.isError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
                  >
                    {historyQuery.error instanceof Error
                      ? historyQuery.error.message
                      : "Không tải được lịch sử trò chuyện với Liod."}
                  </div>
                )}

                {!historyQuery.isLoading && !historyQuery.isError && messages.length === 0 && (
                  <div className="rounded-xl border border-aged-stone bg-vellum/65 p-4 space-y-3">
                    <p className="text-sm text-iron-ink leading-relaxed">
                      Chào bạn, Liod sẵn sàng hỗ trợ tra cứu việc, tài liệu hoặc tạo việc mới.
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {STARTER_PROMPTS.map((prompt) => (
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

                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-aged-stone bg-white/95 px-3.5 py-2.5 text-sm text-iron-ink space-y-2 shadow-sm">
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>

                        {msg.tool_calls.length > 0 && (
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
                              <span>Đã dùng {msg.tool_calls.length} công cụ</span>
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

                        {msg.approval_ids.length > 0 && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setActiveTab("approvals")}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-ochre/65 bg-ochre-tint hover:bg-ochre hover:text-white px-2.5 py-1 text-[12px] font-semibold text-ochre-ink transition-colors cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Xem mục Chờ duyệt</span>
                            </button>
                          </div>
                        )}

                        {(msg.provider || msg.model || msg.latency_ms > 0) && (
                          <p className="text-[11px] text-muted-stone tabular-nums">
                            {[msg.provider, msg.model].filter(Boolean).join(" / ")} ·{" "}
                            {msg.latency_ms} ms
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}

                {sendChatMutation.isPending && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-aged-stone bg-white/90 px-3.5 py-2 text-sm text-muted-stone">
                      <Loader2 className="w-4 h-4 animate-spin text-forest-moss" aria-hidden="true" />
                      <span>Liod đang xử lý...</span>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={handleChatSubmit}
                className="border-t border-aged-stone bg-parchment/45 p-3 space-y-2 shrink-0"
                noValidate
              >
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
                    Nhắn tin cho Liod
                  </label>
                  <textarea
                    id="liod-chat-input"
                    rows={2}
                    value={chatInput}
                    onChange={(e) => {
                      setChatInput(e.target.value);
                      if (chatError) setChatError(null);
                    }}
                    onKeyDown={handleChatKeyDown}
                    placeholder="Nhắn cho Liod để hỏi việc, tìm tài liệu hoặc tạo việc..."
                    className="flex-1 min-w-0 rounded-xl border border-aged-stone bg-white/95 px-3 py-2 text-sm text-iron-ink placeholder:text-muted-stone/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss resize-none"
                  />

                  <button
                    type="button"
                    aria-pressed={chatVoice.isListening}
                    aria-label="Giọng nói cho Chat Liod"
                    title="Nhập bằng giọng nói"
                    onClick={chatVoice.toggleListening}
                    className={`p-2.5 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                      chatVoice.isListening
                        ? "border-wax-crimson bg-crimson-tint text-crimson-ink animate-pulse"
                        : "border-aged-stone bg-vellum hover:bg-parchment text-iron-ink"
                    }`}
                  >
                    {chatVoice.isListening ? (
                      <MicOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Mic className="w-4 h-4 text-forest-ink" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="submit"
                    disabled={sendChatMutation.isPending}
                    aria-label="Gửi tin nhắn cho Liod"
                    className="inline-flex items-center gap-1 rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-3 py-2.5 text-sm font-medium text-sidebar-ink cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>Gửi</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Tab 2: Nhập nhanh */}
          {activeTab === "quick_capture" && (
            <div
              role="tabpanel"
              aria-label="Nhập nhanh"
              className="flex-1 overflow-y-auto p-4 space-y-4"
            >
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
                  <button
                    type="button"
                    aria-pressed={captureVoice.isListening}
                    onClick={captureVoice.toggleListening}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer shrink-0 ${
                      captureVoice.isListening
                        ? "border-wax-crimson bg-crimson-tint text-crimson-ink animate-pulse"
                        : "border-aged-stone bg-vellum hover:bg-parchment text-iron-ink"
                    }`}
                  >
                    {captureVoice.isListening ? (
                      <MicOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Mic className="w-4 h-4 text-plum-ink" aria-hidden="true" />
                    )}
                    <span>{captureVoice.isListening ? "Đang nghe..." : "Giọng nói"}</span>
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
            </div>
          )}

          {/* Tab 3: Chờ duyệt */}
          {activeTab === "approvals" && (
            <div
              role="tabpanel"
              aria-label="Chờ duyệt"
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
            </div>
          )}
        </section>
      )}
    </>
  );
}
