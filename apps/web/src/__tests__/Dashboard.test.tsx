import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type {
  AgentConfigResponse,
  AgentTraceItem,
  AiSurfacesResponse,
  DashboardResponse,
  DigestFeedResponse,
  DigestItem,
  InboxRawRecord,
  PagedAgentTracesResponse,
  TaskWithContext,
  TelemetrySummary,
} from "../types/corbenix";

const BANNED_JARGON = [
  "Watchdog",
  "Telemetry",
  "Tier 1",
  "Tier 2",
  "HITL",
  "Raw Provenance",
  "Rhythm Preview",
  "Context Pack",
  "CORBENIX_API_TOKEN",
  "Tầng 1",
  "Tầng 2",
];

function assertNoBannedJargonAndNoMonoNumbers(container: HTMLElement) {
  const text = container.textContent ?? "";
  for (const term of BANNED_JARGON) {
    expect(text).not.toMatch(new RegExp(term, "i"));
  }
  expect(container.querySelector(".font-mono")).toBeNull();
}

function createSampleConfig(): AgentConfigResponse {
  return {
    primary_provider: "gemini",
    primary_model: "gemini-2.5-flash",
    primary_base_url: null,
    primary_api_key_masked: "AIza••••9xQ",
    has_primary_api_key: true,
    backup_providers: [
      {
        id: "bk-1",
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        base_url: null,
        api_key_masked: "gsk_••••abc",
        has_api_key: true,
        enabled: true,
        priority: 1,
      },
    ],
    stt_provider: "groq",
    stt_model: "whisper-large-v3",
    stt_api_key_masked: "gsk_••••abc",
    has_stt_api_key: true,
    embedding_provider: "gemini",
    embedding_model: "text-embedding-004",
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
    custom_instructions: "Luôn giữ ngắn gọn.",
    telegram_enabled: false,
    telegram_bot_token_masked: null,
    has_telegram_bot_token: false,
    telegram_chat_id: null,
    tool_integrations: [
      {
        id: "inbox_capture",
        name: "Tách việc & Ngữ cảnh",
        category: "core",
        description: "Phân tách nội dung nhập nhanh thành thẻ công việc và tài liệu.",
        enabled: true,
        phase_status: "active",
        endpoint_url: null,
      },
      {
        id: "voice_stt",
        name: "Nhập nhanh bằng giọng nói",
        category: "tool",
        description: "Nhận diện giọng nói sang chữ và sẵn sàng kết nối Whisper.",
        enabled: true,
        phase_status: "beta",
        endpoint_url: null,
      },
      {
        id: "digest_curator",
        name: "Lọc & Tóm tắt Bảng tin",
        category: "tool",
        description: "Lọc bỏ tin giật tít và tóm gọn kiến thức cốt lõi theo ngày.",
        enabled: true,
        phase_status: "active",
        endpoint_url: null,
      },
      {
        id: "daily_rhythm",
        name: "Điểm tin sáng / tối",
        category: "channel",
        description: "Tổng hợp lịch làm việc và cảnh báo quá tải đầu/cuối ngày.",
        enabled: true,
        phase_status: "active",
        endpoint_url: null,
      },
      {
        id: "mcp_tools",
        name: "Công cụ ngoài (MCP / Watcher)",
        category: "tool",
        description: "Kết nối công cụ cục bộ và agent nền ở giai đoạn tiếp theo.",
        enabled: false,
        phase_status: "phase2_ready",
        endpoint_url: null,
      },
    ],
    updated_at: "2026-12-06T04:00:00Z",
  };
}

