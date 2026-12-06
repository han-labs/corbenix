"""ML Retrieval Evaluation Benchmark: FTS-only vs Vector-only vs Hybrid RRF (k=60).

Computes exact Recall@5 and Mean Reciprocal Rank (MRR) over a bilingual Vietnamese +
technical corpus persisted in real PostgreSQL + pgvector, and verifies Hybrid RRF
beats or matches every single-channel baseline while exceeding strict quality floors.
"""

from dataclasses import dataclass
import uuid

from app.config import Settings
from app.core.llm_router import LLMRouter
from app.modules.memory import hybrid_search as hs
from app.modules.memory import repository
from app.modules.memory.service import MemoryService


@dataclass(frozen=True)
class RetrievalDoc:
    slug: str
    title: str
    content: str
    life_area: str = "work"


@dataclass(frozen=True)
class RetrievalQuery:
    query: str
    relevant_slugs: frozenset[str]
    category: str


CORPUS: tuple[RetrievalDoc, ...] = (
    RetrievalDoc(
        "pg_hnsw",
        "Chỉ mục vector PostgreSQL pgvector HNSW",
        "Sử dụng pgvector HNSW với vector_cosine_ops m=16 và ef_construction=64 để truy vấn 768 chiều nhanh.",
        "study",
    ),
    RetrievalDoc(
        "vn_unaccent",
        "Tìm kiếm tiếng Việt không dấu với corbenix_unaccent",
        "Hàm bất biến corbenix_unaccent kết hợp GIN search_tsv giúp khớp cả truy vấn có dấu và không dấu.",
        "study",
    ),
    RetrievalDoc(
        "rrf_fusion",
        "Hợp nhất xếp hạng Reciprocal Rank Fusion k=60",
        "Công thức RRF cộng 1/(k+rank) giữa danh sách FTS và vector cosine nhằm nâng thứ hạng tài liệu trúng cả hai kênh.",
        "study",
    ),
    RetrievalDoc(
        "auth_bearer",
        "Xác thực API bằng mã Bearer an toàn",
        "Bảo vệ endpoint FastAPI bằng CORBENIX_API_TOKEN và hàm so sánh hằng thời gian hmac.compare_digest.",
        "work",
    ),
    RetrievalDoc(
        "watchdog_ws",
        "Theo dõi tác tử cục bộ qua WebSocket Watchdog",
        "Đóng mã 4401 khi token sai, giữ kết nối bằng nhịp ping 25 giây và cập nhật phiên Codex hoặc Antigravity tức thì.",
        "work",
    ),
    RetrievalDoc(
        "mcp_hitl",
        "Giao thức MCP hai chiều và cổng duyệt HITL",
        "Các công cụ ghi dữ liệu MCP bắt buộc tạo PendingApproval để người dùng duyệt trước khi sửa thẻ công việc.",
        "work",
    ),
    RetrievalDoc(
        "docker_rss",
        "Tối ưu bộ nhớ Docker Compose dưới 1.2 GiB",
        "Giám sát RAM của postgres, backend API và frontend nginx bảo đảm tổng tiêu thụ bộ nhớ ổn định khi chạy tự lưu trữ.",
        "personal_project",
    ),
    RetrievalDoc(
        "token_budget",
        "Quản lý ngân sách token cửa sổ ngữ cảnh RAG",
        "Bộ ước lượng token Unicode tiếng Việt và trim_context_chunks giữ các đoạn tài liệu ưu tiên trong giới hạn max_tokens.",
        "study",
    ),
    RetrievalDoc(
        "doc_chunker",
        "Phân tách tài liệu PDF Markdown TXT chồng lấn",
        "Dùng pypdf đọc từng trang PDF, tách tiêu đề Markdown và chia đoạn 900 ký tự chồng lấn 150 ký tự kèm trích dẫn trang.",
        "study",
    ),
    RetrievalDoc(
        "json_logging",
        "Ghi nhật ký JSON có cấu trúc cho hệ thống Linux",
        "JsonLogFormatter xuất mỗi dòng JSON UTF-8 chuẩn kèm timestamp UTC, logger, module, trace_id và ẩn khóa bí mật.",
        "work",
    ),
    RetrievalDoc(
        "langgraph_ckpt",
        "Bền vững trạng thái quy trình qua AsyncPostgresSaver",
        "Lưu checkpoint LangGraph vào PostgreSQL để tạm dừng chờ người dùng duyệt HITL và nối lại chính xác luồng thực thi.",
        "work",
    ),
    RetrievalDoc(
        "react_pwa",
        "Cập nhật Service Worker PWA trên React Vite Nginx",
        "Cấu hình skipWaiting, clientsClaim và no-cache cho index.html để trình duyệt luôn nạp giao diện mới nhất.",
        "personal_project",
    ),
    RetrievalDoc(
        "backup_pg",
        "Sao lưu và khôi phục cơ sở dữ liệu PostgreSQL",
        "Sử dụng pg_dump định dạng custom backup toàn bộ bảng và pg_restore hoặc psql khi cần khôi phục thảm họa.",
        "personal_project",
    ),
    RetrievalDoc(
        "alembic_drift",
        "Kiểm tra sai lệch lược đồ CSDL bằng Alembic",
        "Chạy lệnh alembic check trong quy trình CI nhằm bảo đảm models SQLAlchemy khớp hoàn toàn với các tệp migration.",
        "work",
    ),
)


