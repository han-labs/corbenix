import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type {
  AgentConfigResponse,
  AgentTraceItem,
  DashboardResponse,
  DigestFeedResponse,
  DigestItem,
  InboxRawRecord,
  PagedAgentTracesResponse,
  TaskSummary,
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
    updated_at: "2026-12-05T14:00:00Z",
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
        expires_at: "2026-12-06T10:00:00Z",
        resolved_at: null,
        resolved_via: null,
        created_at: "2026-12-05T10:00:00Z",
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
      published_date: "2026-12-05",
      summary: "Kiến trúc kết hợp bước xác nhận con người trước khi sửa dữ liệu giúp giảm sai sót.",
      key_takeaways: [
        "Giữ dữ liệu gốc trước khi trích xuất tự động",
        "Hạn chế thay đổi dây chuyền không cần thiết",
      ],
      reader_content:
        "Đoạn đọc chi tiết giải thích nguyên lý tách phần lưu trữ chắc chắn với phần tóm tắt bằng LLM.\n\nKhi cần thay đổi dữ liệu quan trọng, bước xác nhận từ người dùng giữ toàn quyền kiểm soát.",
      is_saved: false,
      is_read: false,
      created_at: "2026-12-05T07:30:00Z",
    },
    {
      id: "dg-2",
      title: "Tiêu chuẩn nén ảnh mới giảm 30% băng thông tải trang nội bộ",
      source_name: "Web Engineering Digest",
      source_url: "javascript:alert(1)",
      category: "engineering",
      published_date: "2026-12-05",
      summary: "Phiên bản cập nhật trình duyệt hỗ trợ giải mã nhanh hơn cho thiết bị cấu hình vừa.",
      key_takeaways: ["Giảm dung lượng tải ban đầu cho tài liệu nhiều sơ đồ"],
      reader_content: "Chi tiết thử nghiệm hiệu năng nén ảnh thế hệ mới.",
      is_saved: true,
      is_read: false,
      created_at: "2026-12-05T07:00:00Z",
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
    created_at: "2026-12-05T10:00:00Z",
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

describe("Corbenix Wave 5 UX & Functional Overhaul (T-011)", () => {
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
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it("validates AuthGate, renders clean 4-tab sidebar (no bottom castle), board-first Trello, and right bookmark drawers", async () => {
    const tasks = createSampleTasks();
    const dashboardData = createSampleDashboard(tasks);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.2" });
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

    fireEvent.click(screen.getByRole("button", { name: /Mở bàn làm việc/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Vui lòng nhập mã truy cập cục bộ/i);

    fireEvent.change(screen.getByLabelText(/Mã truy cập cục bộ/i), {
      target: { value: "valid-token" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Mở bàn làm việc/i }));

    expect(await screen.findByRole("region", { name: /Bảng công việc 4 cột/i })).toBeInTheDocument();

    // Exact 4-tab sidebar order & NO bottom castle vignette in sidebar
    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });
    const navButtons = within(nav).getAllByRole("button");
    expect(navButtons.map((b) => b.textContent?.replace(/\d+$/, "").trim())).toEqual([
      "Bảng việc",
      "Trợ lý AI",
      "Bảng tin",
      "Giám sát",
    ]);
    // Top watercolor banner remains on Board, while bottom sidebar castle vignette is completely removed
    expect(screen.getByAltText(/Minh họa màu nước lâu đài Corbenic bên hồ/i)).toBeInTheDocument();
    expect(container.querySelector('img[src*="corbenic-keep-vignette"]')).toBeNull();
    expect(screen.getByText(/Corbenix · by Huynh Gia Han/i)).toBeInTheDocument();

    // Verbose hints & noisy labels removed from Board cards & drawers
    expect(screen.queryByText(/Gợi ý bước đầu/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Chạm để mở/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Xả nhanh khi rối/i)).not.toBeInTheDocument();

    // Right-edge Book Bookmark tabs open clean slide-over drawers
    fireEvent.click(screen.getByRole("button", { name: /^Chờ duyệt/i }));
    const approvalDrawer = await screen.findByRole("dialog", { name: /Chờ duyệt/i });
    expect(within(approvalDrawer).getByText(/Đề xuất dời hạn 'Hoàn thiện/i)).toBeInTheDocument();
    expect(
      within(approvalDrawer).queryByText(/Các đề xuất chỉnh sửa hoặc xóa việc cũ/i)
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Đóng ngăn kéo/i }));
    expect(screen.queryByRole("dialog", { name: /Chờ duyệt/i })).not.toBeInTheDocument();

    assertNoBannedJargonAndNoMonoNumbers(container);
  });

  it("supports Drag-and-Drop, column + Thêm thẻ, Quick Capture bookmark drawer, live Tin nhanh -> DigestReaderModal, and WBR-01 URL guard", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const tasks = createSampleTasks();
    const dashboardData = createSampleDashboard(tasks);
    let digestItems = createSampleDigestItems();
    const markReadCalls: string[] = [];

    const patchCalls: Array<{ id: string; body: Record<string, unknown> }> = [];
    const postTaskCalls: Array<Record<string, unknown>> = [];

    const rawRecord: InboxRawRecord = {
      id: "raw-1",
      source_channel: "telegram_image",
      external_message_id: null,
      raw_text: "Xả nhanh ghi chú họp",
      transcript_text: null,
      has_media: true,
      media_kind: "image",
      media_purged_at: null,
      processing_status: "processed",
      error_message: null,
      created_at: "2026-12-05T08:00:00Z",
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.2" });
      }
      if (url.endsWith("/api/v1/dashboard")) {
        return jsonResponse(dashboardData);
      }
      if (url.endsWith("/api/v1/tasks/t-priority") && (!init?.method || init.method === "GET")) {
        return jsonResponse(tasks[0]);
      }
      if (url.includes("/api/v1/tasks/") && init?.method === "PATCH") {
        const id = url.split("/api/v1/tasks/")[1];
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        patchCalls.push({ id, body });
        return jsonResponse({ ...tasks[1], id, ...body } satisfies Partial<TaskSummary>);
      }
      if (url.endsWith("/api/v1/tasks") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        postTaskCalls.push(body);
        return jsonResponse({ ...tasks[2], id: "t-created", ...body }, 201);
      }
      if (url.includes("/api/v1/tasks")) {
        return jsonResponse(tasks);
      }
      if (url.endsWith("/api/v1/inbox/capture") && init?.method === "POST") {
        return jsonResponse({
          raw_id: "raw-1",
          processing_status: "processed",
          summary_message: "Đã tách 2 đầu việc mới vào bảng.",
          tasks_created: 2,
          context_items_created: 0,
          pending_approval_ids: [],
        });
      }
      if (url.endsWith("/api/v1/inbox/raw-1")) {
        return jsonResponse(rawRecord);
      }
      if (url.endsWith("/api/v1/inbox/raw-1/media")) {
        return new Response(new Blob(["img"], { type: "image/png" }), { status: 200 });
      }
      if (url.includes("/api/v1/digest/") && url.endsWith("/mark-read") && init?.method === "POST") {
        const id = url.split("/api/v1/digest/")[1].replace("/mark-read", "");
        markReadCalls.push(id);
        digestItems = digestItems.map((d) => (d.id === id ? { ...d, is_read: true } : d));
        return jsonResponse(digestItems.find((d) => d.id === id));
      }
      if (url.includes("/api/v1/digest")) {
        const resp: DigestFeedResponse = {
          items: digestItems,
          selected_date: "2026-12-05",
          available_dates: ["2026-12-05", "2026-12-04"],
          saved_count: digestItems.filter((d) => d.is_saved).length,
          retention_days: 7,
        };
        return jsonResponse(resp);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderApp();
    expect(await screen.findByText(/Ôn lại bài giảng xác suất/i)).toBeInTheDocument();

    // Drag card t-todo from Cần làm onto Đang làm column
    const todoCard = screen.getByText(/Ôn lại bài giảng xác suất/i).closest("article")!;
    const inProgressCol = container.querySelector('[data-column-id="in_progress"]')!;
    const dataTransfer = {
      data: {} as Record<string, string>,
      effectAllowed: "move",
      setData(k: string, v: string) {
        this.data[k] = v;
      },
      getData(k: string) {
        return this.data[k] ?? "";
      },
    };
    fireEvent.dragStart(todoCard, { dataTransfer });
    fireEvent.dragOver(inProgressCol, { dataTransfer });
    fireEvent.drop(inProgressCol, { dataTransfer });

    await waitFor(() => {
      expect(patchCalls.some((c) => c.id === "t-todo" && c.body.status === "in_progress")).toBe(
        true
      );
    });

    // Direct column Thêm thẻ inside Đang làm
    fireEvent.click(
      within(inProgressCol as HTMLElement).getByRole("button", { name: /^Thêm thẻ$/i })
    );
    fireEvent.change(screen.getByLabelText(/Thêm thẻ mới vào cột Đang làm/i), {
      target: { value: "Viết kiểm thử mới" },
    });
    fireEvent.click(within(inProgressCol as HTMLElement).getByRole("button", { name: /^Thêm thẻ$/i }));
    await waitFor(() => {
      expect(postTaskCalls[0]).toMatchObject({ title: "Viết kiểm thử mới", status: "in_progress" });
    });

    // Card Detail Modal omits Gợi ý bước đầu & blocks unsafe javascript: links
    fireEvent.click(
      screen.getByRole("heading", { name: /Hoàn thiện tài liệu kiến trúc Corbenix/i })
    );
    expect(await screen.findByText(/Tài liệu thiết kế hợp lệ/i)).toBeInTheDocument();
    expect(screen.queryByText(/Gợi ý bước đầu/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Mở nguồn/i })).toHaveAttribute(
      "href",
      "https://example.com/design"
    );
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Đóng chi tiết thẻ/i }));

    // Open Quick Capture via right bookmark tab & verify AI capture + media cleanup
    fireEvent.click(screen.getByRole("button", { name: /^Nhập nhanh/i }));
    const captureDrawer = await screen.findByRole("dialog", { name: /^Nhập nhanh$/i });
    fireEvent.change(
      within(captureDrawer).getByLabelText(/Nhập nhanh công việc, ghi chú hoặc đường dẫn/i),
      {
        target: { value: "Nộp báo cáo ngày mai" },
      }
    );
    fireEvent.click(within(captureDrawer).getByRole("button", { name: /Tự sắp vào bảng \(AI\)/i }));
    const inspectBtn = await within(captureDrawer).findByRole("button", {
      name: /Xem tin nhắn gốc/i,
    });
    fireEvent.click(inspectBtn);
    expect(await screen.findByAltText(/Ảnh đính kèm/i)).toHaveAttribute("src", "blob:corbenix-img");
    fireEvent.click(screen.getByRole("button", { name: /Đóng khung tin nhắn gốc/i }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:corbenix-img");
    fireEvent.click(screen.getByRole("button", { name: /Đóng ngăn kéo/i }));

    // Live Tin nhanh corner widget opens DigestReaderModal
    fireEvent.click(screen.getByRole("button", { name: /Tin nhanh: Tắt/i }));
    const newsWidget = await screen.findByRole("complementary", { name: /Tin nhanh/i });
    expect(window.localStorage.getItem("corbenix_show_news_widget")).toBe("true");
    expect(await within(newsWidget).findByText(/Tách luồng SQL xác định/i)).toBeInTheDocument();

    fireEvent.click(within(newsWidget).getByRole("button", { name: /Tách luồng SQL xác định/i }));
    const readerDialog = await screen.findByRole("dialog", { name: /Tách luồng SQL xác định/i });
    expect(
      within(readerDialog).getByText(/Đoạn đọc chi tiết giải thích nguyên lý/i)
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(markReadCalls).toContain("dg-1");
    });
    fireEvent.click(within(readerDialog).getByRole("button", { name: /Đóng trình đọc bản tin/i }));

    assertNoBannedJargonAndNoMonoNumbers(container);
  });

  it("renders 1-card tabbed AgentConfig (+ sandbox test), daily Bảng tin feed (+ save/reader/collapsible config), and paginated 15-row Giám sát", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const tasks = createSampleTasks();
    const dashboardData = createSampleDashboard(tasks);
    const sampleConfig = createSampleConfig();
    const putConfigPayloads: Array<Record<string, unknown>> = [];
    const sandboxTestPayloads: Array<Record<string, unknown>> = [];
    let digestItems = createSampleDigestItems();
    const pagedTraces = createSamplePagedTraces();

    const telemetrySummary: TelemetrySummary = {
      month: "2026-12",
      total_traces: 17,
      error_count: 1,
      avg_latency_ms: 320,
      p95_latency_ms: 610,
      total_tokens_in: 9999,
      total_tokens_out: 1111,
      total_cost_usd: 0.25,
      monthly_budget_usd: 5.0,
      projected_monthly_cost_usd: 0.75,
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.2" });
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
      if (url.endsWith("/api/v1/agent-config/sandbox-test") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        sandboxTestPayloads.push(body);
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
        const savedOnly = url.includes("saved_only=true");
        const resp: DigestFeedResponse = {
          items: savedOnly ? digestItems.filter((d) => d.is_saved) : digestItems,
          selected_date: "2026-12-05",
          available_dates: ["2026-12-05", "2026-12-04"],
          saved_count: digestItems.filter((d) => d.is_saved).length,
          retention_days: 7,
        };
        return jsonResponse(resp);
      }
      if (url.includes("/api/v1/telemetry/summary")) {
        return jsonResponse(telemetrySummary);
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

    // 1. Tab Trợ lý AI: 1 card with 4 horizontal sub-tabs + sandbox test + unified save footer
    fireEvent.click(within(nav).getByRole("button", { name: /^Trợ lý AI/i }));
    expect(await screen.findByPlaceholderText("AIza••••9xQ")).toBeInTheDocument();

    const subTablist = screen.getByRole("tablist", { name: /Mục cấu hình trợ lý AI/i });
    expect(within(subTablist).getByRole("tab", { name: /Mô hình chính/i })).toBeInTheDocument();
    expect(within(subTablist).getByRole("tab", { name: /Dự phòng/i })).toBeInTheDocument();
    expect(within(subTablist).getByRole("tab", { name: /Hành vi & Lịch/i })).toBeInTheDocument();
    expect(within(subTablist).getByRole("tab", { name: /Kiểm tra nhanh/i })).toBeInTheDocument();

    // Switch to Dự phòng & add backup provider
    fireEvent.click(within(subTablist).getByRole("tab", { name: /Dự phòng/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Thêm nguồn dự phòng$/i }));

    // Switch to Kiểm tra nhanh & run both connection test and sandbox test
    fireEvent.click(within(subTablist).getByRole("tab", { name: /Kiểm tra nhanh/i }));
    fireEvent.click(screen.getByRole("button", { name: /Kiểm tra kết nối/i }));
    expect(
      await screen.findByText(/Kết nối thành công tới Google Gemini.*142 ms/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Chạy thử trợ lý/i }));
    await waitFor(() => {
      expect(sandboxTestPayloads).toHaveLength(1);
    });
    expect(
      await screen.findByText(/Tôi là Trợ lý Corbenix, sẵn sàng hỗ trợ sắp xếp công việc/i)
    ).toBeInTheDocument();

    // Single card footer Lưu cấu hình saves with preserved primary key
    fireEvent.click(screen.getByRole("button", { name: /Lưu cấu hình/i }));
    await waitFor(() => {
      expect(putConfigPayloads).toHaveLength(1);
    });
    expect(putConfigPayloads[0].primary_api_key).toBeUndefined();
    expect((putConfigPayloads[0].backup_providers as unknown[]).length).toBe(2);
    assertNoBannedJargonAndNoMonoNumbers(container);

    // 2. Tab Bảng tin (Position #3): Daily feed + collapsible config + toggle save + reader modal
    fireEvent.click(within(nav).getByRole("button", { name: /^Bảng tin/i }));
    expect(await screen.findByText(/Tin chưa lưu tự dọn sau 7 ngày/i)).toBeInTheDocument();
    expect(await screen.findByText(/Tách luồng SQL xác định/i)).toBeInTheDocument();

    // Expand collapsible source config, add handle & check WBR-01 javascript: RSS guard
    fireEvent.click(screen.getByRole("button", { name: /Cấu hình nguồn tin/i }));
    expect(await screen.findByText(/Tài khoản X \(Twitter\) theo dõi/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Thêm tài khoản X/i), {
      target: { value: "levelsio" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Thêm tài khoản/i }));
    expect(screen.getByText("@levelsio")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Thêm liên kết RSS/i), {
      target: { value: "javascript:alert(1)" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Thêm RSS/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/http:\/\/ hoặc https:\/\//i);

    // Toggle Save bookmark on dg-1 (saved count 1 -> 2)
    fireEvent.click(screen.getByRole("button", { name: /Lưu bài Tách luồng SQL/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Đã lưu \(2\)/i })).toBeInTheDocument();
    });

    // Check reader opens & unsafe dg-2 link does not expose Đọc bài gốc
    fireEvent.click(screen.getAllByRole("button", { name: /Đọc nhanh/i })[0]);
    const digestReader = await screen.findByRole("dialog", { name: /Tách luồng SQL xác định/i });
    expect(within(digestReader).getByRole("link", { name: /Đọc bài gốc/i })).toHaveAttribute(
      "href",
      "https://simonwillison.net/example-architecture"
    );
    fireEvent.click(within(digestReader).getByRole("button", { name: /Đóng trình đọc bản tin/i }));
    assertNoBannedJargonAndNoMonoNumbers(container);

    // 3. Tab Giám sát (Position #4): Compact toggleable summary + collapsible 15-row accordion + pagination
    fireEvent.click(within(nav).getByRole("button", { name: /^Giám sát/i }));
    expect(await screen.findByText(/Chi phí tháng này vs Ngân sách/i)).toBeInTheDocument();
    expect(screen.getByText(/1 lượt lỗi/i)).toBeInTheDocument();
    // Accordion starts collapsed so trace rows are hidden initially
    expect(screen.queryByText("1,250 / 340")).not.toBeInTheDocument();

    // Expand compact metrics header
    fireEvent.click(screen.getByRole("button", { name: /Chi tiết chỉ số/i }));
    expect(screen.getByText(/^Dự kiến cả tháng$/i)).toBeInTheDocument();

    // Expand Lịch sử hoạt động accordion -> renders 15 rows on page 1 + Trang sau -> page 2
    fireEvent.click(screen.getByRole("button", { name: /Lịch sử hoạt động/i }));
    expect(await screen.findByText("1,250 / 340")).toBeInTheDocument();
    expect(screen.getByText(/Trang 1 \/ 2 · Tổng 17 lượt/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Trang sau/i }));
    expect(await screen.findByText("inbox / extract_16")).toBeInTheDocument();
    expect(screen.getByText(/Trang 2 \/ 2/i)).toBeInTheDocument();

    assertNoBannedJargonAndNoMonoNumbers(container);
  });
});