function createSampleAiSurfaces(): AiSurfacesResponse {
  return {
    month: "2026-12",
    surfaces: [
      {
        id: "quick_capture",
        name: "Nhập nhanh & Tách việc",
        area_label: "Bảng việc",
        provider: "gemini",
        model: "gemini-2.5-flash",
        status: "active",
        enabled: true,
        backup_count: 1,
        calls_this_month: 8,
        error_count: 0,
        avg_latency_ms: 340,
        cost_usd: 0.012,
        notes: "Phân tách câu nhập nhanh và nối ngữ cảnh tự động.",
      },
      {
        id: "voice_stt",
        name: "Giọng nói (STT)",
        area_label: "Bảng việc",
        provider: "stub",
        model: "whisper-large-v3",
        status: "standby",
        enabled: true,
        backup_count: 0,
        calls_this_month: 0,
        error_count: 0,
        avg_latency_ms: 0,
        cost_usd: 0,
        notes: "Sẵn sàng nhận audio hoặc giọng nói trình duyệt.",
      },
      {
        id: "semantic_search",
        name: "Tìm kiếm ngữ nghĩa",
        area_label: "Kho ngữ cảnh",
        provider: "gemini",
        model: "text-embedding-004",
        status: "active",
        enabled: true,
        backup_count: 0,
        calls_this_month: 14,
        error_count: 0,
        avg_latency_ms: 85,
        cost_usd: 0.003,
        notes: "Truy xuất tài liệu liên quan cho từng thẻ.",
      },
      {
        id: "digest_curator",
        name: "Lọc & Tóm tắt Bảng tin",
        area_label: "Bảng tin",
        provider: "gemini",
        model: "gemini-2.5-flash",
        status: "active",
        enabled: true,
        backup_count: 1,
        calls_this_month: 3,
        error_count: 0,
        avg_latency_ms: 420,
        cost_usd: 0.008,
        notes: "Giữ lại tin cốt lõi theo cửa sổ 3 ngày.",
      },
      {
        id: "daily_rhythm",
        name: "Điểm tin sáng / tối & Telegram",
        area_label: "Kênh nhắc việc",
        provider: "telegram",
        model: "chưa kết nối",
        status: "disabled",
        enabled: false,
        backup_count: 0,
        calls_this_month: 0,
        error_count: 0,
        avg_latency_ms: 0,
        cost_usd: 0,
        notes: "Tổng hợp lịch sáng/tối và gửi thông báo.",
      },
      {
        id: "sandbox_agent",
        name: "Kiểm tra nhanh (Sandbox)",
        area_label: "AI Agent",
        provider: "gemini",
        model: "gemini-2.5-flash",
        status: "active",
        enabled: true,
        backup_count: 1,
        calls_this_month: 2,
        error_count: 0,
        avg_latency_ms: 215,
        cost_usd: 0.002,
        notes: "Thử nghiệm 1 lượt phản hồi với cấu hình đang lưu.",
      },
    ],
  };
}

function createSampleTasks(): TaskWithContext[] {
  return [
    {
      id: "t-priority",
      raw_inbox_id: "raw-1",
      title: "Hoàn thiện tài liệu kiến trúc Corbenix",
      description: "Kiểm tra lại lược đồ dữ liệu",
      life_area: "work",
      status: "open",
      due_at: "2026-12-06T10:00:00Z",
      is_important: true,
      tier1_pinned_at: "2026-12-05T08:00:00Z",
      inbox_unreviewed: true,
      first_step: "Mở SPEC.md xem phần API",
      last_touched_at: "2026-12-05T09:00:00Z",
      completed_at: null,
      created_at: "2026-12-05T07:00:00Z",
      updated_at: "2026-12-05T09:00:00Z",
      context_pack: [
        {
          id: "ctx-safe",
          title: "Tài liệu thiết kế hợp lệ",
          content: "Tham chiếu chuẩn.",
          source_url: "https://example.com/design",
          life_area: "work",
          score: 0.9,
        },
        {
          id: "ctx-xss",
          title: "Liên kết không an toàn",
          content: "Cần lọc bỏ scheme nguy hiểm.",
          source_url: "javascript:alert(1)",
          life_area: "work",
          score: 0.7,
        },
      ],
    },
    {
      id: "t-todo",
      raw_inbox_id: null,
      title: "Ôn lại bài giảng xác suất",
      description: null,
      life_area: "study",
      status: "open",
      due_at: null,
      is_important: false,
      tier1_pinned_at: null,
      inbox_unreviewed: false,
      first_step: null,
      last_touched_at: "2026-12-05T08:00:00Z",
      completed_at: null,
      created_at: "2026-12-05T08:00:00Z",
      updated_at: "2026-12-05T08:00:00Z",
      context_pack: [],
    },
    {
      id: "t-progress",
      raw_inbox_id: null,
      title: "Dựng cấu trúc giao diện mới",
      description: null,
      life_area: "personal_project",
      status: "in_progress",
      due_at: null,
      is_important: true,
      tier1_pinned_at: null,
      inbox_unreviewed: false,
      first_step: null,
      last_touched_at: "2026-12-05T08:00:00Z",
      completed_at: null,
      created_at: "2026-12-05T08:00:00Z",
      updated_at: "2026-12-05T08:00:00Z",
      context_pack: [],
    },
    {
      id: "t-done",
      raw_inbox_id: null,
      title: "Mua cà phê hạt",
      description: null,
      life_area: "life",
      status: "done",
      due_at: null,
      is_important: false,
      tier1_pinned_at: null,
      inbox_unreviewed: false,
      first_step: null,
      last_touched_at: "2026-12-05T08:00:00Z",
      completed_at: "2026-12-05T09:00:00Z",
      created_at: "2026-12-05T07:00:00Z",
      updated_at: "2026-12-05T09:00:00Z",
      context_pack: [],
    },
  ];
}