BENCHMARK_QUERIES: tuple[RetrievalQuery, ...] = (
    RetrievalQuery("chỉ mục vector cosine pgvector postgresql", frozenset({"pg_hnsw"}), "vn_exact"),
    RetrievalQuery("tìm kiếm tiếng việt không dấu gin search_tsv", frozenset({"vn_unaccent"}), "vn_exact"),
    RetrievalQuery("cong thuc rrf k=60 ket hop fts vector", frozenset({"rrf_fusion"}), "vn_unaccent"),
    RetrievalQuery("xac thuc bearer token compare_digest fastapi", frozenset({"auth_bearer"}), "vn_unaccent"),
    RetrievalQuery("websocket ping keepalive 4401 codex antigravity", frozenset({"watchdog_ws"}), "technical"),
    RetrievalQuery("giao thức mcp quyền duyệt pendingapproval hitl", frozenset({"mcp_hitl"}), "vn_exact"),
    RetrievalQuery("tối ưu ram docker compose postgres nginx", frozenset({"docker_rss"}), "vn_exact"),
    RetrievalQuery("uoc luong token tieng viet gioi han ngu canh", frozenset({"token_budget"}), "vn_unaccent"),
    RetrievalQuery("doc pdf pypdf chia doan chong lan trich dan trang", frozenset({"doc_chunker"}), "vn_unaccent"),
    RetrievalQuery("structured json utf8 formatter trace_id", frozenset({"json_logging"}), "technical"),
    # Morphological / trigram variations (vector shines cleanly when inflected token misses strict FTS)
    RetrievalQuery("checkpointing workflowing langgraphing persisting", frozenset({"langgraph_ckpt"}), "vector_morph"),
    RetrievalQuery("restoring postgresing databaseing backups", frozenset({"backup_pg"}), "vector_morph"),
)


def _compute_recall_and_mrr(
    rankings: list[list[str]],
    ground_truth: list[frozenset[str]],
    *,
    k: int = 5,
) -> tuple[float, float]:
    recalls: list[float] = []
    reciprocal_ranks: list[float] = []

    for ranked_slugs, relevant in zip(rankings, ground_truth, strict=True):
        top_k = ranked_slugs[:k]
        hits = len(set(top_k) & relevant)
        recalls.append(hits / len(relevant))

        rr = 0.0
        for rank_idx, slug in enumerate(top_k, start=1):
            if slug in relevant:
                rr = 1.0 / rank_idx
                break
        reciprocal_ranks.append(rr)

    n = len(ground_truth)
    return sum(recalls) / n, sum(reciprocal_ranks) / n


