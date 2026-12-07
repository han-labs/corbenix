import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentStationView } from "../components/AgentStationView";
import { MonitorView } from "../components/MonitorView";
import type {
  AiSurfacesResponse,
  PagedAgentTracesResponse,
  TelemetrySummary,
  WatchdogConfig,
  WatchdogConfigUpdateInput,
  WatchdogTestAlertResponse,
  WatcherSessionSummary,
} from "../types/corbenix";

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Contract v3.4 — Dedicated Trạm Agent & Balanced Pass/Fail Master-Detail Monitor (T-030 / T-032)", () => {
  beforeEach(() => {
    window.localStorage.setItem("corbenix_api_token", "test-token");
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("manages AgentStationView config toggles, numeric spam limits, save persistence, test-alert preview, and collapsed quick guide", async () => {
    let currentConfig: WatchdogConfig = {
      telegram_alerts_enabled: true,
      watch_codex: true,
      watch_antigravity: true,
      notify_done: true,
      notify_waiting_approval: true,
      notify_error: true,
      notify_stalled: true,
      stall_minutes: 10,
      long_command_stall_minutes: 25,
      cooldown_seconds: 180,
      updated_at: "2026-12-07T08:00:00Z",
    };
    const putPayloads: WatchdogConfigUpdateInput[] = [];
    const testAlertPayloads: Array<{ tool_name: string }> = [];
    const dismissedKeys: string[] = [];

    const liveSessions: WatcherSessionSummary[] = [
      {
        id: "ws-1",
        tool_name: "Codex",
        session_key: "codex:corbenix:1",
        project_name: "corbenix",
        status: "running",
        summary: "Đang hoàn tất kiểm thử giao diện",
        last_heartbeat_at: "2026-12-07T08:45:00Z",
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.includes("/api/v1/watchdog/config") && method === "GET") {
          return jsonResponse(currentConfig);
        }
        if (url.includes("/api/v1/watchdog/config") && method === "PUT") {
          const body = JSON.parse(String(init?.body ?? "{}")) as WatchdogConfigUpdateInput;
          putPayloads.push(body);
          currentConfig = { ...body, updated_at: "2026-12-07T08:46:00Z" };
          return jsonResponse(currentConfig);
        }
        if (url.includes("/api/v1/watchdog/test-alert") && method === "POST") {
          const body = JSON.parse(String(init?.body ?? "{}")) as { tool_name: string };
          testAlertPayloads.push(body);
          const resp: WatchdogTestAlertResponse = {
            ok: true,
            delivered: false,
            message: "Đã tạo bản xem trước thông báo thử (Telegram chưa bật trên máy test).",
            preview_text:
              "🤖 Trạm Agent · Antigravity\nDự án: corbenix\nTrạng thái: Chờ duyệt quyền",
          };
          return jsonResponse(resp);
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderWithQuery(
      <AgentStationView
        watcherSessions={liveSessions}
        watcherConnectionState="connected"
        onDismissWatcherSession={(key) => dismissedKeys.push(key)}
      />
    );

    expect(screen.getByRole("heading", { name: /^Trạm Agent$/i })).toBeInTheDocument();
    expect(screen.getByText("Kết nối trực tiếp")).toBeInTheDocument();
    expect(screen.getByText("1 phiên")).toBeInTheDocument();
    expect(screen.getByText(/Đang hoàn tất kiểm thử giao diện/i)).toBeInTheDocument();

    // Dismiss active session invokes callback cleanly
    fireEvent.click(screen.getByRole("button", { name: /^Xóa$/i }));
    expect(dismissedKeys).toEqual(["codex:corbenix:1"]);

    // Wait for config fetch & toggle sources/events/thresholds
    const stallInput = (await screen.findByLabelText(
      /Ngưỡng nghi dừng \(phút\)/i
    )) as HTMLInputElement;
    expect(stallInput.value).toBe("10");

    fireEvent.click(screen.getByLabelText(/Nghi tạm dừng/i));
    fireEvent.change(stallInput, { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText(/Giãn cách nhắc lại \(giây\)/i), {
      target: { value: "240" },
    });

    fireEvent.click(screen.getByRole("button", { name: /^Lưu cấu hình$/i }));
    expect(
      await screen.findByText(/Đã lưu cấu hình theo dõi và cảnh báo Telegram/i)
    ).toBeInTheDocument();
    expect(putPayloads).toHaveLength(1);
    expect(putPayloads[0]).toMatchObject({
      telegram_alerts_enabled: true,
      watch_codex: true,
      watch_antigravity: true,
      notify_stalled: false,
      stall_minutes: 15,
      cooldown_seconds: 240,
    });

    // Test alert sends selected tool_name and shows preview card
    fireEvent.change(screen.getByLabelText(/Chọn công cụ gửi thử/i), {
      target: { value: "antigravity" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Gửi thử Telegram$/i }));
    expect(
      await screen.findByText(/🤖 Trạm Agent · Antigravity/i)
    ).toBeInTheDocument();
    expect(testAlertPayloads).toEqual([{ tool_name: "antigravity" }]);

    // Quick guide is collapsed by default & expands without .font-mono or legacy terms
    const guideBtn = screen.getByRole("button", { name: /Kết nối nhanh/i });
    expect(guideBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/hook_bridge\.py/i)).not.toBeInTheDocument();
    fireEvent.click(guideBtn);
    expect(guideBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/hook_bridge\.py/i)).toBeInTheDocument();
    expect(container.querySelector(".font-mono")).toBeNull();
    expect(container.textContent).not.toMatch(
      new RegExp("t\\u00e1c t\\u1eed|t\\u00e1c nh\\u00e2n", "i")
    );
  });

  it("renders balanced PASS + FAIL summary/KPIs and Master-Detail single-card AI surface switching", async () => {
    const onOpenAgentConfig = vi.fn();

    const summaryPayload: TelemetrySummary = {
      month: "2026-12",
      total_traces: 20,
      success_count: 17,
      success_rate_pct: 85,
      error_count: 3,
      avg_latency_ms: 310,
      p95_latency_ms: 680,
      total_tokens_in: 12000,
      total_tokens_out: 2400,
      total_cost_usd: 0.42,
      monthly_budget_usd: 5,
      projected_monthly_cost_usd: 1.25,
    };

    const surfacesPayload: AiSurfacesResponse = {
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
          calls_this_month: 12,
          success_count: 11,
          success_rate_pct: 91.7,
          error_count: 1,
          avg_latency_ms: 290,
          cost_usd: 0.12,
          notes: "Bóc tách ý nhanh thành thẻ công việc.",
        },
        {
          id: "agent_chat",
          name: "Trò chuyện Liod",
          area_label: "AI Agent",
          provider: "openrouter",
          model: "claude-sonnet-4",
          status: "error",
          enabled: true,
          backup_count: 2,
          calls_this_month: 8,
          success_count: 6,
          success_rate_pct: 75,
          error_count: 2,
          avg_latency_ms: 480,
          cost_usd: 0.3,
          notes: "Ghi nhớ hội thoại và gọi công cụ bảng việc.",
        },
      ],
    };

    const pagedPayload: PagedAgentTracesResponse = {
      items: [
        {
          id: "tr-1",
          trace_id: "t-1",
          span_id: "s-1",
          parent_span_id: null,
          graph_name: "agent_chat",
          node_name: "respond",
          prompt_name: null,
          prompt_version: null,
          prompt_hash: null,
          status: "ok",
          latency_ms: 250,
          tokens_in: 400,
          tokens_out: 120,
          estimated_cost_usd: 0.01,
          provider: "gemini",
          model: "gemini-2.5-flash",
          created_at: "2026-12-07T08:00:00Z",
        },
        {
          id: "tr-2",
          trace_id: "t-2",
          span_id: "s-2",
          parent_span_id: null,
          graph_name: "agent_chat",
          node_name: "tool",
          prompt_name: null,
          prompt_version: null,
          prompt_hash: null,
          status: "error",
          latency_ms: 910,
          tokens_in: 300,
          tokens_out: 0,
          estimated_cost_usd: 0.005,
          provider: "openrouter",
          model: "claude-sonnet-4",
          created_at: "2026-12-07T08:05:00Z",
        },
      ],
      total: 2,
      page: 1,
      page_size: 15,
      total_pages: 1,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/telemetry/summary")) {
          return jsonResponse(summaryPayload);
        }
        if (url.includes("/api/v1/telemetry/ai-surfaces")) {
          return jsonResponse(surfacesPayload);
        }
        if (url.includes("/api/v1/telemetry/traces/paged")) {
          return jsonResponse(pagedPayload);
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderWithQuery(
      <MonitorView onOpenAgentConfig={onOpenAgentConfig} />
    );

    // Balanced Pass + Fail pills in top summary strip
    expect(await screen.findByText("Thành công: 17 lượt (85%)")).toBeInTheDocument();
    expect(screen.getByText("Lỗi: 3 lượt")).toBeInTheDocument();
    expect(
      screen.queryByText(new RegExp("Phiên (t\\u00e1c t\\u1eed|agent) cục bộ", "i"))
    ).not.toBeInTheDocument();

    // Expand KPIs shows balanced Pass, Fail, Latency/P95, Projected Cost
    fireEvent.click(screen.getByRole("button", { name: /Chi tiết chỉ số/i }));
    expect(screen.getByText(/Thành công \(Pass\)/i)).toBeInTheDocument();
    expect(screen.getByText("Tỷ lệ đạt: 85%")).toBeInTheDocument();
    expect(screen.getByText(/Lỗi \(Fail\)/i)).toBeInTheDocument();
    expect(screen.getByText(/P95: 680 ms/i)).toBeInTheDocument();

    // Master-Detail single card selects first row automatically
    const surfacesSection = screen.getByRole("region", {
      name: /Các vùng dùng AI trong hệ thống/i,
    });
    const listbox = within(surfacesSection).getByRole("listbox", {
      name: /Danh sách các vùng dùng AI/i,
    });
    const firstOpt = within(listbox).getByRole("option", {
      name: /Nhập nhanh & Tách việc/i,
    });
    const secondOpt = within(listbox).getByRole("option", {
      name: /Trò chuyện Liod/i,
    });
    expect(firstOpt).toHaveAttribute("aria-selected", "true");
    expect(within(surfacesSection).getByText("11 lượt (91.7%)")).toBeInTheDocument();
    expect(within(surfacesSection).getByText("290 ms")).toBeInTheDocument();

    // Clicking second row updates right detail panel immediately
    fireEvent.click(secondOpt);
    expect(secondOpt).toHaveAttribute("aria-selected", "true");
    expect(firstOpt).toHaveAttribute("aria-selected", "false");
    expect(within(surfacesSection).getByText("6 lượt (75%)")).toBeInTheDocument();
    expect(within(surfacesSection).getByText("2 lượt")).toBeInTheDocument();
    expect(within(surfacesSection).getByText("480 ms")).toBeInTheDocument();
    expect(within(surfacesSection).getByText("2 nguồn")).toBeInTheDocument();
    expect(
      within(surfacesSection).getByText(/Ghi nhớ hội thoại và gọi công cụ bảng việc/i)
    ).toBeInTheDocument();

    fireEvent.click(within(surfacesSection).getByRole("button", { name: /Mở cấu hình/i }));
    expect(onOpenAgentConfig).toHaveBeenCalledTimes(1);

    // Toggle collapse / expand on Các vùng dùng AI trong hệ thống
    const toggleSurfacesBtn = within(surfacesSection).getByRole("button", {
      name: /^Thu gọn$/i,
    });
    expect(toggleSurfacesBtn).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggleSurfacesBtn);
    expect(
      within(surfacesSection).getByRole("button", { name: /^Mở chi tiết$/i })
    ).toHaveAttribute("aria-expanded", "false");
    expect(within(surfacesSection).queryByRole("listbox")).not.toBeInTheDocument();
    fireEvent.click(
      within(surfacesSection).getByRole("button", { name: /^Mở chi tiết$/i })
    );
    expect(within(surfacesSection).getByRole("listbox")).toBeInTheDocument();

    // Collapsed history opens with both Thành công and Lỗi badges
    fireEvent.click(screen.getByRole("button", { name: /Lịch sử hoạt động/i }));
    expect(await screen.findByText("agent_chat / respond")).toBeInTheDocument();
    expect(screen.getByText("agent_chat / tool")).toBeInTheDocument();

    expect(container.querySelector(".font-mono")).toBeNull();
  });
});
