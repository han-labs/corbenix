import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type {
  AgentTraceItem,
  ContextItemSummary,
  DashboardResponse,
  InboxRawRecord,
  TaskSummary,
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
];

function assertNoBannedJargon(container: HTMLElement) {
  const text = container.textContent ?? "";
  for (const term of BANNED_JARGON) {
    expect(text).not.toMatch(new RegExp(term, "i"));
  }
}

function createTestDashboard(overrides?: Partial<DashboardResponse>): DashboardResponse {
  return {
    watchdog: {
      mode: "phase2_standby",
      sessions: [],
    },
    tier1: [
      {
        id: "t-1",
        raw_inbox_id: "raw-1",
        title: "Hoàn thiện tài liệu kiến trúc quý 4",
        description: "Khóa hợp đồng API và kiểm tra lược đồ cơ sở dữ liệu",
        life_area: "work",
        status: "open",
        due_at: "2026-12-06T10:00:00Z",
        is_important: true,
        tier1_pinned_at: "2026-12-05T08:00:00Z",
        inbox_unreviewed: true,
        first_step: "Mở docs/SPEC.md và kiểm tra lại phần API.",
        last_touched_at: "2026-12-05T09:00:00Z",
        completed_at: null,
        created_at: "2026-12-05T07:00:00Z",
        updated_at: "2026-12-05T09:00:00Z",
        context_pack: [
          {
            id: "ctx-1",
            title: "Hướng dẫn tối ưu pgvector HNSW",
            content: "Dùng m=16, ef_construction=64 cho vector 768 chiều.",
            source_url: "https://example.com/pgvector-guide",
            life_area: "work",
            score: 0.91,
          },
        ],
      },
    ],
    tier1_overflow_count: 2,
    alerts: {
      overload_days: [{ date: "2026-12-06", task_count: 3 }],
      stale_tasks: [
        {
          id: "t-stale",
          raw_inbox_id: null,
          title: "Gia hạn tên miền cá nhân",
          description: null,
          life_area: "personal_project",
          status: "open",
          due_at: null,
          is_important: false,
          tier1_pinned_at: null,
          inbox_unreviewed: false,
          first_step: null,
          last_touched_at: "2026-11-20T09:00:00Z",
          completed_at: null,
          created_at: "2026-11-20T09:00:00Z",
          updated_at: "2026-11-20T09:00:00Z",
        },
      ],
      completed_today: 2,
      open_total: 5,
    },
    tier2: {
      work: {
        count: 1,
        items: [
          {
            id: "t-2",
            raw_inbox_id: null,
            title: "Chuẩn bị ghi chú họp đầu tuần",
            description: null,
            life_area: "work",
            status: "open",
            due_at: "2026-12-08T02:00:00Z",
            is_important: false,
            tier1_pinned_at: null,
            inbox_unreviewed: false,
            first_step: null,
            last_touched_at: "2026-12-05T08:00:00Z",
            completed_at: null,
            created_at: "2026-12-05T08:00:00Z",
            updated_at: "2026-12-05T08:00:00Z",
          },
        ],
      },
      study: {
        count: 1,
        items: [
          {
            id: "t-study-1",
            raw_inbox_id: null,
            title: "Ôn lại bài giảng xác suất",
            description: "Chương 3 biến ngẫu nhiên",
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
          },
        ],
      },
      personal_project: { count: 1, items: [] },
      life: { count: 1, items: [] },
    },
    pending_approvals: [
      {
        id: "app-1",
        thread_id: "thread-abc",
        action_type: "reschedule_task",
        target_task_id: "t-1",
        proposed_payload: { due_at: "2026-12-09T10:00:00Z" },
        summary_text: "Đề xuất dời hạn 'Hoàn thiện tài liệu kiến trúc quý 4' sang 09/12",
        status: "pending",
        expires_at: "2026-12-06T10:00:00Z",
        resolved_at: null,
        resolved_via: null,
        created_at: "2026-12-05T10:00:00Z",
      },
    ],
    ...overrides,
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
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={qc}>
      <App />
    </QueryClientProvider>
  );
}

