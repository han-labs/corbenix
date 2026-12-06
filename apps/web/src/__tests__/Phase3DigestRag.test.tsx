import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type {
  ContextAskResponse,
  ContextItemSummary,
  DashboardResponse,
  DigestFeedResponse,
  DigestItem,
  DigestRefreshResponse,
  DigestSource,
  DocumentUploadResponse,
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

function createSampleTask(): TaskWithContext {
  return {
    id: "task-rag-001",
    raw_inbox_id: null,
    title: "Tổng hợp nghiên cứu PostgreSQL HNSW",
    description: "Đọc tài liệu kỹ thuật và kiểm tra tham số index",
    life_area: "study",
    status: "open",
    due_at: "2026-12-08T10:00:00Z",
    is_important: true,
    tier1_pinned_at: "2026-12-06T08:00:00Z",
    inbox_unreviewed: false,
    first_step: "Mở tài liệu kiến trúc RAG",
    last_touched_at: "2026-12-06T08:00:00Z",
    completed_at: null,
    created_at: "2026-12-06T07:00:00Z",
    updated_at: "2026-12-06T08:00:00Z",
    context_pack: [],
  };
}

function createSampleDashboard(task: TaskWithContext): DashboardResponse {
  return {
    watchdog: {
      mode: "phase2_standby",
      sessions: [],
    },
    tier1: [task],
    tier1_overflow_count: 0,
    alerts: {
      overload_days: [],
      stale_tasks: [],
      completed_today: 0,
      open_total: 1,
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

describe("Phase 3 Wave 2 Frontend — Live Digest Sources/Refresh & Document RAG (T-020)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("manages DB-backed AI Digest sources CRUD, refresh summary, and citation_grounded badge", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const task = createSampleTask();
    const dashboardData = createSampleDashboard(task);

    let sources: DigestSource[] = [
      {
        id: "src-1",
        name: "Simon Willison's Weblog",
        feed_url: "https://simonwillison.net/atom/everything/",
        source_type: "blog",
        enabled: true,
        last_fetched_at: "2026-12-06T05:00:00Z",
      },
      {
        id: "src-2",
        name: "Anthropic News",
        feed_url: "https://www.anthropic.com/news/rss.xml",
        source_type: "rss",
        enabled: true,
        last_fetched_at: null,
      },
    ];

    let feedItems: DigestItem[] = [
      {
        id: "dig-1",
        title: "HNSW Tuning for Sub-50ms Hybrid RAG",
        source_name: "Simon Willison's Weblog",
        source_url: "https://simonwillison.net/2026/rag-hnsw",
        category: "engineering",
        published_date: "2026-12-06",
        summary: "Ghi chú tinh chỉnh m=16 và ef_construction=64 trên pgvector.",
        key_takeaways: ["Giữ ngưỡng bộ nhớ thấp hơn 1.2 GiB."],
        reader_content: "Chi tiết cấu hình PostgreSQL 16 với HNSW.",
        citation_grounded: true,
        is_saved: false,
        is_read: false,
        created_at: "2026-12-06T06:00:00Z",
      },
    ];

    const createdPayloads: unknown[] = [];
    const patchPayloads: unknown[] = [];
    const deletedIds: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse(dashboardData);
        }
        if (url.includes("/api/v1/tasks")) {
          return jsonResponse([task]);
        }
        if (url.endsWith("/api/v1/digest/sources") && method === "GET") {
          return jsonResponse(sources);
        }
        if (url.endsWith("/api/v1/digest/sources") && method === "POST") {
          const body = JSON.parse(String(init?.body)) as {
            name: string;
            feed_url: string;
            source_type: DigestSource["source_type"];
            enabled: boolean;
          };
          createdPayloads.push(body);
          const created: DigestSource = {
            id: "src-3",
            name: body.name,
            feed_url: body.feed_url,
            source_type: body.source_type,
            enabled: body.enabled,
            last_fetched_at: null,
          };
          sources = [...sources, created];
          return jsonResponse(created, 201);
        }
        if (url.includes("/api/v1/digest/sources/") && method === "PATCH") {
          const id = url.split("/api/v1/digest/sources/")[1];
          const body = JSON.parse(String(init?.body)) as { enabled: boolean };
          patchPayloads.push({ id, ...body });
          sources = sources.map((s) => (s.id === id ? { ...s, enabled: body.enabled } : s));
          return jsonResponse(sources.find((s) => s.id === id));
        }
        if (url.includes("/api/v1/digest/sources/") && method === "DELETE") {
          const id = url.split("/api/v1/digest/sources/")[1];
          deletedIds.push(id);
          sources = sources.filter((s) => s.id !== id);
          return jsonResponse({ deleted: true, id });
        }
        if (url.endsWith("/api/v1/digest/refresh") && method === "POST") {
          const newItem: DigestItem = {
            id: "dig-2",
            title: "LangGraph Postgres Checkpointer Release Notes",
            source_name: "LangChain Changelog",
            source_url: "https://blog.langchain.dev/release",
            category: "tooling",
            published_date: "2026-12-06",
            summary: "Bản vá tối ưu AsyncPostgresSaver cho HITL pause/resume.",
            key_takeaways: ["Giảm 40% vòng lặp ghi checkpoint."],
            reader_content: "Thông tin phát hành mới nhất.",
            citation_grounded: true,
            is_saved: false,
            is_read: false,
            created_at: "2026-12-06T09:00:00Z",
          };
          feedItems = [newItem, ...feedItems];
          const resp: DigestRefreshResponse = {
            sources_checked: 6,
            fetched: 5,
            deduped: 2,
            drama_filtered: 1,
            rejected_ungrounded: 0,
            published: 2,
            items: [newItem],
            errors: [],
          };
          return jsonResponse(resp);
        }
        if (url.includes("/api/v1/digest/") && url.endsWith("/mark-read")) {
          const id = url.split("/api/v1/digest/")[1].replace("/mark-read", "");
          feedItems = feedItems.map((d) => (d.id === id ? { ...d, is_read: true } : d));
          return jsonResponse(feedItems.find((d) => d.id === id));
        }
        if (url.includes("/api/v1/digest")) {
          const feed: DigestFeedResponse = {
            items: feedItems,
            selected_date: "2026-12-06",
            available_dates: ["2026-12-06"],
            saved_count: 0,
            retention_days: 3,
          };
          return jsonResponse(feed);
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    expect(
      await screen.findByRole("region", { name: /Bảng công việc 4 cột/i })
    ).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: /Điều hướng chính/i });
    fireEvent.click(within(nav).getByRole("button", { name: /^Bảng tin/i }));

    // Existing card renders clean and decluttered
    const cardTitle = await screen.findByText("HNSW Tuning for Sub-50ms Hybrid RAG");
    const card = cardTitle.closest("article")!;
    expect(within(card).queryByText("Đã kiểm chứng nguồn")).not.toBeInTheDocument();

    // Open DigestReaderModal -> subtle Đã kiểm chứng nguồn pill appears
    fireEvent.click(within(card).getByRole("button", { name: /Đọc nhanh/i }));
    const modal = await screen.findByRole("dialog", {
      name: /HNSW Tuning for Sub-50ms Hybrid RAG/i,
    });
    expect(within(modal).getByText("Đã kiểm chứng nguồn")).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole("button", { name: /Đóng trình đọc bản tin/i }));

    // Open Cấu hình nguồn tin -> loads DB-persisted AI sources
    fireEvent.click(screen.getByRole("button", { name: /Cấu hình nguồn tin/i }));
    const srcPanel = await screen.findByRole("region", {
      name: /Cấu hình nguồn tin AI/i,
    });
    expect(await within(srcPanel).findByText("2/2 nguồn đang bật")).toBeInTheDocument();
    expect(within(srcPanel).getByText("Anthropic News")).toBeInTheDocument();

    // Invalid URL rejected client-side
    fireEvent.change(within(srcPanel).getByPlaceholderText(/Tên nguồn/i), {
      target: { value: "Unsafe Feed" },
    });
    fireEvent.change(within(srcPanel).getByPlaceholderText(/https:\/\/simonwillison/i), {
      target: { value: "ftp://unsafe/feed.xml" },
    });
    fireEvent.click(within(srcPanel).getByRole("button", { name: /Thêm nguồn/i }));
    expect(await within(srcPanel).findByRole("alert")).toHaveTextContent(
      /http:\/\/ hoặc https:\/\//i
    );
    expect(createdPayloads).toHaveLength(0);

    // Valid source added, toggled, and deleted
    fireEvent.change(within(srcPanel).getByPlaceholderText(/Tên nguồn/i), {
      target: { value: "Hugging Face Blog" },
    });
    fireEvent.change(within(srcPanel).getByPlaceholderText(/https:\/\/simonwillison/i), {
      target: { value: "https://huggingface.co/blog/feed.xml" },
    });
    fireEvent.click(within(srcPanel).getByRole("button", { name: /Thêm nguồn/i }));
    expect(await within(srcPanel).findByText("Hugging Face Blog")).toBeInTheDocument();
    expect(createdPayloads).toHaveLength(1);

    fireEvent.click(
      within(srcPanel).getByRole("checkbox", { name: /Bật hoặc tắt nguồn Anthropic News/i })
    );
    await waitFor(() => {
      expect(patchPayloads).toEqual([{ id: "src-2", enabled: false }]);
    });

    fireEvent.click(within(srcPanel).getByRole("button", { name: /Xóa nguồn Anthropic News/i }));
    await waitFor(() => {
      expect(deletedIds).toEqual(["src-2"]);
      expect(within(srcPanel).queryByText("Anthropic News")).not.toBeInTheDocument();
    });

    // Trigger on-demand Cập nhật tin AI -> summary banner + new article rendered
    fireEvent.click(screen.getByRole("button", { name: /Cập nhật tin AI/i }));
    expect(
      await screen.findByText(/Đã kiểm tra 6 nguồn · Đăng 2 bài mới · Lọc 1 tin giật tít/i)
    ).toBeInTheDocument();
    expect(
      await screen.findByText("LangGraph Postgres Checkpointer Release Notes")
    ).toBeInTheDocument();

    expect(container.querySelector(".font-mono")).toBeNull();
    expect(container.textContent).not.toMatch(/Watchdog/i);
  });

  it("uploads PDF/MD/TXT document inside CardDetailModal and runs cited Hỏi tài liệu (RAG)", async () => {
    window.localStorage.setItem("corbenix_api_token", "valid-token");
    const task = createSampleTask();
    const dashboardData = createSampleDashboard(task);
    let contextPack: ContextItemSummary[] = [];
    let uploadCallCount = 0;
    const askPayloads: Array<Record<string, unknown>> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.endsWith("/api/v1/health")) {
          return jsonResponse({ status: "ok", db: "ok", pgvector: true, version: "1.0" });
        }
        if (url.endsWith("/api/v1/dashboard")) {
          return jsonResponse(dashboardData);
        }
        if (url.includes(`/api/v1/tasks/${task.id}`) && method === "GET") {
          return jsonResponse({ ...task, context_pack: contextPack });
        }
        if (url.includes("/api/v1/tasks") && method === "GET") {
          return jsonResponse([task]);
        }
        if (url.endsWith("/api/v1/context-items/upload-document") && method === "POST") {
          uploadCallCount += 1;
          expect(init?.body).toBeInstanceOf(FormData);
          const fd = init?.body as FormData;
          expect(fd.get("task_id")).toBe(task.id);
          expect(fd.get("life_area")).toBe("study");
          // Browser must set multipart boundary automatically (no JSON content-type)
          const headersObj = (init?.headers ?? {}) as Record<string, string>;
          expect(headersObj["Content-Type"]).toBeUndefined();

          const uploadedChunk: ContextItemSummary = {
            id: "ctx-upload-1",
            title: "rag_notes.md — Tham số HNSW (1/2)",
            content: "Đặt m=16 và ef_construction=64 cho truy vấn hybrid dưới 50ms.",
            source_url: null,
            life_area: "study",
          };
          contextPack = [uploadedChunk];
          const resp: DocumentUploadResponse = {
            filename: "rag_notes.md",
            file_type: "md",
            page_count: 1,
            chunks_created: 2,
            total_chars: 420,
            estimated_tokens: 140,
            items: [uploadedChunk],
          };
          return jsonResponse(resp, 201);
        }
        if (url.endsWith("/api/v1/context-items/ask") && method === "POST") {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
          askPayloads.push(body);
          const resp: ContextAskResponse = {
            question: String(body.question),
            answer: "Theo [1], hệ thống đặt tham số m=16 và ef_construction=64.",
            citations: [
              {
                item_id: "ctx-upload-1",
                title: "rag_notes.md — Tham số HNSW (1/2)",
                excerpt: "Đặt m=16 và ef_construction=64 cho truy vấn hybrid dưới 50ms.",
                source_url: null,
                score: 0.0327,
                matched_by: ["fts", "vector"],
              },
            ],
            token_budget: {
              used_tokens: 180,
              budget_tokens: 1600,
              chunks_used: 1,
              chunks_dropped: 0,
            },
            provider: "stub",
            model: "stub-rules-v1",
            latency_ms: 14,
          };
          return jsonResponse(resp);
        }
        return jsonResponse({}, 404);
      })
    );

    const { container } = renderApp();
    expect(
      await screen.findByRole("region", { name: /Bảng công việc 4 cột/i })
    ).toBeInTheDocument();

    // Open CardDetailModal
    fireEvent.click(await screen.findByText(task.title));
    const dialog = await screen.findByRole("dialog", { name: /Chi tiết thẻ công việc/i });

    // Inline footer buttons remain preserved
    expect(within(dialog).getByRole("button", { name: /Xóa/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Đóng$/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Lưu$/i })).toBeInTheDocument();

    // Reject invalid .exe extension client-side
    const fileInput = within(dialog).getByLabelText(/Chọn tệp PDF, Markdown hoặc TXT/i);
    const badFile = new File(["binary"], "malware.exe", { type: "application/octet-stream" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await within(dialog).findByText(/Chỉ hỗ trợ tệp định dạng .pdf, .md hoặc .txt/i)).toBeInTheDocument();
    expect(uploadCallCount).toBe(0);

    // Upload valid Markdown file
    const mdFile = new File(["# Tham số HNSW\nĐặt m=16 và ef_construction=64."], "rag_notes.md", {
      type: "text/markdown",
    });
    fireEvent.change(fileInput, { target: { files: [mdFile] } });
    expect(
      await within(dialog).findByText(/Đã tách 2 đoạn từ rag_notes\.md \(1 trang · ~140 token\)/i)
    ).toBeInTheDocument();
    expect(await within(dialog).findByText("Tài liệu liên quan (1)")).toBeInTheDocument();
    expect(within(dialog).getByText("rag_notes.md — Tham số HNSW (1/2)")).toBeInTheDocument();

    // Ask cited RAG question scoped to task_id
    fireEvent.change(within(dialog).getByLabelText(/Câu hỏi tra cứu tài liệu/i), {
      target: { value: "Tham số HNSW được đặt là bao nhiêu?" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Hỏi AI$/i }));

    expect(
      await within(dialog).findByText(/Theo \[1\], hệ thống đặt tham số m=16/i)
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Dùng 180 \/ 1600 token · 1 đoạn trích/i)
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Từ khóa")).toBeInTheDocument();
    expect(within(dialog).getByText("Ngữ nghĩa")).toBeInTheDocument();
    expect(askPayloads[0]).toMatchObject({
      question: "Tham số HNSW được đặt là bao nhiêu?",
      task_id: task.id,
      top_k: 5,
      max_context_tokens: 1600,
    });

    expect(container.querySelector(".font-mono")).toBeNull();
    expect(container.textContent).not.toMatch(/Watchdog/i);
  });
});
