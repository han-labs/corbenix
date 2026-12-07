import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import indexHtmlRaw from "../../index.html?raw";
import viteConfigRaw from "../../vite.config.ts?raw";
import App from "../App";
import type {
  AgentChatHistoryResponse,
  ChatThreadSummary,
  DashboardResponse,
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

function createSampleTask(id: string, title: string): TaskWithContext {
  return {
    id,
    raw_inbox_id: null,
    title,
    description: "User content stays intact",
    life_area: "work",
    status: "open",
    due_at: "2026-12-08T09:00:00Z",
    is_important: false,
    tier1_pinned_at: null,
    inbox_unreviewed: false,
    first_step: null,
    last_touched_at: "2026-12-07T10:00:00Z",
    completed_at: null,
    created_at: "2026-12-07T09:00:00Z",
    updated_at: "2026-12-07T10:00:00Z",
    context_pack: [],
  };
}

function createEmptyDashboard(task?: TaskWithContext): DashboardResponse {
  return {
    watchdog: { mode: "phase2_standby", sessions: [] },
    tier1: task ? [task] : [],
    tier1_overflow_count: 0,
    alerts: { overload_days: [], stale_tasks: [], completed_today: 0, open_total: task ? 1 : 0 },
    tier2: {
      work: { count: task ? 1 : 0, items: task ? [task] : [] },
      study: { count: 0, items: [] },
      personal_project: { count: 0, items: [] },
      life: { count: 0, items: [] },
    },
    pending_approvals: [],
  };
}

describe("T-037 — Favicon Cache-Busting, Login Harmony, VI|EN Switcher & Multi-Thread Liod UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = "vi";
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("enforces cache-busted (?v=2) Forest-Moss favicon & manifest assets", () => {
    expect(indexHtmlRaw).toContain('/favicon.ico?v=2');
    expect(indexHtmlRaw).toContain('/favicon-32x32.png?v=2');
    expect(indexHtmlRaw).toContain('/apple-touch-icon.png?v=2');

    expect(viteConfigRaw).toContain('"favicon.ico"');
    expect(viteConfigRaw).toContain('/pwa-192x192.png?v=2');
    expect(viteConfigRaw).toContain('/pwa-512x512.png?v=2');
    expect(viteConfigRaw).toContain('/logo-corbenix-official.jpg?v=2');
  });

  it("renders harmonized AuthGate typography with persisted VI | EN locale switching", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        return jsonResponse({}, 404);
      })
    );

    const firstRender = renderApp();
    expect(await screen.findByText(/^Sẵn sàng$/i)).toBeInTheDocument();
    expect(screen.getByText("Chào mừng bạn trở lại.")).toBeInTheDocument();
    expect(screen.getByText("Personal Work Sanctuary")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mã truy cập$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Đăng nhập$/i })).toBeInTheDocument();

    const langGroup = screen.getByRole("group", { name: /Ngôn ngữ giao diện/i });
    fireEvent.click(within(langGroup).getByRole("button", { name: "EN" }));

    expect(await screen.findByText(/^Ready$/i)).toBeInTheDocument();
    expect(screen.getByText("Welcome back.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Access token$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Sign in$/i })).toBeInTheDocument();
    expect(window.localStorage.getItem("corbenix_locale")).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(firstRender.container.querySelector(".font-mono")).toBeNull();

    // Unmount and remount to verify persistence across reloads
    firstRender.unmount();
    const secondRender = renderApp();
    expect(await screen.findByText(/^Ready$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Sign in$/i })).toBeInTheDocument();

    const enGroup = screen.getByRole("group", { name: /Interface language/i });
    fireEvent.click(within(enGroup).getByRole("button", { name: "VI" }));
    expect(await screen.findByText(/^Sẵn sàng$/i)).toBeInTheDocument();
    expect(secondRender.container.querySelector(".font-mono")).toBeNull();
  });

  it("translates Sidebar, BoardView, and MonitorView to English while keeping user task text untouched", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const userTask = createSampleTask("t-user-1", "Nộp báo cáo đồ án Web");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse(createEmptyDashboard(userTask));
        }
        if (url.includes("/api/v1/tasks/trash")) {
          return jsonResponse({ items: [], retention_days: 7 });
        }
        if (url.includes("/api/v1/tasks")) {
          return jsonResponse([userTask]);
        }
        if (url.includes("/api/v1/telemetry/summary")) {
          return jsonResponse({
            month: "2026-12",
            total_cost_usd: 1.25,
            monthly_budget_usd: 5.0,
            projected_monthly_cost_usd: 2.0,
            total_traces: 12,
            success_count: 11,
            error_count: 1,
            success_rate_pct: 91.7,
            avg_latency_ms: 250,
            p95_latency_ms: 480,
          });
        }
        if (url.includes("/api/v1/telemetry/ai-surfaces")) {
          return jsonResponse({
            month: "2026-12",
            surfaces: [
              {
                id: "quick_capture",
                name: "Nhập nhanh & Tách việc",
                area_label: "Bảng việc",
                provider: "gemini",
                model: "gemini-4-hydrogen",
                backup_count: 2,
                status: "active",
                calls_this_month: 8,
                success_count: 8,
                error_count: 0,
                success_rate_pct: 100,
                avg_latency_ms: 200,
                cost_usd: 0.0,
                notes: "Dùng model chính (2 dự phòng sẵn sàng).",
              },
              {
                id: "voice_stt",
                name: "Giọng nói (STT)",
                area_label: "Bảng việc",
                provider: "groq",
                model: "whisper-large-v3",
                backup_count: 0,
                status: "active",
                calls_this_month: 0,
                success_count: 0,
                error_count: 0,
                success_rate_pct: 0,
                avg_latency_ms: 0,
                cost_usd: 0.0,
                notes: "Sẵn sàng nhận diện giọng nói Groq Whisper.",
              },
              {
                id: "semantic_search",
                name: "Tìm kiếm ngữ nghĩa",
                area_label: "Kho ngữ cảnh",
                provider: "gemini",
                model: "gemini-embedding-001",
                backup_count: 0,
                status: "active",
                calls_this_month: 0,
                success_count: 0,
                error_count: 0,
                success_rate_pct: 0,
                avg_latency_ms: 0,
                cost_usd: 0.0,
                notes: "Embedding Gemini kết hợp pgvector & FTS tiếng Việt.",
              },
              {
                id: "digest_curator",
                name: "Lọc & Tóm tắt Bảng tin",
                area_label: "Bảng tin",
                provider: "gemini",
                model: "gemini-4-hydrogen",
                backup_count: 2,
                status: "active",
                calls_this_month: 0,
                success_count: 0,
                error_count: 0,
                success_rate_pct: 0,
                avg_latency_ms: 0,
                cost_usd: 0.0,
                notes: "Cửa sổ lưu giữ 3 ngày (bài Đã lưu giữ vĩnh viễn).",
              },
              {
                id: "daily_rhythm",
                name: "Điểm tin ngày & Telegram",
                area_label: "Kênh nhắc việc",
                provider: "telegram",
                model: "9990001112",
                backup_count: 0,
                status: "active",
                calls_this_month: 0,
                success_count: 0,
                error_count: 0,
                success_rate_pct: 0,
                avg_latency_ms: 0,
                cost_usd: 0.0,
                notes: "Kênh Telegram bật (9990001112); lịch 08:00 / 21:30.",
              },
              {
                id: "sandbox_agent",
                name: "Kiểm tra nhanh (Sandbox)",
                area_label: "AI Agent",
                provider: "gemini",
                model: "gemini-4-hydrogen",
                backup_count: 2,
                status: "active",
                calls_this_month: 0,
                success_count: 0,
                error_count: 0,
                success_rate_pct: 0,
                avg_latency_ms: 0,
                cost_usd: 0.0,
                notes: "Thử nhanh 1 lượt với phong cách concise, ngôn ngữ vi.",
              },
              {
                id: "liod_chat",
                name: "Trò chuyện với Liod",
                area_label: "Bảng việc",
                provider: "gemini",
                model: "gemini-4-hydrogen",
                backup_count: 2,
                status: "active",
                calls_this_month: 4,
                success_count: 3,
                error_count: 1,
                success_rate_pct: 75,
                avg_latency_ms: 250,
                cost_usd: 1.25,
                notes: "LangGraph ReAct + 8 công cụ thực thi (HITL cho thao tác sửa/xóa); ngôn ngữ vi.",
              },
            ],
          });
        }
        if (url.includes("/api/v1/telemetry/traces/paged")) {
          return jsonResponse({ items: [], total: 0, page: 1, page_size: 15, total_pages: 1 });
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    expect(await screen.findByText("Nộp báo cáo đồ án Web")).toBeInTheDocument();

    // Toggle to EN via Sidebar footer switcher
    const langGroup = screen.getByRole("group", { name: /Ngôn ngữ giao diện/i });
    fireEvent.click(within(langGroup).getByRole("button", { name: "EN" }));

    // Verify Sidebar & BoardView translated chrome
    const nav = screen.getByRole("navigation", { name: /Main navigation/i });
    expect(within(nav).getByRole("button", { name: /^Board$/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /^AI Agent$/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /^Digest$/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /^Agent Station$/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /^Monitor$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sign out/i })).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /^Daily Brief$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Quick Digest: Off$/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Search tasks\.\.\./i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Trash \(auto-deletes after 7 days\)/i })).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Today Focus" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "To Do" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "In Progress" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Done" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^All\s*1$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Work\s*1$/i })).toBeInTheDocument();

    // Original user task content stays intact in Vietnamese
    expect(screen.getByText("Nộp báo cáo đồ án Web")).toBeInTheDocument();

    // Navigate to Monitor view in English -> verify localized 7 surfaces, notes, and masked Telegram chat ID
    fireEvent.click(within(nav).getByRole("button", { name: /^Monitor$/i }));
    expect(await screen.findByText(/Monthly Cost vs Budget/i)).toBeInTheDocument();
    expect(screen.getByText(/System AI Surfaces/i)).toBeInTheDocument();
    expect(screen.getByText(/Execution History/i)).toBeInTheDocument();
    expect(screen.getByText("Using primary model (2 backups ready).")).toBeInTheDocument();

    for (const enSurface of [
      "Quick Capture & Extraction",
      "Voice Dictation (STT)",
      "Semantic Search & RAG",
      "Digest Curation & Grounding",
      "Daily Brief & Telegram",
      "Quick Sandbox Test",
      "Liod Agent Chat",
    ]) {
      expect(screen.getAllByText(enSurface).length).toBeGreaterThan(0);
    }

    // Raw numeric Telegram chat ID MUST NEVER leak on screen in either EN or VI
    expect(screen.queryByText(/9990001112/)).not.toBeInTheDocument();
    expect(screen.getByText("telegram · connected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: /Daily Brief & Telegram/i }));
    expect(screen.getByText("Schedule")).toBeInTheDocument();
    expect(screen.getByText("Telegram channel connected; schedule 08:00 / 21:30.")).toBeInTheDocument();
    expect(screen.queryByText(/9990001112/)).not.toBeInTheDocument();

    // Switch back to VI on Monitor -> privacy masking stays intact ("đã kết nối")
    const enNavToggle = screen.getByRole("group", { name: /Interface language/i });
    fireEvent.click(within(enNavToggle).getByRole("button", { name: "VI" }));
    expect(await screen.findByText("telegram · đã kết nối")).toBeInTheDocument();
    expect(screen.getByText("Kênh Telegram đã kết nối; lịch 08:00 / 21:30.")).toBeInTheDocument();
    expect(screen.queryByText(/9990001112/)).not.toBeInTheDocument();

    expect(container.querySelector(".font-mono")).toBeNull();
  });

  it("supports Multi-Thread Liod conversations (list, create, switch, delete, shared LTM note) in VI & EN", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");

    let threads: ChatThreadSummary[] = [
      {
        thread_id: "default",
        title: "Lên kế hoạch tuần mới",
        message_count: 2,
        last_message_preview: "Ưu tiên hoàn thành T-037 trước 18h.",
        created_at: "2026-12-07T08:00:00Z",
        updated_at: "2026-12-07T09:00:00Z",
      },
      {
        thread_id: "thread-2",
        title: "Ý tưởng nghiên cứu RAG",
        message_count: 1,
        last_message_preview: "Kiểm tra vector index và rerank.",
        created_at: "2026-12-07T07:00:00Z",
        updated_at: "2026-12-07T07:30:00Z",
      },
    ];

    const messagesByThread: Record<string, AgentChatHistoryResponse["messages"]> = {
      default: [
        {
          id: "m-d1",
          thread_id: "default",
          role: "user",
          content: "Kế hoạch tuần này?",
          tool_calls: [],
          approval_ids: [],
          pending_approvals: [],
          provider: null,
          model: null,
          latency_ms: 0,
          created_at: "2026-12-07T08:59:00Z",
        },
        {
          id: "m-d2",
          thread_id: "default",
          role: "assistant",
          content: "Ưu tiên hoàn thành T-037 trước 18h.",
          tool_calls: [],
          approval_ids: [],
          pending_approvals: [],
          provider: "gemini",
          model: "gemini-4-hydrogen",
          latency_ms: 210,
          created_at: "2026-12-07T09:00:00Z",
        },
      ],
      "thread-2": [
        {
          id: "m-2a",
          thread_id: "thread-2",
          role: "assistant",
          content: "Đã tóm tắt ghi chú RAG từ phiên thảo luận trước.",
          tool_calls: [],
          approval_ids: [],
          pending_approvals: [],
          provider: "gemini",
          model: "gemini-4-hydrogen",
          latency_ms: 195,
          created_at: "2026-12-07T07:30:00Z",
        },
      ],
    };

    const deletedThreadIds: string[] = [];
    let createdCount = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse(createEmptyDashboard());
        }
        if (url.includes("/api/v1/tasks/trash")) {
          return jsonResponse({ items: [], retention_days: 7 });
        }
        if (url.includes("/api/v1/tasks")) {
          return jsonResponse([]);
        }
        if (url.endsWith("/api/v1/agent-chat/threads") && method === "GET") {
          return jsonResponse(threads);
        }
        if (url.endsWith("/api/v1/agent-chat/threads") && method === "POST") {
          createdCount += 1;
          const body = JSON.parse(String(init?.body ?? "{}")) as { title?: string };
          const nextThread: ChatThreadSummary = {
            thread_id: `thread-new-${createdCount}`,
            title: body.title ?? "Cuộc trò chuyện mới",
            message_count: 0,
            last_message_preview: "",
            created_at: "2026-12-07T10:00:00Z",
            updated_at: "2026-12-07T10:00:00Z",
          };
          threads = [nextThread, ...threads];
          messagesByThread[nextThread.thread_id] = [];
          return jsonResponse(nextThread, 201);
        }
        if (url.includes("/api/v1/agent-chat/threads/") && method === "DELETE") {
          const targetId = decodeURIComponent(url.split("/api/v1/agent-chat/threads/")[1]);
          deletedThreadIds.push(targetId);
          threads = threads.filter((t) => t.thread_id !== targetId);
          delete messagesByThread[targetId];
          return jsonResponse({ deleted: true, thread_id: targetId });
        }
        if (url.includes("/api/v1/agent-chat/history")) {
          const tid = new URLSearchParams(url.split("?")[1] ?? "").get("thread_id") ?? "default";
          return jsonResponse({
            thread_id: tid,
            messages: messagesByThread[tid] ?? [],
          });
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    fireEvent.click(await screen.findByRole("button", { name: /^Mở trợ lý Liod$/i }));
    const popup = await screen.findByRole("dialog", { name: /^Trợ lý Liod$/i });

    // Default active thread shows existing history and selector shows thread title
    expect(await within(popup).findByText("Ưu tiên hoàn thành T-037 trước 18h.")).toBeInTheDocument();
    const selectorBtn = within(popup).getByRole("button", { name: /Chọn đoạn trò chuyện/i });
    expect(selectorBtn).toHaveTextContent("Lên kế hoạch tuần mới");

    // Open thread switcher dropdown -> shared LTM note + both threads appear
    fireEvent.click(selectorBtn);
    const threadList = await within(popup).findByRole("region", {
      name: /Danh sách cuộc trò chuyện/i,
    });
    expect(
      within(threadList).getByText(/Trí nhớ dài hạn của Liod vẫn được giữ chung giữa các đoạn chat/i)
    ).toBeInTheDocument();
    expect(within(threadList).getByText("Ý tưởng nghiên cứu RAG")).toBeInTheDocument();

    // Switch to thread-2 and verify its messages load cleanly
    fireEvent.click(within(threadList).getByRole("button", { name: /^Ý tưởng nghiên cứu RAG/i }));
    expect(
      await within(popup).findByText("Đã tóm tắt ghi chú RAG từ phiên thảo luận trước.")
    ).toBeInTheDocument();

    // Create new thread via "+ Mới" button
    fireEvent.click(within(popup).getByRole("button", { name: /^Mới$/i }));
    await waitFor(() => {
      expect(createdCount).toBe(1);
    });
    expect(
      await within(popup).findByText(/Chào bạn, Liod sẵn sàng hỗ trợ tra cứu việc/i)
    ).toBeInTheDocument();

    // Reopen thread dropdown and delete thread-2
    fireEvent.click(within(popup).getByRole("button", { name: /Chọn đoạn trò chuyện/i }));
    const listAfterCreate = await within(popup).findByRole("region", {
      name: /Danh sách cuộc trò chuyện/i,
    });
    const deleteThread2Btn = within(listAfterCreate).getByRole("button", {
      name: /Xóa đoạn chat Ý tưởng nghiên cứu RAG/i,
    });
    fireEvent.click(deleteThread2Btn);
    await waitFor(() => {
      expect(deletedThreadIds).toEqual(["thread-2"]);
    });

    // Switch locale to EN while popup is open -> shared LTM note & Liod chrome update cleanly
    const langGroup = screen.getByRole("group", { name: /Ngôn ngữ giao diện/i });
    fireEvent.click(within(langGroup).getByRole("button", { name: "EN" }));

    expect(
      await within(popup).findByText(/Liod's long-term memory is shared across all chats\./i)
    ).toBeInTheDocument();
    expect(within(popup).getByPlaceholderText(/^Message Liod\.\.\.$/i)).toBeInTheDocument();

    expect(container.querySelector(".font-mono")).toBeNull();
  });
});
