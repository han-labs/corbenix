import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type {
  AgentChatHistoryResponse,
  AgentChatMessage,
  AgentChatTurnResponse,
  AgentConfigResponse,
  DashboardResponse,
  PendingApproval,
  TaskWithContext,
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

describe("Contract v3.1 — Circular Liod Popup, Personal Command Hub & STT/Embedding Tests (T-023)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  });

  it("supports multi-turn Chat Liod with tool traces, approval switching, board auto-refresh, voice & clear chat", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    let tasks: TaskWithContext[] = [createMinimalTask("t-1", "Chuẩn bị slide bảo vệ Phase 3")];
    let pendingApprovals: PendingApproval[] = [];
    let chatMessages: AgentChatMessage[] = [];
    let dashboardCalls = 0;
    const sentMessages: string[] = [];
    let clearCount = 0;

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
        if (url.includes("/api/v1/agent-chat/history") && method === "GET") {
          const hist: AgentChatHistoryResponse = {
            thread_id: "default",
            messages: chatMessages,
          };
          return jsonResponse(hist);
        }
        if (url.endsWith("/api/v1/agent-chat/messages") && method === "POST") {
          const body = JSON.parse(String(init?.body)) as { message: string; thread_id: string };
          sentMessages.push(body.message);
          const turnIdx = sentMessages.length;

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

          if (turnIdx === 1) {
            tasks = [
              ...tasks,
              createMinimalTask("t-2", "Kiểm thử tích hợp Liod agent"),
            ];
            pendingApprovals = [
              {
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
              },
            ];
          }

          const assistantMsg: AgentChatMessage = {
            id: `a-${turnIdx}`,
            thread_id: body.thread_id,
            role: "assistant",
            content:
              turnIdx === 1
                ? "Liod đã kiểm tra tổng quan bảng việc và tạo đề xuất dời hạn chờ bạn duyệt."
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

    // Personal Command Hub subtitle under Corbenix
    expect(screen.getAllByText(/^Personal Command Hub$/i).length).toBeGreaterThan(0);

    // Circular bottom-right Liod button opens 3-tab popup defaulted to Chat Liod
    fireEvent.click(screen.getByRole("button", { name: /^Mở trợ lý Liod$/i }));
    const popup = await screen.findByRole("dialog", { name: /^Trợ lý Liod$/i });
    expect(
      await within(popup).findByText(/Chào bạn, Liod sẵn sàng hỗ trợ tra cứu việc/i)
    ).toBeInTheDocument();

    // Starter chip sends message, renders tool call trace collapse & approval shortcut, and refreshes board
    fireEvent.click(within(popup).getByRole("button", { name: /Tổng quan việc hôm nay/i }));
    expect(
      await within(popup).findByText(/Liod đã kiểm tra tổng quan bảng việc/i)
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(dashboardCalls).toBeGreaterThan(initialDashCalls);
      expect(screen.getByText(/Kiểm thử tích hợp Liod agent/i)).toBeInTheDocument();
    });

    // Expand tool calls pill ("Đã dùng 2 công cụ")
    fireEvent.click(within(popup).getByRole("button", { name: /Đã dùng 2 công cụ/i }));
    expect(within(popup).getByText("get_workspace_overview")).toBeInTheDocument();
    expect(within(popup).getByText("propose_task_mutation")).toBeInTheDocument();

    // Clicking "Xem mục Chờ duyệt" switches cleanly to Chờ duyệt tab
    fireEvent.click(within(popup).getByRole("button", { name: /Xem mục Chờ duyệt/i }));
    const approvalsPanel = await within(popup).findByRole("tabpanel", { name: /^Chờ duyệt$/i });
    expect(
      within(approvalsPanel).getByText(/Đề xuất dời hạn slide bảo vệ Phase 3/i)
    ).toBeInTheDocument();

    // Switch back to Chat Liod, test Voice dictation + Enter submit
    fireEvent.click(within(popup).getByRole("tab", { name: /^Chat Liod$/i }));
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
      expect(sentMessages).toEqual(["Tổng quan việc hôm nay", "Tạo việc mới"]);
    });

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

  it("shows modern AgentConfig presets, runs STT & Embedding test buttons, and avoids duplicate ms latency", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const sampleConfig = createSampleConfig();
    const testPayloads: Array<Record<string, unknown>> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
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
        if (url.endsWith("/api/v1/agent-config/test-connection") && init?.method === "POST") {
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
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    const nav = await screen.findByRole("navigation", { name: /Điều hướng chính/i });
    fireEvent.click(within(nav).getByRole("button", { name: /^Trợ lý AI/i }));

    // Modern Gemini presets
    expect(await screen.findByRole("button", { name: "gemini-4-hydrogen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "gemini-3.5-flash-lite" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "gemini-2.5-flash" })).toBeInTheDocument();

    // OpenRouter preset check
    fireEvent.change(screen.getByLabelText(/^Nhà cung cấp$/i), {
      target: { value: "openrouter" },
    });
    expect(screen.getByRole("button", { name: "openrouter/free" })).toBeInTheDocument();

    // Expand STT & Embedding section
    fireEvent.click(screen.getByRole("button", { name: /Giọng nói \(STT\) & Tìm kiếm ngữ nghĩa/i }));
    expect(
      screen.getByRole("option", { name: /Gemini Embedding \(gemini-embedding-001\)/i })
    ).toBeInTheDocument();

    // Click Kiểm tra STT -> renders without duplicating (420 ms)
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra STT/i }));
    const sttBadge = await screen.findByText(/Kết nối STT groq thành công trong 420 ms\./i);
    expect(sttBadge.textContent).not.toMatch(/420 ms.*420 ms/);

    // Click Kiểm tra Embedding -> sends slot="embedding" & appends (315 ms) cleanly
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
    expect(container.querySelector(".font-mono")).toBeNull();
  });
});