async def test_retrieval_eval_recall_at_5_and_mrr(db_session):
    uid = uuid.uuid4()
    router = LLMRouter.from_settings(Settings(llm_provider="stub", embedding_provider="stub"))
    service = MemoryService(db_session, router, user_id=uid)

    slug_by_id: dict[uuid.UUID, str] = {}
    for doc in CORPUS:
        item = await service.add_context_item(
            title=doc.title,
            content=doc.content,
            life_area=doc.life_area,
        )
        slug_by_id[item.id] = doc.slug

    fts_rankings: list[list[str]] = []
    vec_rankings: list[list[str]] = []
    hybrid_rankings: list[list[str]] = []
    truths = [q.relevant_slugs for q in BENCHMARK_QUERIES]
    vector_floor = float(getattr(router.embedder, "similarity_floor", hs.VECTOR_SIMILARITY_FLOOR))

    for spec in BENCHMARK_QUERIES:
        [q_vec] = await router.embed([spec.query])
        fts_rows = await repository.fts_candidates(
            db_session, uid, hs.build_tsquery(spec.query), 5
        )
        vec_rows = [
            r
            for r in await repository.vector_candidates(db_session, uid, q_vec, hs.CANDIDATE_POOL)
            if float(r["similarity"]) >= vector_floor
        ][:5]
        hybrid_hits = await service.hybrid_search(spec.query, top_k=5)

        fts_rankings.append([slug_by_id[r["id"]] for r in fts_rows if r["id"] in slug_by_id])
        vec_rankings.append([slug_by_id[r["id"]] for r in vec_rows if r["id"] in slug_by_id])
        hybrid_rankings.append([slug_by_id[h.item_id] for h in hybrid_hits if h.item_id in slug_by_id])

    fts_recall, fts_mrr = _compute_recall_and_mrr(fts_rankings, truths, k=5)
    vec_recall, vec_mrr = _compute_recall_and_mrr(vec_rankings, truths, k=5)
    hyb_recall, hyb_mrr = _compute_recall_and_mrr(hybrid_rankings, truths, k=5)

    summary = (
        "\n=== RETRIEVAL BENCHMARK (14 docs, 12 queries, Stub Hash + PG Unaccent) ===\n"
        f"{'Mode':<20} | {'Recall@5':<10} | {'MRR':<10}\n"
        f"{'-'*20}-+-{'-'*10}-+-{'-'*10}\n"
        f"{'FTS-only':<20} | {fts_recall:<10.4f} | {fts_mrr:<10.4f}\n"
        f"{'Vector-only':<20} | {vec_recall:<10.4f} | {vec_mrr:<10.4f}\n"
        f"{'Hybrid RRF (k=60)':<20} | {hyb_recall:<10.4f} | {hyb_mrr:<10.4f}\n"
    )
    print(summary)

    assert hyb_recall >= 0.90, f"Expected Hybrid Recall@5 >= 0.90, got {hyb_recall:.4f}\n{summary}"
    assert hyb_mrr >= 0.80, f"Expected Hybrid MRR >= 0.80, got {hyb_mrr:.4f}\n{summary}"
    assert hyb_recall >= fts_recall, f"Hybrid Recall@5 ({hyb_recall:.4f}) < FTS ({fts_recall:.4f})"
    assert hyb_recall >= vec_recall, f"Hybrid Recall@5 ({hyb_recall:.4f}) < Vector ({vec_recall:.4f})"
    assert hyb_mrr >= fts_mrr, f"Hybrid MRR ({hyb_mrr:.4f}) < FTS ({fts_mrr:.4f})"
    assert hyb_mrr >= vec_mrr, f"Hybrid MRR ({hyb_mrr:.4f}) < Vector ({vec_mrr:.4f})"
