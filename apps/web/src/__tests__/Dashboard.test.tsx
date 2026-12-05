import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type {
  AgentTraceItem,
  DashboardResponse,
  InboxRawRecord,
  TelemetrySummary,
} from "../types/corbenix";

function createTestDashboard(): DashboardResponse {
  return {
    watchdog: {
      mode: "phase2_standby",
      sessions: [],
    },
    tier1: [
      {
        id: "t-1",
        raw_inbox_id: "raw-1",
        title: "Finalize Corbenix Q4 Architecture",
        description: "Lock API v1 contract and verify database schema",
        life_area: "work",
        status: "open",
        due_at: "2026-12-06T10:00:00Z",
        is_important: true,
        tier1_pinned_at: "2026-12-05T08:00:00Z",
        inbox_unreviewed: true,
        first_step: "Open docs/SPEC.md and verify section 3 endpoints.",
        last_touched_at: "2026-12-05T09:00:00Z",
        completed_at: null,
        created_at: "2026-12-05T07:00:00Z",
        updated_at: "2026-12-05T09:00:00Z",
        context_pack: [
          {
            id: "ctx-1",
            title: "PostgreSQL pgvector HNSW tuning guide",
            content: "Use m=16, ef_construction=64 for 768-d cosine vectors.",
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
          title: "Renew personal domain DNS",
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
            title: "Prepare Monday sprint standup notes",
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
      study: { count: 1, items: [] },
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
        summary_text: "Reschedule 'Finalize Corbenix Q4 Architecture' to 2026-12-09",
        status: "pending",
        expires_at: "2026-12-06T10:00:00Z",
        resolved_at: null,
        resolved_via: null,
        created_at: "2026-12-05T10:00:00Z",
      },
    ],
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

describe("Corbenix Illuminated Ledger PWA", () => {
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

  it("enforces AuthGate validation, handles 401 rejection cleanly, and unlocks on valid token", async () => {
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
        return jsonResponse({ detail: "Invalid Bearer token" }, 401);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderApp();

    // Empty token submission fails cleanly client-side without calling /dashboard
    fireEvent.click(screen.getByRole("button", { name: /Unlock Illuminated Ledger/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/enter your local/i);

    // Invalid token triggers 401 alert and does not store token
    const tokenInput = screen.getByLabelText(/Bearer API Token/i);
    fireEvent.change(tokenInput, { target: { value: "wrong-token" } });
    fireEvent.click(screen.getByRole("button", { name: /Unlock Illuminated Ledger/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/401/);
    expect(window.localStorage.getItem("corbenix_api_token")).toBeNull();

    // Valid token unlocks 4-zone dashboard
    fireEvent.change(tokenInput, { target: { value: "valid-secret" } });
    fireEvent.click(screen.getByRole("button", { name: /Unlock Illuminated Ledger/i }));

    expect(await screen.findByText(/Tier 1 — Today's Desk/i)).toBeInTheDocument();
    expect(window.localStorage.getItem("corbenix_api_token")).toBe("valid-secret");
    expect(screen.getByText(/Corbenix · by Huynh Gia Han/i)).toBeInTheDocument();
  });

  it("renders all 4 zones, expands Context Pack, supports CRUD/HITL/Quick Capture, and revokes raw Blob URL on close", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-secret");
    const dashboardData = createTestDashboard();
    const rawRecord: InboxRawRecord = {
      id: "raw-1",
      source_channel: "telegram_image",
      external_message_id: "tg-999",
      raw_text: "Chốt RFC Corbenix và gửi ảnh chụp schema",
      transcript_text: null,
      has_media: true,
      media_kind: "image",
      media_purged_at: null,
      processing_status: "processed",
      error_message: null,
      created_at: "2026-12-05T07:00:00Z",
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
      }
      if (url.endsWith("/api/v1/dashboard")) {
        return jsonResponse(dashboardData);
      }
      if (url.endsWith("/api/v1/tasks") && method === "POST") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return jsonResponse({
          id: "t-created",
          raw_inbox_id: null,
          title: body.title,
          description: body.description ?? null,
          life_area: body.life_area,
          status: "open",
          due_at: null,
          is_important: Boolean(body.is_important),
          tier1_pinned_at: null,
          inbox_unreviewed: false,
          first_step: body.first_step ?? null,
          last_touched_at: "2026-12-05T10:00:00Z",
          completed_at: null,
          created_at: "2026-12-05T10:00:00Z",
          updated_at: "2026-12-05T10:00:00Z",
        });
      }
      if (url.endsWith("/api/v1/tasks/t-1") && method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (url.endsWith("/api/v1/inbox/capture") && method === "POST") {
        return jsonResponse({
          raw_id: "raw-2",
          processing_status: "processed",
          summary_message: "Captured 1 task into Công việc.",
        });
      }
      if (url.endsWith("/api/v1/approvals/app-1/resolve") && method === "POST") {
        return jsonResponse({
          ...dashboardData.pending_approvals[0],
          status: "approved",
          resolved_via: "web",
        });
      }
      if (url.endsWith("/api/v1/inbox/raw-1")) {
        return jsonResponse(rawRecord);
      }
      if (url.endsWith("/api/v1/inbox/raw-1/media")) {
        return new Response(new Blob(["fake-png"], { type: "image/png" }), { status: 200 });
      }
      if (url.includes("/api/v1/rhythm/preview")) {
        const kind = url.includes("evening") ? "evening" : "morning";
        return jsonResponse({
          kind,
          generated_at: "2026-12-05T08:00:00+07:00",
          message_text:
            kind === "morning"
              ? "Morning Briefing: 1 Tier-1 task, 1 overload day."
              : "Evening Wrap-up: 2 completed today.",
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderApp();

    // Wait for dashboard render across all 4 zones
    expect(await screen.findByText(/Phase 2 Standby/i)).toBeInTheDocument();
    expect(screen.getByText(/\+2 more in Ledger/i)).toBeInTheDocument();
    expect(screen.getByText(/2026-12-06 \(3 due\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Mới từ Hộp thư/i)).toBeInTheDocument();

    // Zero emoji UI icons check
    expect(/[\u{1F300}-\u{1FAFF}]/u.test(container.textContent ?? "")).toBe(false);

    // All 4 fixed Vietnamese life areas rendered in Tier 2 (headings + filter chips)
    const tier2Section = screen.getByRole("region", { name: /Tier 2 — 100% Ledger/i });
    for (const areaLabel of ["Công việc", "Học tập", "Dự án cá nhân", "Đời sống"]) {
      expect(within(tier2Section).getByRole("heading", { name: areaLabel })).toBeInTheDocument();
      expect(
        within(tier2Section).getByRole("button", { name: new RegExp(`^${areaLabel}`) })
      ).toBeInTheDocument();
    }

    // Filter Tier 2 by Học tập chip and switch back to All
    fireEvent.click(within(tier2Section).getByRole("button", { name: /^Học tập/ }));
    expect(within(tier2Section).queryByRole("heading", { name: "Công việc" })).not.toBeInTheDocument();
    expect(within(tier2Section).getByRole("heading", { name: "Học tập" })).toBeInTheDocument();
    fireEvent.click(within(tier2Section).getByRole("button", { name: /^All/ }));

    // Daily Rhythm Preview modal (Morning -> Evening)
    fireEvent.click(screen.getByRole("button", { name: /Briefing Preview/i }));
    expect(await screen.findByText(/Morning Briefing: 1 Tier-1 task/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Evening \(21:30 VN\)/i }));
    expect(await screen.findByText(/Evening Wrap-up: 2 completed today\./i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Close briefing preview/i }));

    // Expand Context Pack
    fireEvent.click(screen.getByRole("button", { name: /Context Pack \(1\)/i }));
    expect(await screen.findByText(/PostgreSQL pgvector HNSW tuning guide/i)).toBeInTheDocument();

    // Open Raw Provenance Drawer and verify authenticated image fetch + Blob URL cleanup
    fireEvent.click(screen.getByRole("button", { name: /Inspect raw source for "Finalize Corbenix Q4 Architecture"/i }));
    expect(await screen.findByText(/Chốt RFC Corbenix và gửi ảnh chụp schema/i)).toBeInTheDocument();
    const img = await screen.findByAltText(/Original captured attachment for raw-1/i);
    expect(img).toHaveAttribute("src", "blob:corbenix-mock-img");

    fireEvent.click(screen.getByRole("button", { name: /Close raw source drawer/i }));
    await waitFor(() => {
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:corbenix-mock-img");
    });

    // Quick Capture bar
    fireEvent.change(screen.getByLabelText(/Quick capture tasks/i), {
      target: { value: "Ôn lại RAG chiều mai" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Capture$/i }));
    expect(await screen.findByText(/Captured 1 task into Công việc\./i)).toBeInTheDocument();

    // HITL Approval action
    fireEvent.click(screen.getByRole("button", { name: /^Approve$/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/approvals/app-1/resolve"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ decision: "approved", source: "web" }),
        })
      );
    });

    // Manual Create modal (with empty-title negative validation first)
    fireEvent.click(screen.getByRole("button", { name: /New Task/i }));
    const taskDialog = await screen.findByRole("dialog", { name: /New Ledger Task/i });
    fireEvent.click(within(taskDialog).getByRole("button", { name: /Create Task/i }));
    expect(await within(taskDialog).findByRole("alert")).toHaveTextContent(
      /Task title is required/i
    );

    fireEvent.change(within(taskDialog).getByLabelText(/Title/i), {
      target: { value: "Write Wave 2 integration suite" },
    });
    fireEvent.click(within(taskDialog).getByRole("button", { name: /Create Task/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/tasks"),
        expect.objectContaining({ method: "POST" })
      );
    });

    // Delete Confirmation modal
    fireEvent.click(
      screen.getByRole("button", { name: /Delete "Finalize Corbenix Q4 Architecture"/i })
    );
    expect(await screen.findByRole("heading", { name: /Confirm Delete Task/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Delete Task$/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/tasks/t-1"),
        expect.objectContaining({ method: "DELETE" })
      );
    });
  });

  it("switches to Telemetry tab and renders traces, prompt version, and monthly budget", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-secret");
    const dashboardData = createTestDashboard();
    const summary: TelemetrySummary = {
      month: "2026-12",
      total_traces: 14,
      error_count: 1,
      avg_latency_ms: 420,
      p95_latency_ms: 910,
      total_tokens_in: 12400,
      total_tokens_out: 3100,
      total_cost_usd: 0.14,
      monthly_budget_usd: 5,
      projected_monthly_cost_usd: 0.85,
      by_provider: [
        {
          provider: "gemini",
          model: "gemini-2.5-flash",
          calls: 14,
          tokens_in: 12400,
          tokens_out: 3100,
          cost_usd: 0.14,
        },
      ],
    };
    const traces: AgentTraceItem[] = [
      {
        id: "tr-1",
        trace_id: "trace-9876543210",
        span_id: "span-1",
        parent_span_id: null,
        graph_name: "inbox_capture",
        node_name: "extract_structured",
        prompt_name: "inbox_extract",
        prompt_version: "1.2",
        prompt_hash: "abc123",
        status: "ok",
        latency_ms: 380,
        created_at: "2026-12-05T09:15:00Z",
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse(dashboardData);
        }
        if (url.includes("/api/v1/telemetry/summary")) {
          return jsonResponse(summary);
        }
        if (url.includes("/api/v1/telemetry/traces")) {
          return jsonResponse(traces);
        }
        return jsonResponse({}, 404);
      })
    );

    renderApp();
    expect(await screen.findByText(/Tier 1 — Today's Desk/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Telemetry/i }));

    expect(await screen.findByText(/Agent Telemetry & Budget Ledger/i)).toBeInTheDocument();
    expect(await screen.findByText(/inbox_capture \/ extract_structured/i)).toBeInTheDocument();
    expect(screen.getByText(/inbox_extract@1\.2/i)).toBeInTheDocument();
    expect(screen.getByText(/380 ms/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Projected spend 17% of \$5\.00 monthly budget/i)).toBeInTheDocument();
  });
});
