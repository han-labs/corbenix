import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { useWatchdogWebSocket } from "../hooks/useWatchdogWebSocket";
import type {
  AgentConfigResponse,
  DashboardResponse,
  McpServerPingResponse,
  McpServersListResponse,
  McpToolsDiscoveryResponse,
  WatcherSessionSummary,
} from "../types/corbenix";

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly url: string;
  readyState = MockWebSocket.CONNECTING;
  sentMessages: string[] = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sentMessages.push(data);
  }

  close(code = 1000, reason = "") {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code, reason } as CloseEvent);
  }

  emitOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event("open"));
  }

  emitMessage(payload: unknown) {
    this.onmessage?.(
      new MessageEvent("message", { data: JSON.stringify(payload) })
    );
  }

  emitClose(code = 1006, reason = "network dropped") {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code, reason } as CloseEvent);
  }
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

function createMinimalDashboard(
  sessions: WatcherSessionSummary[] = []
): DashboardResponse {
  return {
    watchdog: {
      mode: sessions.length > 0 ? "active" : "phase2_standby",
      sessions,
    },
    tier1: [],
    tier1_overflow_count: 0,
    alerts: {
      overload_days: [],
      stale_tasks: [],
      completed_today: 0,
      open_total: 0,
    },
    tier2: {
      work: { count: 0, items: [] },
      study: { count: 0, items: [] },
      personal_project: { count: 0, items: [] },
      life: { count: 0, items: [] },
    },
    pending_approvals: [],
  };
}

function createSampleConfig(): AgentConfigResponse {
  return {
    primary_provider: "stub",
    primary_model: "stub-rules-v1",
    primary_base_url: null,
    primary_api_key_masked: null,
    has_primary_api_key: false,
    backup_providers: [],
    stt_provider: "stub",
    stt_model: "stub",
    stt_api_key_masked: null,
    has_stt_api_key: false,
    embedding_provider: "stub",
    embedding_model: "stub-hash-768",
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
    updated_at: "2026-12-06T04:00:00Z",
  };
}

function WatchdogHookHarness({ token }: { token: string }) {
  const { sessions, mode, connectionState } = useWatchdogWebSocket({
    enabled: Boolean(token),
    token,
  });
  return (
    <div>
      <span data-testid="ws-state">{connectionState}</span>
      <span data-testid="ws-mode">{mode}</span>
      <span data-testid="ws-count">{sessions.length}</span>
      <span data-testid="ws-keys">{sessions.map((s) => s.session_key).join(",")}</span>
    </div>
  );
}