function createSampleDashboard(tasks: TaskWithContext[]): DashboardResponse {
  return {
    watchdog: { mode: "phase2_standby", sessions: [] },
    tier1: [tasks[0]],
    tier1_overflow_count: 0,
    alerts: { overload_days: [], stale_tasks: [], completed_today: 1, open_total: 3 },
    tier2: {
      work: { count: 0, items: [] },
      study: { count: 1, items: [tasks[1]] },
      personal_project: { count: 1, items: [tasks[2]] },
      life: { count: 0, items: [] },
    },
    pending_approvals: [
      {
        id: "app-1",
        thread_id: "thread-1",
        action_type: "reschedule_task",
        target_task_id: "t-priority",
        proposed_payload: { due_at: "2026-12-09T10:00:00Z" },
        summary_text: "Đề xuất dời hạn 'Hoàn thiện tài liệu kiến trúc Corbenix'",
        status: "pending",
        expires_at: "2026-12-07T10:00:00Z",
        resolved_at: null,
        resolved_via: null,
        created_at: "2026-12-06T03:00:00Z",
      },
    ],
  };
}

function createSampleDigestItems(): DigestItem[] {
  return [
    {
      id: "dg-1",
      title: "Tách luồng SQL xác định và bước LLM nhỏ giúp hệ thống cá nhân ít lỗi hơn",
      source_name: "Simon Willison · Blog",
      source_url: "https://simonwillison.net/example-architecture",
      category: "ai_models",
      published_date: "2026-12-06",
      summary: "Kiến trúc kết hợp bước xác nhận con người trước khi sửa dữ liệu giúp giảm sai sót.",
      key_takeaways: [
        "Giữ dữ liệu gốc trước khi trích xuất tự động",
        "Hạn chế thay đổi dây chuyền không cần thiết",
      ],
      reader_content:
        "Đoạn đọc chi tiết giải thích nguyên lý tách phần lưu trữ chắc chắn với phần tóm tắt bằng LLM.\n\nKhi cần thay đổi dữ liệu quan trọng, bước xác nhận từ người dùng giữ toàn quyền kiểm soát.",
      is_saved: false,
      is_read: false,
      created_at: "2026-12-06T04:30:00Z",
    },
    {
      id: "dg-2",
      title: "Tiêu chuẩn nén ảnh mới giảm 30% băng thông tải trang nội bộ",
      source_name: "Web Engineering Digest",
      source_url: "javascript:alert(1)",
      category: "engineering",
      published_date: "2026-12-06",
      summary: "Phiên bản cập nhật trình duyệt hỗ trợ giải mã nhanh hơn cho thiết bị cấu hình vừa.",
      key_takeaways: ["Giảm dung lượng tải ban đầu cho tài liệu nhiều sơ đồ"],
      reader_content: "Chi tiết thử nghiệm hiệu năng nén ảnh thế hệ mới.",
      is_saved: true,
      is_read: false,
      created_at: "2026-12-06T04:00:00Z",
    },
  ];
}

function createSamplePagedTraces(): Record<number, PagedAgentTracesResponse> {
  const makeRow = (n: number): AgentTraceItem => ({
    id: `tr-${n}`,
    trace_id: `trace-${n}`,
    span_id: `span-${n}`,
    parent_span_id: null,
    graph_name: "inbox",
    node_name: `extract_${n}`,
    prompt_name: "inbox_capture",
    prompt_version: "1.0.0",
    prompt_hash: "abc",
    status: "ok",
    latency_ms: 250 + n,
    tokens_in: n === 1 ? 1250 : 100 + n,
    tokens_out: n === 1 ? 340 : 40 + n,
    estimated_cost_usd: 0.002,
    provider: "gemini",
    model: "gemini-2.5-flash",
    created_at: "2026-12-06T04:00:00Z",
  });

  const page1Items = Array.from({ length: 15 }, (_, idx) => makeRow(idx + 1));
  const page2Items = [makeRow(16), makeRow(17)];

  return {
    1: { items: page1Items, total: 17, page: 1, page_size: 15, total_pages: 2 },
    2: { items: page2Items, total: 17, page: 2, page_size: 15, total_pages: 2 },
  };
}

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

