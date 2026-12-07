import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type {
  AgentChatHistoryResponse,
  AgentChatMessage,
  AgentChatTurnResponse,
  AgentConfigResponse,
  ChatInlineApproval,
  DashboardResponse,
  PendingApproval,
  TaskWithContext,
  TrashedTaskItem,
  UserMemoryItem,
} from "../types/corbenix";

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderApp() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <App />
    </QueryClientProvider>
  );
}

function createSampleConfig(): AgentConfigResponse {
  return {
    primary_provider: "gemini",
    primary_model: "gemini-4-hydrogen",
    primary_base_url: null,
    primary_api_key_masked: "AIza••••9xQ",
    has_primary_api_key: true,
    backup_providers: [],
    stt_provider: "groq",
    stt_model: "whisper-large-v3",
    stt_api_key_masked: "gsk_••••12a",
    has_stt_api_key: true,
    embedding_provider: "gemini",
    embedding_model: "gemini-embedding-001",
    temperature: 0.2,
    timeout_seconds: 25,
    max_retries: 1,
    response_style: "concise",
    language: "vi",
    require_hitl_for_mutations: true,
    auto_extract_brain_dump: true,
    auto_generate_first_step: true,
    overload_threshold: 3,
    stale_days_threshold: 5,
    morning_briefing_time: "08:00",
    evening_wrapup_time: "21:30",
    monthly_budget_usd: 5.0,
    custom_instructions: "",
    telegram_enabled: false,
    telegram_bot_token_masked: null,
    has_telegram_bot_token: false,
    telegram_chat_id: null,
    tool_integrations: [],
    updated_at: "2026-12-06T18:00:00Z",
  };
}

function createMinimalTask(id: string, title: string): TaskWithContext {
  return {
    id,
    raw_inbox_id: null,
    title,
    description: "Chi tiết công việc",
    life_area: "work",
    status: "open",
    due_at: "2026-12-08T09:00:00Z",
    is_important: false,
    tier1_pinned_at: null,
    inbox_unreviewed: false,
    first_step: null,
    last_touched_at: "2026-12-06T18:00:00Z",
    completed_at: null,
    created_at: "2026-12-06T17:00:00Z",
    updated_at: "2026-12-06T18:00:00Z",
    context_pack: [],
  };
}