describe("Corbenix Calm Medieval-Vintage Dashboard (T-005B)", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    window.localStorage.clear();
    URL.createObjectURL = vi.fn(() => "blob:corbenix-mock-img");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it("validates AuthGate cleanly in Vietnamese, rejects 401, and unlocks the 5-item Castle-Slate sidebar", async () => {
    const dashboardData = createTestDashboard();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
      }
      if (url.endsWith("/api/v1/dashboard")) {
        const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization;
        if (authHeader === "Bearer valid-secret") {
          return jsonResponse(dashboardData);
        }
        return jsonResponse({ detail: "Invalid token" }, 401);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderApp();
    assertNoBannedJargon(container);

    // Empty submission fails client-side
    fireEvent.click(screen.getByRole("button", { name: /Mở bàn làm việc/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Vui lòng nhập mã truy cập cục bộ/i
    );

    // Invalid token shows 401 error without storing
    const tokenInput = screen.getByLabelText(/Mã truy cập cục bộ/i);
    fireEvent.change(tokenInput, { target: { value: "wrong-secret" } });
    fireEvent.click(screen.getByRole("button", { name: /Mở bàn làm việc/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Mã truy cập chưa hợp lệ/i);
    expect(window.localStorage.getItem("corbenix_api_token")).toBeNull();

    // Valid token unlocks Hôm nay view & 5 sidebar navigation items
    fireEvent.change(tokenInput, { target: { value: "valid-secret" } });
    fireEvent.click(screen.getByRole("button", { name: /Mở bàn làm việc/i }));

    expect(await screen.findByText(/3 việc ưu tiên hôm nay/i)).toBeInTheDocument();
    expect(window.localStorage.getItem("corbenix_api_token")).toBe("valid-secret");

    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });
    expect(within(nav).getByRole("button", { name: /^Hôm nay/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /^Tất cả việc/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /Chờ duyệt/i })).toHaveTextContent("1");
    expect(within(nav).getByRole("button", { name: /^Trạm tác tử/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /^Thống kê/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Corbenix · by Huynh Gia Han/i).length).toBeGreaterThan(0);

    assertNoBannedJargon(container);
  });

  it("hides conditional alert strip when empty and submits Hero Quick-Add (POST /tasks + AI 404 fallback)", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-secret");
    const cleanDashboard = createTestDashboard({
      alerts: { overload_days: [], stale_tasks: [], completed_today: 1, open_total: 1 },
      pending_approvals: [],
    });

    const createdPayloads: unknown[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
      }
      if (url.endsWith("/api/v1/dashboard")) {
        return jsonResponse(cleanDashboard);
      }
      if (url.endsWith("/api/v1/tasks") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        createdPayloads.push(body);
        return jsonResponse({ ...cleanDashboard.tier1[0], id: "t-created", ...body }, 201);
      }
      if (url.endsWith("/api/v1/inbox/capture") && init?.method === "POST") {
        return jsonResponse({ detail: "Not Found" }, 404);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderApp();
    expect(await screen.findByText(/3 việc ưu tiên hôm nay/i)).toBeInTheDocument();

    // Conditional alert strip must NOT render when overload_days and stale_tasks are empty
    expect(screen.queryByLabelText(/Cảnh báo lịch trình/i)).not.toBeInTheDocument();
    // Chờ duyệt badge must NOT show when pending_approvals is empty
    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });
    expect(within(nav).getByRole("button", { name: /Chờ duyệt/i })).toHaveTextContent(/^Chờ duyệt$/);

    // Quick-Add direct task creation
    const quickRegion = screen.getByRole("region", { name: /Thêm việc nhanh/i });
    const quickInput = within(quickRegion).getByLabelText(/Tên việc cần thêm hôm nay/i);
    fireEvent.change(quickInput, { target: { value: "Gửi biên bản họp cho nhóm" } });
    fireEvent.change(within(quickRegion).getByLabelText(/Mảng cuộc sống/i), {
      target: { value: "study" },
    });
    fireEvent.click(within(quickRegion).getByRole("button", { name: /^Quan trọng$/i }));
    fireEvent.click(within(quickRegion).getByRole("button", { name: /^Thêm việc$/i }));

    await waitFor(() => {
      expect(createdPayloads).toHaveLength(1);
    });
    expect(createdPayloads[0]).toMatchObject({
      title: "Gửi biên bản họp cho nhóm",
      life_area: "study",
      is_important: true,
    });

    // Switch to AI capture mode & confirm calm Vietnamese fallback on 404
    fireEvent.click(screen.getByRole("button", { name: /Tách nhanh nhiều việc \(AI\)/i }));
    fireEvent.change(screen.getByLabelText(/Nhập ghi chú tự do để trợ lý tách nhiều việc/i), {
      target: { value: "Mua cà phê, đọc sách 20 trang" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Tách & Lưu/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /tách nhiều việc tự động \(AI\) đang chờ kích hoạt/i
    );
    assertNoBannedJargon(container);
  });

  it("navigates across all 5 sidebar views, jumps from 4-area overview, creates context item, and cleans up image blobs", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-secret");
    const dashboardData = createTestDashboard();
    const openTasks: TaskSummary[] = [
      dashboardData.tier1[0],
      ...dashboardData.tier2.work.items,
      ...dashboardData.tier2.study.items,
    ];
    const doneTasks: TaskSummary[] = [
      {
        id: "t-done-1",
        raw_inbox_id: null,
        title: "Nộp đề cương tuần 1",
        description: null,
        life_area: "study",
        status: "done",
        due_at: null,
        is_important: false,
        tier1_pinned_at: null,
        inbox_unreviewed: false,
        first_step: null,
        last_touched_at: "2026-12-05T07:00:00Z",
        completed_at: "2026-12-05T09:00:00Z",
        created_at: "2026-12-04T07:00:00Z",
        updated_at: "2026-12-05T09:00:00Z",
      },
    ];
    const contextItems: ContextItemSummary[] = [];
    const createdContextPayloads: unknown[] = [];

    const rawRecord: InboxRawRecord = {
      id: "raw-1",
      source_channel: "telegram_image",
      external_message_id: "tg-42",
      raw_text: "Chụp lịch họp từ Telegram",
      transcript_text: null,
      has_media: true,
      media_kind: "image",
      media_purged_at: null,
      processing_status: "processed",
      error_message: null,
      created_at: "2026-12-05T08:15:00Z",
    };

    const telemetrySummary: TelemetrySummary = {
      month: "2026-12",
      total_traces: 8,
      error_count: 0,
      avg_latency_ms: 410,
      p95_latency_ms: 780,
      total_tokens_in: 12000,
      total_tokens_out: 2400,
      total_cost_usd: 0.14,
      monthly_budget_usd: 5.0,
      projected_monthly_cost_usd: 0.42,
      by_provider: [
        {
          provider: "gemini",
          model: "gemini-2.5-flash",
          calls: 8,
          tokens_in: 12000,
          tokens_out: 2400,
          cost_usd: 0.14,
        },
      ],
    };
    const traces: AgentTraceItem[] = [
      {
        id: "tr-1",
        trace_id: "trace-xyz-001",
        span_id: "span-1",
        parent_span_id: null,
        graph_name: "capture_graph",
        node_name: "extract_tasks",
        prompt_name: "task_extractor",
        prompt_version: "v1.0",
        prompt_hash: "abc123",
        status: "ok",
        latency_ms: 410,
        created_at: "2026-12-05T09:00:00Z",
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
      }
      if (url.endsWith("/api/v1/dashboard")) {
        return jsonResponse(dashboardData);
      }
      if (url.includes("/api/v1/tasks?status=done")) {
        return jsonResponse(doneTasks);
      }
      if (url.includes("/api/v1/tasks")) {
        return jsonResponse(openTasks);
      }
      if (url.endsWith("/api/v1/context-items") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        createdContextPayloads.push(body);
        const saved: ContextItemSummary = {
          id: "ctx-new",
          title: body.title,
          content: body.content ?? "",
          source_url: body.source_url ?? null,
          life_area: body.life_area ?? "work",
        };
        contextItems.push(saved);
        return jsonResponse(saved, 201);
      }
      if (url.includes("/api/v1/context-items")) {
        return jsonResponse(contextItems);
      }
      if (url.includes("/api/v1/rhythm/preview")) {
        return jsonResponse({
          kind: "morning",
          generated_at: "2026-12-05T08:00:00Z",
          message_text: "Chào buổi sáng! Hôm nay bạn có 3 việc ưu tiên.",
        });
      }
      if (url.endsWith("/api/v1/inbox/raw-1")) {
        return jsonResponse(rawRecord);
      }
      if (url.endsWith("/api/v1/inbox/raw-1/media")) {
        return new Response(new Blob(["img"], { type: "image/png" }), { status: 200 });
      }
      if (url.includes("/api/v1/approvals/app-1/resolve")) {
        return jsonResponse({ ...dashboardData.pending_approvals[0], status: "approved" });
      }
      if (url.includes("/api/v1/telemetry/summary")) {
        return jsonResponse(telemetrySummary);
      }
      if (url.includes("/api/v1/telemetry/traces")) {
        return jsonResponse(traces);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderApp();
    expect(await screen.findByText(/Hoàn thiện tài liệu kiến trúc quý 4/i)).toBeInTheDocument();

    // Open Tài liệu liên quan & Gợi ý bước đầu (2–5 phút)
    expect(screen.getByText(/Gợi ý bước đầu \(2–5 phút\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Tài liệu liên quan \(1\)/i }));
    expect(await screen.findByText(/Hướng dẫn tối ưu pgvector HNSW/i)).toBeInTheDocument();

    // Open Tóm tắt ngày modal
    fireEvent.click(screen.getByRole("button", { name: /Tóm tắt ngày/i }));
    expect(
      await screen.findByText(/Hôm nay bạn có 3 việc ưu tiên/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Đóng tóm tắt ngày/i }));

    // Open Xem tin nhắn gốc drawer & verify image blob + URL.revokeObjectURL cleanup
    fireEvent.click(
      screen.getByRole("button", { name: /Xem tin nhắn gốc của "Hoàn thiện tài liệu kiến trúc quý 4"/i })
    );
    const img = await screen.findByAltText(/Ảnh đính kèm của bản ghi raw-1/i);
    expect(img).toHaveAttribute("src", "blob:corbenix-mock-img");
    fireEvent.click(screen.getByRole("button", { name: /Đóng khung tin nhắn gốc/i }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:corbenix-mock-img");

    // Click Tổng quan 4 mảng -> Học tập to jump directly to filtered Tất cả việc
    const areasSection = screen.getByRole("region", { name: /Tổng quan 4 mảng/i });
    fireEvent.click(within(areasSection).getByRole("button", { name: /Học tập/i }));

    expect(
      await screen.findByRole("heading", { name: /^Tất cả việc$/i })
    ).toBeInTheDocument();
    expect(await screen.findByText(/Ôn lại bài giảng xác suất/i)).toBeInTheDocument();
    expect(screen.queryByText(/Chuẩn bị ghi chú họp đầu tuần/i)).not.toBeInTheDocument();

    // Switch status filter to Đã xong
    fireEvent.click(screen.getByRole("button", { name: /^Đã xong$/i }));
    expect(await screen.findByText(/Nộp đề cương tuần 1/i)).toBeInTheDocument();

    // Open + Thêm tài liệu ngữ cảnh & submit
    fireEvent.click(
      screen.getAllByRole("button", { name: /\+ Thêm tài liệu ngữ cảnh/i })[0]
    );
    fireEvent.change(screen.getByLabelText(/Tiêu đề/i), {
      target: { value: "Ghi chú bài tập xác suất" },
    });
    fireEvent.change(screen.getByLabelText(/Liên kết tham khảo/i), {
      target: { value: "https://example.com/notes" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Lưu tài liệu/i }));
    await waitFor(() => {
      expect(createdContextPayloads).toHaveLength(1);
    });
    assertNoBannedJargon(container);

    // Navigate to Chờ duyệt
    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });
    fireEvent.click(within(nav).getByRole("button", { name: /Chờ duyệt/i }));
    expect(
      await screen.findByText(/Đề xuất dời hạn 'Hoàn thiện tài liệu kiến trúc quý 4'/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Phê duyệt/i }));
    assertNoBannedJargon(container);

    // Navigate to Trạm tác tử
    fireEvent.click(within(nav).getByRole("button", { name: /^Trạm tác tử/i }));
    expect(
      await screen.findByText(/Trạm đang ở trạng thái chờ trung thực/i)
    ).toBeInTheDocument();
    assertNoBannedJargon(container);

    // Navigate to Thống kê
    fireEvent.click(within(nav).getByRole("button", { name: /^Thống kê/i }));
    expect(
      await screen.findByText(/Thống kê sử dụng & Ngân sách/i)
    ).toBeInTheDocument();
    expect(await screen.findByText(/capture_graph \/ extract_tasks/i)).toBeInTheDocument();
    assertNoBannedJargon(container);
  });
});