describe("Corbenix Wave 6 Frontend UX Overhaul (T-013 / Contract v1.3)", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    window.localStorage.clear();
    URL.createObjectURL = vi.fn(() => "blob:corbenix-img");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it("renders minimal AuthGate ('Personal AI Agent'), matching Sidebar, equal bookmark tabs, and inline CardDetailModal actions", async () => {
    const tasks = createSampleTasks();
    const dashboardData = createSampleDashboard(tasks);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.3" });
      }
      if (url.endsWith("/api/v1/dashboard")) {
        const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization;
        return authHeader === "Bearer valid-token"
          ? jsonResponse(dashboardData)
          : jsonResponse({ detail: "Invalid token" }, 401);
      }
      if (url.includes("/api/v1/tasks")) {
        return jsonResponse(tasks);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderApp();
    assertNoBannedJargonAndNoMonoNumbers(container);

    // AuthGate centered full-screen background, corbenix-castle-mark, corner Sẵn sàng pill, greeting & footer (no Apache-2.0!)
    expect(container.querySelector('img[src="/corbenic-login-bg.jpg"]')).not.toBeNull();
    expect(container.querySelector('img[src="/corbenix-castle-mark.png"]')).not.toBeNull();
    expect(screen.getByText(/^Personal Work Sanctuary$/i)).toBeInTheDocument();
    expect(await screen.findByText(/^Sẵn sàng$/i)).toBeInTheDocument();
    expect(screen.queryByText(/^Trạng thái hệ thống$/i)).not.toBeInTheDocument();
    expect(screen.getByText(/^Chào mừng bạn trở lại\.$/i)).toBeInTheDocument();
    const portfolioLink = screen.getByRole("link", { name: /han-labs\.github\.io/i });
    expect(portfolioLink).toHaveAttribute("href", "https://han-labs.github.io");
    expect(portfolioLink).toHaveAttribute("target", "_blank");
    expect(portfolioLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(/Huynh Gia Han · © 2026/i)).toBeInTheDocument();
    expect(screen.queryByText(/Apache-2\.0|Digital Sanctuary|Personal Command Hub/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Gom gọn mọi ý tưởng đang rối/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Chỉ lưu tạm trên trình duyệt/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Đăng nhập$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Vui lòng nhập mã truy cập cục bộ/i);

    fireEvent.change(screen.getByLabelText(/^Mã truy cập$/i), {
      target: { value: "valid-token" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Đăng nhập$/i }));

    expect(await screen.findByRole("region", { name: /Bảng công việc 4 cột/i })).toBeInTheDocument();

    // Board banner syncs to /corbenic-login-bg.jpg
    expect(container.querySelector('header img[src="/corbenic-login-bg.jpg"]')).not.toBeNull();

    // Sidebar displays single-line Personal Work Sanctuary + exact 5 tabs + Đăng xuất + minimal footer (NO portfolio link!)
    expect(screen.getAllByText(/^Personal Work Sanctuary$/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Digital Sanctuary|Personal Command Hub|han-labs\.github\.io/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/© 2026 Corbenix · Huynh Gia Han/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /^Đăng xuất$/i }).length).toBeGreaterThan(0);
    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });
    const navButtons = within(nav).getAllByRole("button");
    expect(navButtons.map((b) => b.textContent?.replace(/\d+$/, "").trim())).toEqual([
      "Bảng việc",
      "AI Agent",
      "Bảng tin",
      "Trạm Agent",
      "Giám sát",
    ]);
    expect(container.querySelector('img[src*="corbenic-keep-vignette"]')).toBeNull();

    // Unified circular floating Liod launcher button with approval count badge (bookmark tabs removed)
    const liodBtn = screen.getByRole("button", { name: /^Mở trợ lý Liod$/i });
    expect(liodBtn.className).toContain("rounded-full");
    expect(liodBtn.className).toContain("w-14");
    expect(within(liodBtn).getByLabelText(/1 mục chờ duyệt/i)).toBeInTheDocument();

    // CardDetailModal puts Xóa, Đóng, Lưu inline with Đánh dấu quan trọng (no separate bottom bar)
    fireEvent.click(
      screen.getByRole("heading", { name: /Hoàn thiện tài liệu kiến trúc Corbenix/i })
    );
    const modal = await screen.findByRole("dialog", { name: /Chi tiết thẻ công việc/i });
    const importantLabel = within(modal).getByText(/Đánh dấu quan trọng/i);
    const sharedActionRow = importantLabel.closest("div.flex.flex-wrap.sm\\:flex-nowrap")!;
    expect(sharedActionRow).not.toBeNull();
    expect(
      within(sharedActionRow as HTMLElement).getByRole("button", { name: /^Xóa$/i })
    ).toBeInTheDocument();
    expect(
      within(sharedActionRow as HTMLElement).getByRole("button", { name: /^Đóng$/i })
    ).toBeInTheDocument();
    expect(
      within(sharedActionRow as HTMLElement).getByRole("button", { name: /^Lưu$/i })
    ).toBeInTheDocument();
    expect(within(modal).queryByRole("button", { name: /Lưu thay đổi/i })).not.toBeInTheDocument();

    assertNoBannedJargonAndNoMonoNumbers(container);
  });

  it("supports Voice-to-Text ('Giọng nói') + Enter-to-submit / Shift+Enter newline in Nhập nhanh drawer, Drag-and-Drop, and DigestReaderModal", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const tasks = createSampleTasks();
    const dashboardData = createSampleDashboard(tasks);
    const captureCalls: Array<Record<string, unknown>> = [];

    const rawRecord: InboxRawRecord = {
      id: "raw-1",
      source_channel: "web",
      external_message_id: null,
      raw_text: "Họp nhóm lúc ba giờ chiều",
      transcript_text: null,
      has_media: false,
      media_kind: "none",
      media_purged_at: null,
      processing_status: "processed",
      error_message: null,
      created_at: "2026-12-06T03:00:00Z",
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.3" });
      }
      if (url.endsWith("/api/v1/dashboard")) {
        return jsonResponse(dashboardData);
      }
      if (url.includes("/api/v1/tasks")) {
        return jsonResponse(tasks);
      }
      if (url.endsWith("/api/v1/inbox/capture") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        captureCalls.push(body);
        return jsonResponse({
          raw_id: "raw-1",
          processing_status: "processed",
          summary_message: "Đã tách 1 đầu việc mới vào bảng.",
          tasks_created: 1,
          context_items_created: 0,
          pending_approval_ids: [],
        });
      }
      if (url.endsWith("/api/v1/inbox/raw-1")) {
        return jsonResponse(rawRecord);
      }
      if (url.includes("/api/v1/agent-chat/history")) {
        return jsonResponse({ thread_id: "default", messages: [] });
      }
      if (url.includes("/api/v1/digest")) {
        const resp: DigestFeedResponse = {
          items: createSampleDigestItems(),
          selected_date: "2026-12-06",
          available_dates: ["2026-12-06", "2026-12-05", "2026-12-04"],
          saved_count: 1,
          retention_days: 3,
        };
        return jsonResponse(resp);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderApp();
    expect(await screen.findByText(/Ôn lại bài giảng xác suất/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Mở trợ lý Liod$/i }));
    const popup = await screen.findByRole("dialog", { name: /^Trợ lý Liod$/i });
    fireEvent.click(within(popup).getByRole("tab", { name: /^Nhập nhanh$/i }));
    const drawer = within(popup).getByRole("tabpanel", { name: /^Nhập nhanh$/i });
    expect(
      within(drawer).getByText(/Nhấn Enter để AI tự xếp vào cột · Shift\+Enter xuống dòng/i)
    ).toBeInTheDocument();

    // Unsupported browser voice shows calm fallback notice
    fireEvent.click(within(drawer).getByRole("button", { name: /Giọng nói/i }));
    expect(
      await within(drawer).findByText(/Trình duyệt chưa hỗ trợ thu âm trực tiếp/i)
    ).toBeInTheDocument();

    // Mock Web Speech API & verify transcript appends and Enter submits directly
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
            0: { length: 1, isFinal: true, 0: { transcript: "Họp nhóm lúc ba giờ chiều" } },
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

    fireEvent.click(within(drawer).getByRole("button", { name: /Giọng nói/i }));
    const textarea = within(drawer).getByLabelText(
      /Nhập nhanh công việc, ghi chú hoặc đường dẫn/i
    ) as HTMLTextAreaElement;
    expect(textarea.value).toBe("Họp nhóm lúc ba giờ chiều");

    // Shift+Enter does NOT submit
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
    expect(captureCalls).toHaveLength(0);

    // Plain Enter submits cleanly
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    await waitFor(() => {
      expect(captureCalls).toHaveLength(1);
    });
    expect(captureCalls[0].text).toBe("Họp nhóm lúc ba giờ chiều");

    assertNoBannedJargonAndNoMonoNumbers(container);
  });

  it("manages 4-tab AgentConfig (Mô hình & API, Hành vi & Lịch, Kết nối & Công cụ + Telegram/tools, Kiểm tra nhanh), AI Surfaces Monitor, and decluttered 3-day Digest", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const tasks = createSampleTasks();
    const dashboardData = createSampleDashboard(tasks);
    const sampleConfig = createSampleConfig();
    const putConfigPayloads: Array<Record<string, unknown>> = [];
    const telegramTestPayloads: Array<Record<string, unknown>> = [];
    let digestItems = createSampleDigestItems();
    const pagedTraces = createSamplePagedTraces();
    const aiSurfaces = createSampleAiSurfaces();

    const telemetrySummary: TelemetrySummary = {
      month: "2026-12",
      total_traces: 17,
      error_count: 0,
      avg_latency_ms: 280,
      p95_latency_ms: 540,
      total_tokens_in: 9999,
      total_tokens_out: 1111,
      total_cost_usd: 0.25,
      monthly_budget_usd: 5.0,
      projected_monthly_cost_usd: 0.75,
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.3" });
      }
      if (url.endsWith("/api/v1/dashboard")) {
        return jsonResponse(dashboardData);
      }
      if (url.includes("/api/v1/tasks")) {
        return jsonResponse(tasks);
      }
      if (url.endsWith("/api/v1/agent-config") && (!init?.method || init.method === "GET")) {
        return jsonResponse(sampleConfig);
      }
      if (url.endsWith("/api/v1/agent-config") && init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        putConfigPayloads.push(body);
        return jsonResponse({ ...sampleConfig, ...body });
      }
      if (url.endsWith("/api/v1/agent-config/test-connection") && init?.method === "POST") {
        return jsonResponse({
          ok: true,
          provider: "gemini",
          model: "gemini-2.5-flash",
          latency_ms: 142,
          message: "Kết nối thành công tới Google Gemini.",
        });
      }
      if (url.endsWith("/api/v1/agent-config/test-telegram") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        telegramTestPayloads.push(body);
        return jsonResponse({
          ok: true,
          bot_username: "corbenix_bot",
          latency_ms: 185,
          message: "Kết nối Telegram Bot thành công.",
        });
      }
      if (url.endsWith("/api/v1/agent-config/sandbox-test") && init?.method === "POST") {
        return jsonResponse({
          ok: true,
          provider: "gemini",
          model: "gemini-2.5-flash",
          latency_ms: 215,
          reply_text: "Tôi là Trợ lý Corbenix, sẵn sàng hỗ trợ sắp xếp công việc cho bạn.",
        });
      }
      if (url.includes("/api/v1/digest/") && url.endsWith("/toggle-save") && init?.method === "POST") {
        const id = url.split("/api/v1/digest/")[1].replace("/toggle-save", "");
        digestItems = digestItems.map((d) =>
          d.id === id ? { ...d, is_saved: !d.is_saved } : d
        );
        return jsonResponse(digestItems.find((d) => d.id === id));
      }
      if (url.includes("/api/v1/digest/") && url.endsWith("/mark-read") && init?.method === "POST") {
        const id = url.split("/api/v1/digest/")[1].replace("/mark-read", "");
        digestItems = digestItems.map((d) => (d.id === id ? { ...d, is_read: true } : d));
        return jsonResponse(digestItems.find((d) => d.id === id));
      }
      if (url.includes("/api/v1/digest")) {
        const resp: DigestFeedResponse = {
          items: digestItems,
          selected_date: "2026-12-06",
          available_dates: ["2026-12-06", "2026-12-05", "2026-12-04"],
          saved_count: digestItems.filter((d) => d.is_saved).length,
          retention_days: 3,
        };
        return jsonResponse(resp);
      }
      if (url.includes("/api/v1/telemetry/summary")) {
        return jsonResponse(telemetrySummary);
      }
      if (url.includes("/api/v1/telemetry/ai-surfaces")) {
        return jsonResponse(aiSurfaces);
      }
      if (url.includes("/api/v1/telemetry/traces/paged")) {
        const pageNum = url.includes("page=2") ? 2 : 1;
        return jsonResponse(pagedTraces[pageNum]);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderApp();
    expect(await screen.findByRole("region", { name: /Bảng công việc 4 cột/i })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });

    // 1. Tab AI Agent — 4 streamlined sub-tabs inside 1 card
    fireEvent.click(within(nav).getByRole("button", { name: /^AI Agent/i }));
    expect(await screen.findByPlaceholderText("AIza••••9xQ")).toBeInTheDocument();

    const subTablist = screen.getByRole("tablist", { name: /Mục cấu hình AI Agent/i });
    const subTabLabels = within(subTablist)
      .getAllByRole("tab")
      .map((t) => t.textContent?.trim());
    expect(subTabLabels).toEqual([
      "Mô hình & API",
      "Hành vi & Lịch",
      "Kết nối & Công cụ",
      "Kiểm tra nhanh",
    ]);

    // Mô hình & API has compact Backup chain + collapsed STT/Embedding toggle
    expect(screen.getByText(/^Nguồn dự phòng$/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Chuyển giọng nói \(STT\)/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Giọng nói \(STT\) & Tìm kiếm ngữ nghĩa/i }));
    expect(screen.getByLabelText(/Chuyển giọng nói \(STT\)/i)).toBeInTheDocument();

    // Hành vi & Lịch omits obsolete first-step toggle
    fireEvent.click(within(subTablist).getByRole("tab", { name: /Hành vi & Lịch/i }));
    expect(screen.queryByText(/Tự gợi ý bước khởi động 2–5 phút/i)).not.toBeInTheDocument();

    // Kết nối & Công cụ: Telegram quick config + test + tool_integrations
    fireEvent.click(within(subTablist).getByRole("tab", { name: /Kết nối & Công cụ/i }));
    fireEvent.click(screen.getByLabelText(/Bật Telegram Bot/i));
    fireEvent.change(screen.getByLabelText(/^Chat ID$/i), { target: { value: "99887766" } });
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra Telegram/i }));
    expect(await screen.findByText(/Kết nối Telegram Bot thành công.*@corbenix_bot/i)).toBeInTheDocument();
    expect(telegramTestPayloads[0]).toMatchObject({ chat_id: "99887766" });

    // Toggle a tool and add a custom tool with WBR-01 URL validation
    fireEvent.click(screen.getByLabelText(/Bật hoặc tắt Lọc & Tóm tắt Bảng tin/i));
    fireEvent.click(screen.getByRole("button", { name: /^Thêm công cụ$/i }));
    fireEvent.change(screen.getByLabelText(/Tên công cụ/i), { target: { value: "Webhook Ghi chú" } });
    fireEvent.change(screen.getByLabelText(/Endpoint URL/i), {
      target: { value: "javascript:alert(1)" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Xác nhận thêm/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/http:\/\/ hoặc https:\/\//i);

    fireEvent.change(screen.getByLabelText(/Endpoint URL/i), {
      target: { value: "https://example.com/hook" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Xác nhận thêm/i }));
    expect(screen.getByText("Webhook Ghi chú")).toBeInTheDocument();

    // Kiểm tra nhanh
    fireEvent.click(within(subTablist).getByRole("tab", { name: /Kiểm tra nhanh/i }));
    fireEvent.click(screen.getByRole("button", { name: /Chạy thử agent/i }));
    expect(
      await screen.findByText(/Tôi là Trợ lý Corbenix, sẵn sàng hỗ trợ sắp xếp công việc/i)
    ).toBeInTheDocument();

    // Unified save preserves omitted keys and sends telegram & tool_integrations
    fireEvent.click(screen.getByRole("button", { name: /Lưu cấu hình/i }));
    await waitFor(() => {
      expect(putConfigPayloads).toHaveLength(1);
    });
    expect(putConfigPayloads[0].primary_api_key).toBeUndefined();
    expect(putConfigPayloads[0].telegram_bot_token).toBeUndefined();
    expect(putConfigPayloads[0].telegram_enabled).toBe(true);
    expect(putConfigPayloads[0].telegram_chat_id).toBe("99887766");
    expect((putConfigPayloads[0].tool_integrations as unknown[]).length).toBe(6);

    // 2. Tab Bảng tin: 3-day retention copy + decluttered grid cards (takeaways inside modal only)
    fireEvent.click(within(nav).getByRole("button", { name: /^Bảng tin/i }));
    expect(await screen.findByText(/Tin chưa lưu tự xóa sau 3 ngày/i)).toBeInTheDocument();
    const firstCard = (await screen.findByText(/Tách luồng SQL xác định/i)).closest("article")!;
    expect(within(firstCard).queryByText(/Điểm cốt lõi/i)).not.toBeInTheDocument();
    expect(within(firstCard).queryByText(/^AI & Mô hình$/i)).not.toBeInTheDocument();

    // Opening DigestReaderModal displays full Điểm cốt lõi takeaways cleanly
    fireEvent.click(within(firstCard).getByRole("button", { name: /Đọc nhanh/i }));
    const readerModal = await screen.findByRole("dialog", { name: /Tách luồng SQL xác định/i });
    expect(within(readerModal).getByText(/^Điểm cốt lõi$/i)).toBeInTheDocument();
    fireEvent.click(within(readerModal).getByRole("button", { name: /Đóng trình đọc bản tin/i }));

    // 3. Tab Giám sát: Balanced Pass/Fail + Master-Detail single card & Mở cấu hình button
    fireEvent.click(within(nav).getByRole("button", { name: /^Giám sát/i }));
    expect(await screen.findByText(/Thành công: 17 lượt \(100%\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Lỗi: 0 lượt/i)).toBeInTheDocument();
    expect(screen.queryByText(/Phiên agent cục bộ/i)).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(
      new RegExp("t\\u00e1c t\\u1eed|t\\u00e1c nh\\u00e2n", "i")
    );

    const surfacesSection = await screen.findByRole("region", {
      name: /Các vùng dùng AI trong hệ thống/i,
    });
    const surfaceListbox = await within(surfacesSection).findByRole("listbox", {
      name: /Danh sách các vùng dùng AI/i,
    });
    const firstOption = within(surfaceListbox).getByRole("option", {
      name: /Nhập nhanh & Tách việc/i,
    });
    expect(firstOption).toHaveAttribute("aria-selected", "true");
    // Detail panel automatically shows metrics for first surface
    expect(within(surfacesSection).getByText(/340 ms/i)).toBeInTheDocument();
    expect(within(surfacesSection).getByText(/8 lượt \(100%\)/i)).toBeInTheDocument();

    // Clicking another left row switches right detail panel immediately
    const searchOption = within(surfaceListbox).getByRole("option", {
      name: /Tìm kiếm ngữ nghĩa/i,
    });
    fireEvent.click(searchOption);
    expect(searchOption).toHaveAttribute("aria-selected", "true");
    expect(within(surfacesSection).getByText(/85 ms/i)).toBeInTheDocument();
    expect(within(surfacesSection).getByText(/14 lượt \(100%\)/i)).toBeInTheDocument();

    // Bottom 15-row paginated accordion still renders when clicked
    fireEvent.click(screen.getByRole("button", { name: /Lịch sử hoạt động/i }));
    expect(await screen.findByText("1,250 / 340")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Trang sau/i }));
    expect(await screen.findByText("inbox / extract_16")).toBeInTheDocument();

    // Toggleable AI surfaces section collapses & expands cleanly
    const toggleSurfacesBtn = within(surfacesSection).getByRole("button", {
      name: /^Thu gọn$/i,
    });
    fireEvent.click(toggleSurfacesBtn);
    expect(within(surfacesSection).queryByRole("listbox")).not.toBeInTheDocument();
    fireEvent.click(within(surfacesSection).getByRole("button", { name: /^Mở chi tiết$/i }));
    expect(within(surfacesSection).getByRole("listbox")).toBeInTheDocument();

    // Quick jump Mở cấu hình button navigates to AI Agent
    fireEvent.click(within(surfacesSection).getByRole("button", { name: /Mở cấu hình/i }));
    expect(await screen.findByRole("tablist", { name: /Mục cấu hình AI Agent/i })).toBeInTheDocument();

    assertNoBannedJargonAndNoMonoNumbers(container);
  });
});