describe("Contract v3.2 — Smooth Liod Popup, Inline HITL, Long-Term Memory & Embedding Chip (T-023 + T-025)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  });

  it("supports optimistic user + thinking pulse, progressive Markdown reveal, Small/Medium resize, smart ↓ jump, inline HITL approve, voice & clear chat", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    let tasks: TaskWithContext[] = [createMinimalTask("t-1", "Chuẩn bị slide bảo vệ Phase 3")];
    let pendingApprovals: PendingApproval[] = [];
    let chatMessages: AgentChatMessage[] = [];
    let dashboardCalls = 0;
    const sentMessages: string[] = [];
    const resolveCalls: Array<{ id: string; decision: string }> = [];
    let clearCount = 0;
    let firstTurnInFlight = false;
    let releaseFirstTurn = () => {};

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          dashboardCalls += 1;
          const dash: DashboardResponse = {
            watchdog: { mode: "phase2_standby", sessions: [] },
            tier1: tasks.slice(0, 1),
            tier1_overflow_count: 0,
            alerts: {
              overload_days: [],
              stale_tasks: [],
              completed_today: 0,
              open_total: tasks.length,
            },
            tier2: {
              work: { count: 0, items: [] },
              study: { count: 0, items: [] },
              personal_project: { count: 0, items: [] },
              life: { count: 0, items: [] },
            },
            pending_approvals: pendingApprovals,
          };
          return jsonResponse(dash);
        }
        if (url.includes("/api/v1/tasks")) {
          return jsonResponse(tasks);
        }
        if (url.includes("/api/v1/approvals/") && url.endsWith("/resolve") && method === "POST") {
          const id = url.split("/api/v1/approvals/")[1].split("/resolve")[0];
          const payload = JSON.parse(String(init?.body)) as { decision: "approved" | "rejected" };
          resolveCalls.push({ id, decision: payload.decision });
          const resolvedItem = pendingApprovals.find((a) => a.id === id);
          pendingApprovals = pendingApprovals.filter((a) => a.id !== id);
          return jsonResponse({
            ...(resolvedItem ?? {
              id,
              thread_id: "default",
              action_type: "reschedule_task",
              target_task_id: "t-1",
              proposed_payload: {},
              summary_text: "Đề xuất dời hạn slide bảo vệ Phase 3 sang 09/12.",
              expires_at: "2026-12-07T09:00:00Z",
              created_at: "2026-12-06T18:30:00Z",
            }),
            status: payload.decision,
            resolved_via: "web",
            resolved_at: "2026-12-07T05:30:00Z",
          });
        }
        if (url.includes("/api/v1/agent-chat/history") && method === "GET") {
          const activeIds = new Set(pendingApprovals.map((a) => a.id));
          const hist: AgentChatHistoryResponse = {
            thread_id: "default",
            messages: chatMessages.map((m) => ({
              ...m,
              pending_approvals: (m.pending_approvals ?? []).filter((ap) =>
                activeIds.has(ap.id)
              ),
            })),
          };
          return jsonResponse(hist);
        }
        if (url.endsWith("/api/v1/agent-chat/messages") && method === "POST") {
          const body = JSON.parse(String(init?.body)) as { message: string; thread_id: string };
          sentMessages.push(body.message);
          const turnIdx = sentMessages.length;

          if (turnIdx === 1) {
            firstTurnInFlight = true;
            await new Promise<void>((resolve) => {
              releaseFirstTurn = resolve;
            });
          }

          const userMsg: AgentChatMessage = {
            id: `u-${turnIdx}`,
            thread_id: body.thread_id,
            role: "user",
            content: body.message,
            tool_calls: [],
            approval_ids: [],
            provider: null,
            model: null,
            latency_ms: 0,
            created_at: "2026-12-06T18:30:00Z",
          };

          let inlineApprovals: ChatInlineApproval[] = [];
          if (turnIdx === 1) {
            tasks = [
              ...tasks,
              createMinimalTask("t-2", "Kiểm thử tích hợp Liod agent"),
            ];
            const app: PendingApproval = {
              id: "app-liod-1",
              thread_id: "default",
              action_type: "reschedule_task",
              target_task_id: "t-1",
              proposed_payload: { due_at: "2026-12-09T10:00:00Z" },
              summary_text: "Đề xuất dời hạn slide bảo vệ Phase 3 sang 09/12.",
              status: "pending",
              expires_at: "2026-12-07T09:00:00Z",
              resolved_at: null,
              resolved_via: null,
              created_at: "2026-12-06T18:30:00Z",
            };
            pendingApprovals = [app];
            inlineApprovals = [
              {
                id: app.id,
                action_type: app.action_type,
                summary_text: app.summary_text,
                status: "pending",
                expires_at: app.expires_at,
              },
            ];
          }

          const assistantMsg: AgentChatMessage = {
            id: `a-${turnIdx}`,
            thread_id: body.thread_id,
            role: "assistant",
            content:
              turnIdx === 1
                ? "Liod đã kiểm tra tổng quan **bảng việc hôm nay**:\n- Chuẩn bị slide bảo vệ Phase 3\n- Kiểm thử tích hợp Liod agent"
                : "Liod đã ghi nhận yêu cầu tiếp theo của bạn.",
            tool_calls: [
              {
                tool_name: "get_workspace_overview",
                arguments: {},
                summary: "1 việc mở, 1 cảnh báo",
                status: "ok",
              },
              {
                tool_name: "propose_task_mutation",
                arguments: { action_type: "reschedule_task" },
                summary: "Tạo đề xuất chờ duyệt",
                status: "pending_approval",
              },
            ],
            approval_ids: turnIdx === 1 ? ["app-liod-1"] : [],
            pending_approvals: inlineApprovals,
            provider: "gemini",
            model: "gemini-4-hydrogen",
            latency_ms: 320,
            created_at: "2026-12-06T18:30:01Z",
          };

          chatMessages = [...chatMessages, userMsg, assistantMsg];
          const resp: AgentChatTurnResponse = {
            thread_id: body.thread_id,
            user_message: userMsg,
            assistant_message: assistantMsg,
            board_mutated: turnIdx === 1,
            approval_created: turnIdx === 1,
            pending_approvals: inlineApprovals,
          };
          return jsonResponse(resp);
        }
        if (url.includes("/api/v1/agent-chat/history") && method === "DELETE") {
          clearCount += 1;
          chatMessages = [];
          return jsonResponse({ cleared: true, thread_id: "default" });
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    expect(await screen.findByText(/Chuẩn bị slide bảo vệ Phase 3/i)).toBeInTheDocument();
    const initialDashCalls = dashboardCalls;

    // Personal Work Sanctuary subtitle under Corbenix & no portfolio link on logged-in sidebar
    expect(screen.getAllByText(/^Personal Work Sanctuary$/i).length).toBeGreaterThan(0);
    expect(
      screen.queryByText(/Digital Sanctuary|Personal Command Hub|han-labs\.github\.io/i)
    ).not.toBeInTheDocument();

    // Circular bottom-right Liod button opens 3-tab popup defaulted to Chat Liod & Small size
    fireEvent.click(screen.getByRole("button", { name: /^Mở trợ lý Liod$/i }));
    const popup = await screen.findByRole("dialog", { name: /^Trợ lý Liod$/i });
    expect(popup).toHaveAttribute("data-popup-size", "small");

    // Toggle Small <-> Medium size cleanly
    fireEvent.click(within(popup).getByRole("button", { name: /^Mở rộng \(Vừa\)$/i }));
    expect(popup).toHaveAttribute("data-popup-size", "medium");
    fireEvent.click(within(popup).getByRole("button", { name: /^Thu gọn \(Nhỏ\)$/i }));
    expect(popup).toHaveAttribute("data-popup-size", "small");

    expect(
      await within(popup).findByText(/Chào bạn, Liod sẵn sàng hỗ trợ tra cứu việc/i)
    ).toBeInTheDocument();

    // Starter chip immediately shows optimistic user bubble + animated Liod thinking pulse while pending
    fireEvent.click(
      within(popup).getByRole("button", { name: /Tổng quan & xếp ưu tiên hôm nay/i })
    );
    expect(
      within(popup).getByText("Tổng quan & xếp ưu tiên hôm nay")
    ).toBeInTheDocument();
    expect(
      within(popup).getByText(/Liod đang suy nghĩ và kiểm tra Corbenix/i)
    ).toBeInTheDocument();

    // Release delayed response -> progressive Markdown reveal finishes without raw '**'
    await waitFor(() => {
      expect(firstTurnInFlight).toBe(true);
    });
    releaseFirstTurn();
    expect(
      await within(popup).findByText(/Liod đã kiểm tra tổng quan/i, {}, { timeout: 2000 })
    ).toBeInTheDocument();
    const boldEl = await within(popup).findByText("bảng việc hôm nay", {}, { timeout: 2000 });
    expect(boldEl.tagName.toLowerCase()).toBe("strong");
    expect(popup.textContent).not.toContain("**bảng việc hôm nay**");

    await waitFor(() => {
      expect(dashboardCalls).toBeGreaterThan(initialDashCalls);
      expect(screen.getByText(/Kiểm thử tích hợp Liod agent/i)).toBeInTheDocument();
    });

    // Floating ↓ jump button appears ONLY when scrolled up above bottom threshold
    const chatTabPanel = within(popup).getByRole("tabpanel", { name: /^Chat Liod$/i });
    const scrollBox = chatTabPanel.querySelector(".overflow-y-auto") as HTMLElement;
    expect(within(popup).queryByRole("button", { name: /Cuộn xuống tin nhắn mới nhất/i })).toBeNull();
    const scrollToSpy = vi.fn();
    scrollBox.scrollTo = scrollToSpy;
    Object.defineProperty(scrollBox, "scrollHeight", { configurable: true, value: 920 });
    Object.defineProperty(scrollBox, "clientHeight", { configurable: true, value: 300 });
    Object.defineProperty(scrollBox, "scrollTop", { configurable: true, value: 80 });
    fireEvent.scroll(scrollBox);
    const jumpBtn = await within(popup).findByRole("button", {
      name: /Cuộn xuống tin nhắn mới nhất/i,
    });
    fireEvent.click(jumpBtn);
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 920, behavior: "smooth" });

    // Expand tool calls pill ("Đã dùng 2 công cụ") after progressive reveal finishes
    const toolToggleBtn = await within(popup).findByRole(
      "button",
      { name: /Đã dùng 2 công cụ/i },
      { timeout: 2000 }
    );
    fireEvent.click(toolToggleBtn);
    expect(within(popup).getByText("get_workspace_overview")).toBeInTheDocument();
    expect(within(popup).getByText("propose_task_mutation")).toBeInTheDocument();

    // Inline HITL Duyệt / Từ chối directly inside chat bubble
    expect(
      within(popup).getByText(/Đề xuất dời hạn slide bảo vệ Phase 3 sang 09\/12/i)
    ).toBeInTheDocument();
    fireEvent.click(within(popup).getByRole("button", { name: /^Duyệt$/i }));
    await waitFor(() => {
      expect(resolveCalls).toEqual([{ id: "app-liod-1", decision: "approved" }]);
    });
    expect(await within(popup).findByText(/^Đã duyệt$/i)).toBeInTheDocument();

    // Test Voice dictation + Enter submit
    class MockSpeechRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult: ((ev: { results: { length: number; 0: { length: number; isFinal: boolean; 0: { transcript: string } } } }) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        this.onresult?.({
          results: {
            length: 1,
            0: { length: 1, isFinal: true, 0: { transcript: "Tạo việc mới" } },
          },
        });
        this.onend?.();
      }
      stop() {
        this.onend?.();
      }
    }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      MockSpeechRecognition;

    fireEvent.click(within(popup).getByRole("button", { name: /Giọng nói cho Chat Liod/i }));
    const chatBox = within(popup).getByLabelText(/Nhắn tin cho Liod/i) as HTMLTextAreaElement;
    expect(chatBox.value).toBe("Tạo việc mới");
    fireEvent.keyDown(chatBox, { key: "Enter", shiftKey: false });
    await waitFor(() => {
      expect(sentMessages).toEqual(["Tổng quan & xếp ưu tiên hôm nay", "Tạo việc mới"]);
    });

    // Switch tab to Chờ duyệt & verify empty after inline approve
    fireEvent.click(within(popup).getByRole("tab", { name: /^Chờ duyệt$/i }));
    expect(
      await within(popup).findByText(/Không có đề xuất nào đang chờ duyệt/i)
    ).toBeInTheDocument();
    fireEvent.click(within(popup).getByRole("tab", { name: /^Chat Liod$/i }));

    // Clear chat ("Cuộc trò chuyện mới")
    fireEvent.click(within(popup).getByRole("button", { name: /Cuộc trò chuyện mới/i }));
    await waitFor(() => {
      expect(clearCount).toBe(1);
    });
    expect(
      await within(popup).findByText(/Chào bạn, Liod sẵn sàng hỗ trợ tra cứu việc/i)
    ).toBeInTheDocument();

    expect(container.querySelector(".font-mono")).toBeNull();
  });

  it("shows Embedding preset chip, manages Trí nhớ dài hạn của Liod, and tests STT & Embedding without duplicate ms", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const sampleConfig = { ...createSampleConfig(), embedding_provider: "stub" as const, embedding_model: "stub-hash-768" };
    const testPayloads: Array<Record<string, unknown>> = [];
    let memories: UserMemoryItem[] = [
      {
        id: "mem-1",
        category: "project",
        memory_key: "project:pose",
        content: "Đang làm đồ án tiểu luận POSE",
        source: "web_chat",
        confidence: 0.92,
        updated_at: "2026-12-07T05:00:00Z",
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse({
            watchdog: { mode: "phase2_standby", sessions: [] },
            tier1: [],
            tier1_overflow_count: 0,
            alerts: { overload_days: [], stale_tasks: [], completed_today: 0, open_total: 0 },
            tier2: {
              work: { count: 0, items: [] },
              study: { count: 0, items: [] },
              personal_project: { count: 0, items: [] },
              life: { count: 0, items: [] },
            },
            pending_approvals: [],
          });
        }
        if (url.includes("/api/v1/tasks")) {
          return jsonResponse([]);
        }
        if (url.endsWith("/api/v1/agent-config")) {
          return jsonResponse(sampleConfig);
        }
        if (url.endsWith("/api/v1/agent-config/test-connection") && method === "POST") {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
          testPayloads.push(body);
          if (body.slot === "stt") {
            return jsonResponse({
              ok: true,
              provider: "groq",
              model: "whisper-large-v3",
              latency_ms: 420,
              message: "Kết nối STT groq thành công trong 420 ms.",
            });
          }
          if (body.slot === "embedding") {
            return jsonResponse({
              ok: true,
              provider: "gemini",
              model: "gemini-embedding-001",
              latency_ms: 315,
              message: "Kết nối Embedding gemini (gemini-embedding-001) thành công (768 chiều).",
            });
          }
        }
        if (url.endsWith("/api/v1/agent-chat/memories") && method === "GET") {
          return jsonResponse(memories);
        }
        if (url.endsWith("/api/v1/agent-chat/memories") && method === "POST") {
          const body = JSON.parse(String(init?.body)) as { category: UserMemoryItem["category"]; content: string };
          const created: UserMemoryItem = {
            id: `mem-${memories.length + 1}`,
            category: body.category,
            memory_key: `manual:${memories.length + 1}`,
            content: body.content,
            source: "manual",
            confidence: 1.0,
            updated_at: "2026-12-07T05:10:00Z",
          };
          memories = [created, ...memories];
          return jsonResponse(created, 201);
        }
        if (url.includes("/api/v1/agent-chat/memories/") && method === "DELETE") {
          const memId = url.split("/api/v1/agent-chat/memories/")[1];
          memories = memories.filter((m) => m.id !== memId);
          return jsonResponse({ deleted: true, id: memId });
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    const nav = await screen.findByRole("navigation", { name: /Điều hướng chính/i });
    fireEvent.click(within(nav).getByRole("button", { name: /^AI Agent/i }));

    // Modern Gemini + OpenRouter presets
    expect(await screen.findByRole("button", { name: "gemini-4-hydrogen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "gemini-3.5-flash-lite" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "gemini-2.5-flash" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Nhà cung cấp$/i), {
      target: { value: "openrouter" },
    });
    expect(screen.getByRole("button", { name: "openrouter/free" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Nhà cung cấp$/i), {
      target: { value: "gemini" },
    });

    // Expand STT & Embedding section, click gemini-embedding-001 preset chip
    fireEvent.click(screen.getByRole("button", { name: /Giọng nói \(STT\) & Tìm kiếm ngữ nghĩa/i }));
    const embedInput = screen.getByLabelText(/Mô hình Embedding/i) as HTMLInputElement;
    expect(embedInput.value).toBe("stub-hash-768");
    fireEvent.click(screen.getByRole("button", { name: "gemini-embedding-001" }));
    expect(embedInput.value).toBe("gemini-embedding-001");
    expect((screen.getByLabelText(/Tìm kiếm ngữ nghĩa \(Embedding\)/i) as HTMLSelectElement).value).toBe("gemini");

    // Click Kiểm tra STT & Kiểm tra Embedding -> zero duplicate (X ms)
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra STT/i }));
    const sttBadge = await screen.findByText(/Kết nối STT groq thành công trong 420 ms\./i);
    expect(sttBadge.textContent).not.toMatch(/420 ms.*420 ms/);

    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra Embedding/i }));
    expect(
      await screen.findByText(/Kết nối Embedding gemini \(gemini-embedding-001\) thành công \(768 chiều\)\. \(315 ms\)/i)
    ).toBeInTheDocument();

    expect(testPayloads).toEqual([
      {
        provider: "groq",
        model: "whisper-large-v3",
        api_key: null,
        slot: "stt",
      },
      {
        provider: "gemini",
        model: "gemini-embedding-001",
        api_key: null,
        slot: "embedding",
      },
    ]);

    // Switch to Hành vi & Lịch -> expand Trí nhớ dài hạn của Liod -> add & delete memory
    fireEvent.click(screen.getByRole("tab", { name: /^Hành vi & Lịch$/i }));
    const memToggle = await screen.findByRole("button", { name: /Trí nhớ dài hạn của Liod/i });
    fireEvent.click(memToggle);

    expect(await screen.findByText(/Đang làm đồ án tiểu luận POSE/i)).toBeInTheDocument();

    const memInput = screen.getByLabelText(/Thêm ghi nhớ cho Liod/i);
    fireEvent.change(memInput, { target: { value: "Ưu tiên báo cáo ngắn gọn" } });
    fireEvent.change(screen.getByLabelText(/Phân loại ghi nhớ/i), {
      target: { value: "priority_rule" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Thêm$/i }));

    expect(await screen.findByText("Ưu tiên báo cáo ngắn gọn")).toBeInTheDocument();
    expect(screen.getAllByText(/^Quy tắc ưu tiên$/i).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(
      screen.getByRole("button", { name: "Xóa ghi nhớ Ưu tiên báo cáo ngắn gọn" })
    );
    await waitFor(() => {
      expect(screen.queryByText("Ưu tiên báo cáo ngắn gọn")).not.toBeInTheDocument();
    });

    expect(container.querySelector(".font-mono")).toBeNull();
  });

  it("shows expressive voice wave + interim transcript in Chat Liod and Nhập nhanh, and refreshes BoardView non-intrusively via icon-only button (T-026)", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    let tasks: TaskWithContext[] = [createMinimalTask("t-1", "Việc ban đầu trên bảng")];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse({
            watchdog: { mode: "phase2_standby", sessions: [] },
            tier1: tasks.slice(0, 1),
            tier1_overflow_count: 0,
            alerts: {
              overload_days: [],
              stale_tasks: [],
              completed_today: 0,
              open_total: tasks.length,
            },
            tier2: {
              work: { count: 0, items: [] },
              study: { count: 0, items: [] },
              personal_project: { count: 0, items: [] },
              life: { count: 0, items: [] },
            },
            pending_approvals: [],
          });
        }
        if (url.includes("/api/v1/tasks")) {
          return jsonResponse(tasks);
        }
        if (url.includes("/api/v1/agent-chat/history")) {
          return jsonResponse({ thread_id: "default", messages: [] });
        }
        return jsonResponse({}, 404);
      })
    );

    const activeRecognitions: Array<{
      emitResult: (isFinal: boolean, transcript: string) => void;
    }> = [];

    class InteractiveSpeechRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult:
        | ((ev: {
            resultIndex?: number;
            results: {
              length: number;
              [idx: number]: { length: number; isFinal: boolean; 0: { transcript: string } };
            };
          }) => void)
        | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;

      start() {
        activeRecognitions.push({
          emitResult: (isFinal, transcript) => {
            this.onresult?.({
              resultIndex: 0,
              results: {
                length: 1,
                0: { length: 1, isFinal, 0: { transcript } },
              },
            });
          },
        });
      }

      stop() {
        this.onend?.();
      }
    }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      InteractiveSpeechRecognition;

    const { container } = renderApp();
    expect(await screen.findByText(/Việc ban đầu trên bảng/i)).toBeInTheDocument();

    // Verify icon-only board refresh button (zero text inside button) & non-intrusive sync
    const refreshBtn = screen.getByRole("button", { name: /^Làm mới bảng việc$/i });
    expect(refreshBtn.textContent?.trim()).toBe("");

    fireEvent.click(screen.getByRole("button", { name: /^Mở trợ lý Liod$/i }));
    const popup = await screen.findByRole("dialog", { name: /^Trợ lý Liod$/i });

    // User types draft in Chat Liod, then board refreshes cleanly without closing popup or clearing draft
    const chatBox = within(popup).getByLabelText(/Nhắn tin cho Liod/i) as HTMLTextAreaElement;
    fireEvent.change(chatBox, { target: { value: "Bản nháp đang gõ dở" } });

    tasks = [
      ...tasks,
      createMinimalTask("t-tg", "Việc đồng bộ từ Telegram"),
    ];
    fireEvent.click(refreshBtn);
    expect(await screen.findByText(/Việc đồng bộ từ Telegram/i)).toBeInTheDocument();
    expect(popup).toBeVisible();
    expect(chatBox.value).toBe("Bản nháp đang gõ dở");

    // Chat Liod voice recording: pulsing ring + 3-bar equalizer + live interim transcript + 1-click stop
    fireEvent.click(within(popup).getByRole("button", { name: /Giọng nói cho Chat Liod/i }));
    expect(within(popup).getByText(/Đang lắng nghe\.\.\./i)).toBeInTheDocument();
    expect(popup.querySelectorAll(".voice-wave-bar").length).toBeGreaterThanOrEqual(6);
    expect(popup.querySelector(".animate-ping")).not.toBeNull();

    act(() => {
      activeRecognitions[0].emitResult(false, "Nhắc tôi họp nhóm");
    });
    expect(await within(popup).findByText(/Nhắc tôi họp nhóm/i)).toBeInTheDocument();

    act(() => {
      activeRecognitions[0].emitResult(true, "lúc 15 giờ chiều");
    });
    expect(chatBox.value).toContain("Bản nháp đang gõ dở lúc 15 giờ chiều");

    fireEvent.click(within(popup).getByRole("button", { name: /^Dừng thu âm$/i }));
    await waitFor(() => {
      expect(within(popup).queryByText(/Đang lắng nghe\.\.\./i)).toBeNull();
    });

    // Nhập nhanh voice recording: verify identical expressive wave + interim transcript + stop
    fireEvent.click(within(popup).getByRole("tab", { name: /^Nhập nhanh$/i }));
    const captureVoiceBtn = within(popup).getByRole("button", { name: /^Giọng nói$/i });
    fireEvent.click(captureVoiceBtn);

    expect(within(popup).getByText(/Đang lắng nghe\.\.\./i)).toBeInTheDocument();
    expect(popup.querySelectorAll(".voice-wave-bar").length).toBeGreaterThanOrEqual(6);
    expect(popup.querySelector(".animate-ping")).not.toBeNull();

    act(() => {
      activeRecognitions[1].emitResult(false, "Đang đọc ghi chú nhanh");
    });
    expect(await within(popup).findByText(/Đang đọc ghi chú nhanh/i)).toBeInTheDocument();

    fireEvent.click(within(popup).getByRole("button", { name: /^Dừng thu âm$/i }));
    expect(container.querySelector(".font-mono")).toBeNull();
  });

  it("supports Done quick-archive tick, 7-day TrashModal restore/permanent-delete, and Trí nhớ consolidation (T-028)", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const openTask = createMinimalTask("t-open", "Việc cần xóa tạm");
    const doneTask: TaskWithContext = {
      ...createMinimalTask("t-done", "Việc đã hoàn tất"),
      status: "done",
      completed_at: "2026-12-07T06:00:00Z",
    };

    let activeTasks: TaskWithContext[] = [openTask, doneTask];
    let trashedTasks: TrashedTaskItem[] = [];
    const patchPayloads: Array<{ id: string; body: Record<string, unknown> }> = [];
    const deleteUrls: string[] = [];
    let consolidateCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse({
            watchdog: { mode: "phase2_standby", sessions: [] },
            tier1: activeTasks.filter((t) => t.status === "open").slice(0, 1),
            tier1_overflow_count: 0,
            alerts: {
              overload_days: [],
              stale_tasks: [],
              completed_today: activeTasks.filter((t) => t.status === "done").length,
              open_total: activeTasks.filter((t) => t.status === "open").length,
            },
            tier2: {
              work: { count: 0, items: [] },
              study: { count: 0, items: [] },
              personal_project: { count: 0, items: [] },
              life: { count: 0, items: [] },
            },
            pending_approvals: [],
          });
        }
        if (url.endsWith("/api/v1/tasks/trash") && method === "GET") {
          return jsonResponse({ retention_days: 7, items: trashedTasks });
        }
        if (url.includes("/api/v1/tasks/") && url.endsWith("/restore") && method === "POST") {
          const id = url.split("/api/v1/tasks/")[1].split("/restore")[0];
          const item = trashedTasks.find((t) => t.id === id);
          trashedTasks = trashedTasks.filter((t) => t.id !== id);
          const restored = createMinimalTask(id, item?.title ?? "Restored");
          activeTasks = [...activeTasks, restored];
          return jsonResponse(restored);
        }
        if (url.includes("/api/v1/tasks/") && method === "PATCH") {
          const id = url.split("/api/v1/tasks/")[1];
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
          patchPayloads.push({ id, body });
          activeTasks = activeTasks.map((t) =>
            t.id === id ? { ...t, ...(body as Partial<TaskWithContext>) } : t
          );
          const updated = activeTasks.find((t) => t.id === id);
          return jsonResponse(updated);
        }
        if (url.includes("/api/v1/tasks/") && method === "DELETE") {
          deleteUrls.push(url);
          const pathPart = url.split("/api/v1/tasks/")[1];
          const id = pathPart.split("?")[0];
          if (url.includes("permanent=true")) {
            trashedTasks = trashedTasks.filter((t) => t.id !== id);
          } else {
            const removed = activeTasks.find((t) => t.id === id);
            activeTasks = activeTasks.filter((t) => t.id !== id);
            if (removed) {
              trashedTasks = [
                ...trashedTasks,
                {
                  id: removed.id,
                  title: removed.title,
                  life_area: removed.life_area,
                  status: removed.status,
                  due_at: removed.due_at,
                  deleted_at: "2026-12-07T07:20:00Z",
                  purge_at: "2026-12-14T07:20:00Z",
                },
              ];
            }
          }
          return new Response(null, { status: 204 });
        }
        if (url.includes("/api/v1/tasks/") && method === "GET") {
          const id = url.split("/api/v1/tasks/")[1];
          const found = activeTasks.find((t) => t.id === id);
          return found ? jsonResponse(found) : jsonResponse({}, 404);
        }
        if (url.endsWith("/api/v1/tasks") && method === "GET") {
          return jsonResponse(activeTasks.filter((t) => t.status !== "archived"));
        }
        if (url.endsWith("/api/v1/agent-config")) {
          return jsonResponse(createSampleConfig());
        }
        if (url.endsWith("/api/v1/agent-chat/memories") && method === "GET") {
          return jsonResponse([]);
        }
        if (url.endsWith("/api/v1/agent-chat/memories/consolidate") && method === "POST") {
          consolidateCalls += 1;
          return jsonResponse({
            archived_done_count: 1,
            purged_trash_count: 0,
            memories_deduped: 2,
            weekly_insight_updated: true,
            summary_message: "Đã lưu trữ 1 việc xong >7 ngày, gộp 2 ghi nhớ trùng lặp.",
          });
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    expect(await screen.findByText("Việc đã hoàn tất")).toBeInTheDocument();

    // 1. Archive done card via compact 1-click tick in Đã xong column
    const archiveBtn = screen.getByRole("button", {
      name: /Lưu trữ khỏi cột Đã xong "Việc đã hoàn tất"/i,
    });
    fireEvent.click(archiveBtn);
    await waitFor(() => {
      expect(patchPayloads).toContainEqual({ id: "t-done", body: { status: "archived" } });
      expect(screen.queryByText("Việc đã hoàn tất")).not.toBeInTheDocument();
    });

    // 2. Soft-delete an open task -> verify Trash count -> open TrashModal -> Restore
    fireEvent.click(screen.getByText("Việc cần xóa tạm"));
    const detailDlg = await screen.findByRole("dialog");
    fireEvent.click(within(detailDlg).getByRole("button", { name: /^Xóa$/i }));
    const confirmDlg = await screen.findByRole("dialog", { name: /Xác nhận xóa công việc/i });
    fireEvent.click(within(confirmDlg).getByRole("button", { name: /^Xóa việc$/i }));

    const trashBtn = await screen.findByRole("button", {
      name: /Thùng rác \(tự xóa sau 7 ngày\) — 1 mục/i,
    });
    expect(screen.queryByText("Việc cần xóa tạm")).not.toBeInTheDocument();

    fireEvent.click(trashBtn);
    const trashModal = await screen.findByRole("dialog", { name: /^Thùng rác$/i });
    expect(within(trashModal).getByText(/tự dọn vĩnh viễn sau 7 ngày/i)).toBeInTheDocument();
    expect(within(trashModal).getByText("Việc cần xóa tạm")).toBeInTheDocument();

    fireEvent.click(within(trashModal).getByRole("button", { name: /^Khôi phục$/i }));
    await waitFor(() => {
      expect(within(trashModal).getByText(/Thùng rác đang trống/i)).toBeInTheDocument();
      expect(screen.getByText("Việc cần xóa tạm")).toBeInTheDocument();
    });
    fireEvent.click(within(trashModal).getByRole("button", { name: /^Đóng Thùng rác$/i }));

    // 3. Soft-delete again -> open TrashModal -> Xóa hẳn (permanent=true)
    fireEvent.click(screen.getByText("Việc cần xóa tạm"));
    const detailDlg2 = await screen.findByRole("dialog");
    fireEvent.click(within(detailDlg2).getByRole("button", { name: /^Xóa$/i }));
    const confirmDlg2 = await screen.findByRole("dialog", { name: /Xác nhận xóa công việc/i });
    fireEvent.click(within(confirmDlg2).getByRole("button", { name: /^Xóa việc$/i }));

    const trashBtn2 = await screen.findByRole("button", {
      name: /Thùng rác \(tự xóa sau 7 ngày\) — 1 mục/i,
    });
    fireEvent.click(trashBtn2);
    const trashModal2 = await screen.findByRole("dialog", { name: /^Thùng rác$/i });
    fireEvent.click(within(trashModal2).getByRole("button", { name: /^Xóa hẳn$/i }));
    await waitFor(() => {
      expect(deleteUrls.some((u) => u.includes("permanent=true"))).toBe(true);
      expect(within(trashModal2).getByText(/Thùng rác đang trống/i)).toBeInTheDocument();
    });
    fireEvent.click(within(trashModal2).getByRole("button", { name: /^Đóng Thùng rác$/i }));

    // 4. AI Agent -> Hành vi & Lịch -> Củng cố & dọn trí nhớ
    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });
    fireEvent.click(within(nav).getByRole("button", { name: /^AI Agent/i }));
    fireEvent.click(await screen.findByRole("tab", { name: /^Hành vi & Lịch$/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Trí nhớ dài hạn của Liod/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Củng cố & dọn trí nhớ/i }));

    await waitFor(() => {
      expect(consolidateCalls).toBe(1);
    });
    expect(
      await screen.findByText(/Đã lưu trữ 1 việc xong >7 ngày, gộp 2 ghi nhớ trùng lặp\./i)
    ).toBeInTheDocument();

    expect(container.querySelector(".font-mono")).toBeNull();
  });
});