describe("Phase 2 Live Watcher WebSocket & Two-Way MCP Registry (T-016)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    MockWebSocket.instances = [];
    vi.stubGlobal("WebSocket", MockWebSocket as unknown as typeof WebSocket);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("handles WebSocket snapshot, live upsert/remove, keepalive ping, backoff reconnect, and stops on 4401", () => {
    vi.useFakeTimers();
    render(<WatchdogHookHarness token="local-secret" />);

    expect(MockWebSocket.instances).toHaveLength(1);
    const ws1 = MockWebSocket.instances[0];
    expect(ws1.url).toContain("/api/v1/watchdog/ws?token=local-secret");

    act(() => {
      ws1.emitOpen();
    });
    expect(screen.getByTestId("ws-state")).toHaveTextContent("connected");

    // 25s keepalive sends literal "ping"
    act(() => {
      vi.advanceTimersByTime(25_000);
    });
    expect(ws1.sentMessages).toEqual(["ping"]);

    // snapshot -> session_update -> session_removed
    act(() => {
      ws1.emitMessage({
        type: "snapshot",
        mode: "phase2_standby",
        sessions: [],
      });
    });
    expect(screen.getByTestId("ws-count")).toHaveTextContent("0");

    act(() => {
      ws1.emitMessage({
        type: "session_update",
        session: {
          id: "w-1",
          tool_name: "Codex",
          session_key: "codex:corbenix:1",
          project_name: "corbenix",
          status: "running",
          summary: "Đang kiểm tra API",
          last_heartbeat_at: "2026-12-06T08:00:00Z",
        },
      });
    });
    expect(screen.getByTestId("ws-count")).toHaveTextContent("1");
    expect(screen.getByTestId("ws-mode")).toHaveTextContent("active");

    act(() => {
      ws1.emitMessage({
        type: "session_removed",
        session_key: "codex:corbenix:1",
      });
    });
    expect(screen.getByTestId("ws-count")).toHaveTextContent("0");
    expect(screen.getByTestId("ws-mode")).toHaveTextContent("phase2_standby");

    // Non-4401 close triggers backoff reconnect (1s first)
    act(() => {
      ws1.emitClose(1006, "dropped");
    });
    expect(screen.getByTestId("ws-state")).toHaveTextContent("reconnecting");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(MockWebSocket.instances).toHaveLength(2);

    // 4401 stops reconnect loop immediately
    const ws2 = MockWebSocket.instances[1];
    act(() => {
      ws2.emitClose(4401, "unauthorized");
    });
    expect(screen.getByTestId("ws-state")).toHaveTextContent("disconnected");
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(MockWebSocket.instances).toHaveLength(2);
  });

  it("keeps Bảng việc clean when idle, surfaces live sessions instantly via WS, and dismisses them cleanly", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const deletedKeys: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "2.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse(createMinimalDashboard([]));
        }
        if (url.includes("/api/v1/tasks")) {
          return jsonResponse([]);
        }
        if (url.includes("/api/v1/watchdog/config")) {
          return jsonResponse({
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
          });
        }
        if (url.includes("/api/v1/watchdog/sessions/") && init?.method === "DELETE") {
          const key = decodeURIComponent(url.split("/api/v1/watchdog/sessions/")[1]);
          deletedKeys.push(key);
          return jsonResponse({ deleted: true, session_key: key });
        }
        if (url.includes("/api/v1/telemetry/summary")) {
          return jsonResponse({
            month: "2026-12",
            total_traces: 0,
            error_count: 0,
            avg_latency_ms: 0,
            p95_latency_ms: 0,
            total_tokens_in: 0,
            total_tokens_out: 0,
            total_cost_usd: 0,
            monthly_budget_usd: 5,
            projected_monthly_cost_usd: 0,
          });
        }
        if (url.includes("/api/v1/telemetry/ai-surfaces")) {
          return jsonResponse({ month: "2026-12", surfaces: [] });
        }
        if (url.includes("/api/v1/telemetry/traces/paged")) {
          return jsonResponse({
            items: [],
            total: 0,
            page: 1,
            page_size: 15,
            total_pages: 1,
          });
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    expect(
      await screen.findByRole("region", { name: /Bảng công việc 4 cột/i })
    ).toBeInTheDocument();

    // Idle state: NO Watchdog/Trạm Agent cục bộ card on Bảng việc
    expect(
      screen.queryByRole("region", { name: /Trạm Agent cục bộ/i })
    ).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Watchdog/i);

    await waitFor(() => {
      expect(MockWebSocket.instances).toHaveLength(1);
    });
    const ws = MockWebSocket.instances[0];
    act(() => {
      ws.emitOpen();
      ws.emitMessage({
        type: "session_update",
        session: {
          id: "ws-live-1",
          tool_name: "Codex",
          session_key: "codex:workspace:99",
          project_name: "corbenix",
          status: "waiting_approval",
          summary: "Đang chờ xác nhận chạy lệnh di trú CSDL",
          last_heartbeat_at: "2026-12-06T08:15:00Z",
        },
      });
    });

    // Live strip appears instantaneously on Bảng việc without reload
    const watcherRegion = await screen.findByRole("region", {
      name: /Trạm Agent cục bộ/i,
    });
    expect(within(watcherRegion).getByText("Chờ duyệt quyền")).toBeInTheDocument();
    expect(within(watcherRegion).getByText("Codex")).toBeInTheDocument();
    expect(
      within(watcherRegion).getByText(/Đang chờ xác nhận chạy lệnh di trú CSDL/i)
    ).toBeInTheDocument();

    // Check Trạm Agent reflects active WS session and live state badge (moved out of Giám sát)
    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });
    fireEvent.click(within(nav).getByRole("button", { name: /^Trạm Agent/i }));
    const stationSection = await screen.findByRole("region", {
      name: /Phiên đang chạy/i,
    });
    expect(screen.getByText("Kết nối trực tiếp")).toBeInTheDocument();
    expect(screen.getByText("1 phiên")).toBeInTheDocument();
    expect(within(stationSection).getByText("Chờ duyệt quyền")).toBeInTheDocument();

    // Giám sát no longer shows local watcher session list
    fireEvent.click(within(nav).getByRole("button", { name: /^Giám sát/i }));
    await screen.findByRole("region", { name: /Các vùng dùng AI trong hệ thống/i });
    expect(screen.queryByText(/Phiên agent cục bộ/i)).not.toBeInTheDocument();

    // Return to Bảng việc and dismiss via X button -> DELETE API + immediate vanish
    fireEvent.click(within(nav).getByRole("button", { name: /^Bảng việc/i }));
    const dismissBtn = await screen.findByRole("button", {
      name: /Xóa phiên Codex corbenix/i,
    });
    fireEvent.click(dismissBtn);

    await waitFor(() => {
      expect(deletedKeys).toEqual(["codex:workspace:99"]);
      expect(
        screen.queryByRole("region", { name: /Trạm Agent cục bộ/i })
      ).not.toBeInTheDocument();
    });

    // Trạm Agent shows calm empty copy afterward & 0 legacy Vietnamese agent terms
    fireEvent.click(within(nav).getByRole("button", { name: /^Trạm Agent/i }));
    expect(
      await screen.findByText(/Chưa có phiên Codex hoặc Antigravity nào đang chạy trên máy/i)
    ).toBeInTheDocument();
    expect(container.querySelector(".font-mono")).toBeNull();
    expect(container.textContent).not.toMatch(
      new RegExp("Watchdog|t\\u00e1c t\\u1eed|t\\u00e1c nh\\u00e2n", "i")
    );
  });

  it("lazy-loads two-way MCP registry inside Kết nối & Công cụ and runs live server ping", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const mcpCalls: string[] = [];

    const mcpToolsPayload: McpToolsDiscoveryResponse = {
      server_name: "corbenix-mcp",
      protocol_version: "2025-03-26",
      endpoint_path: "/api/v1/mcp",
      tools: [
        {
          name: "list_today_tasks",
          description: "Liệt kê việc ưu tiên hôm nay và quá hạn.",
          permission: "auto",
          input_schema: {},
        },
        {
          name: "create_inbox_task",
          description: "Tạo công việc mới qua phê duyệt quyền người dùng.",
          permission: "ask",
          input_schema: {},
        },
      ],
    };

    const mcpServersPayload: McpServersListResponse = {
      config_path: "/app/mcp_servers.json",
      servers: [
        {
          id: "local-notes",
          name: "Kho Ghi chú Cục bộ",
          transport: "streamable_http",
          url: "http://localhost:8765/mcp",
          enabled: true,
          default_permission: "ask",
          read_tools: ["search_notes"],
          write_tools: ["append_note"],
          status: "configured",
        },
        {
          id: "unsafe-demo",
          name: "Demo URL không an toàn",
          transport: "streamable_http",
          url: "javascript:alert(1)",
          enabled: false,
          default_permission: "ask",
          read_tools: [],
          write_tools: [],
          status: "disabled",
        },
      ],
    };

    const pingPayload: McpServerPingResponse = {
      ok: true,
      server_id: "local-notes",
      latency_ms: 42,
      message: "Kết nối máy chủ MCP thành công.",
      tools: [
        {
          name: "search_notes",
          description: "Tìm ghi chú theo từ khóa",
          mode: "read",
          permission: "auto",
          input_schema: {},
        },
        {
          name: "append_note",
          description: "Ghi thêm nội dung mới",
          mode: "write",
          permission: "ask",
          input_schema: {},
        },
      ],
    };

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "2.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse(createMinimalDashboard([]));
        }
        if (url.includes("/api/v1/tasks")) {
          return jsonResponse([]);
        }
        if (url.endsWith("/api/v1/agent-config")) {
          return jsonResponse(createSampleConfig());
        }
        if (url.endsWith("/api/v1/mcp/tools")) {
          mcpCalls.push("tools");
          return jsonResponse(mcpToolsPayload);
        }
        if (url.endsWith("/api/v1/mcp/servers")) {
          mcpCalls.push("servers");
          return jsonResponse(mcpServersPayload);
        }
        if (url.endsWith("/api/v1/mcp/servers/local-notes/ping") && init?.method === "POST") {
          mcpCalls.push("ping");
          return jsonResponse(pingPayload);
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    expect(
      await screen.findByRole("region", { name: /Bảng công việc 4 cột/i })
    ).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });
    fireEvent.click(within(nav).getByRole("button", { name: /^AI Agent/i }));
    const subTablist = await screen.findByRole("tablist", {
      name: /Mục cấu hình AI Agent/i,
    });

    // MCP endpoints are NOT queried until user opens Kết nối & Công cụ
    expect(mcpCalls).toEqual([]);

    fireEvent.click(within(subTablist).getByRole("tab", { name: /Kết nối & Công cụ/i }));

    const mcpSection = await screen.findByRole("region", {
      name: /Giao thức MCP \(2 chiều\)/i,
    });
    expect(await within(mcpSection).findByText("list_today_tasks")).toBeInTheDocument();
    expect(within(mcpSection).getByText("create_inbox_task")).toBeInTheDocument();
    expect(within(mcpSection).getByText("Phiên bản 2025-03-26")).toBeInTheDocument();
    expect(within(mcpSection).getByText("Tự động")).toBeInTheDocument();
    expect(within(mcpSection).getByText("Cần duyệt HITL")).toBeInTheDocument();

    // Unsafe URL sanitized visually
    expect(
      within(mcpSection).getByText(/Địa chỉ không hợp lệ \(chỉ hỗ trợ HTTP\/HTTPS\)/i)
    ).toBeInTheDocument();

    // Copy MCP URL button copies full URL
    fireEvent.click(within(mcpSection).getByRole("button", { name: /Sao chép URL/i }));
    expect(writeTextMock).toHaveBeenCalledWith("http://localhost:8000/api/v1/mcp");
    expect(within(mcpSection).getByText("Đã sao chép URL")).toBeInTheDocument();

    // External server Ping reveals latency and discovered tools
    fireEvent.click(
      within(mcpSection).getByRole("button", { name: /Kiểm tra máy chủ Kho Ghi chú Cục bộ/i })
    );
    expect(
      await within(mcpSection).findByText(/Kết nối máy chủ MCP thành công\./i)
    ).toBeInTheDocument();
    expect(within(mcpSection).getByText("Độ trễ: 42 ms")).toBeInTheDocument();
    expect(within(mcpSection).getByText("search_notes")).toBeInTheDocument();
    expect(within(mcpSection).getByText("append_note")).toBeInTheDocument();

    expect(mcpCalls).toEqual(["tools", "servers", "ping"]);
    expect(container.querySelector(".font-mono")).toBeNull();
    expect(container.textContent).not.toMatch(/Watchdog/i);
  });
});
