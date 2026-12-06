#!/usr/bin/env python3
"""Load realistic, disposable Vietnamese demo data into Corbenix Phase 1.

Usage:
    python scripts/seed_demo.py           # Idempotent: seeds only if demo tasks not present
    python scripts/seed_demo.py --reset   # Clears default-user tables first, then seeds fresh
"""

from __future__ import annotations

import argparse
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import subprocess
import sys
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
REPO_ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv(env_path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not env_path.exists():
        return values
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        values[key.strip()] = val.strip().strip('"').strip("'")
    return values


def _cfg(env_map: dict[str, str], key: str, default: str) -> str:
    val = os.environ.get(key) or env_map.get(key) or default
    return val.strip() or default


def _api_call(
    base_url: str,
    token: str,
    method: str,
    path: str,
    payload: dict[str, object] | None = None,
) -> object:
    url = f"{base_url.rstrip('/')}{path}"
    headers = {"Accept": "application/json", "Authorization": f"Bearer {token}"}
    data: bytes | None = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"{method} {path} -> HTTP {exc.code}: {body}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Unable to reach {url}: {exc.reason}") from exc


def _reset_default_user_data(default_user_id: str) -> None:
    sql = (
        f"DELETE FROM pending_approvals WHERE user_id = '{default_user_id}'; "
        f"DELETE FROM context_items WHERE user_id = '{default_user_id}'; "
        f"DELETE FROM tasks WHERE user_id = '{default_user_id}'; "
        f"DELETE FROM inbox_raw WHERE user_id = '{default_user_id}'; "
        f"DELETE FROM watcher_sessions WHERE user_id = '{default_user_id}'; "
        f"DELETE FROM agent_traces WHERE user_id = '{default_user_id}'; "
        f"DELETE FROM llm_usage_logs WHERE user_id = '{default_user_id}'; "
        f"DELETE FROM digest_items WHERE user_id = '{default_user_id}';"
    )
    proc = subprocess.run(
        ["docker", "compose", "exec", "-T", "postgres", "psql", "-U", "corbenix", "-d", "corbenix", "-c", sql],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Database reset failed: {proc.stderr or proc.stdout}")


def seed_demo(*, reset: bool) -> None:
    env_map = _load_dotenv(REPO_ROOT / ".env")
    token = _cfg(env_map, "CORBENIX_API_TOKEN", "change-me-local-dev-token")
    api_port = _cfg(env_map, "API_PORT", "8000")
    web_port = _cfg(env_map, "WEB_PORT", "5173")
    base_url = os.environ.get("CORBENIX_API_BASE_URL") or f"http://localhost:{api_port}"
    default_user_id = _cfg(
        env_map, "CORBENIX_DEFAULT_USER_ID", "00000000-0000-0000-0000-000000000001"
    )

    health = _api_call(base_url, token, "GET", "/api/v1/health")
    if not isinstance(health, dict) or health.get("status") != "ok":
        raise RuntimeError(f"Corbenix API is not healthy: {health}")

    if reset:
        print("Resetting default-user demo data in PostgreSQL...")
        _reset_default_user_data(default_user_id)

    existing_tasks = _api_call(base_url, token, "GET", "/api/v1/tasks?status=open")
    if isinstance(existing_tasks, list) and any(
        isinstance(t, dict) and t.get("title") == "Hoàn thiện tài liệu kiến trúc Corbenix"
        for t in existing_tasks
    ):
        print("Demo data already loaded (pass --reset to wipe and re-seed cleanly).")
        print(f"Open Dashboard: http://localhost:{web_port}/")
        return

    now_vn = datetime.now(VN_TZ)
    yesterday_vn = (now_vn - timedelta(days=1)).replace(hour=17, minute=0, second=0, microsecond=0)
    tomorrow_vn = (now_vn + timedelta(days=1)).replace(second=0, microsecond=0)
    in_three_days_vn = (now_vn + timedelta(days=3)).replace(hour=19, minute=0, second=0, microsecond=0)

    print("1/4 Creating Vietnamese demo tasks across all 4 life areas...")
    t_arch = _api_call(
        base_url,
        token,
        "POST",
        "/api/v1/tasks",
        {
            "title": "Hoàn thiện tài liệu kiến trúc Corbenix",
            "description": "Rà soát lại lược đồ dữ liệu và tài liệu hướng dẫn triển khai.",
            "life_area": "work",
            "due_at": yesterday_vn.isoformat(),
            "is_important": True,
            "tier1_pinned": True,
            "first_step": "Mở mục tổng quan hệ thống và đánh dấu 3 điểm cần chỉnh cuối cùng.",
        },
    )
    arch_id = t_arch["id"] if isinstance(t_arch, dict) else None

    # 3 tasks sharing the same VN calendar day (tomorrow) to demonstrate Overload Alert (>=3/day)
    _api_call(
        base_url,
        token,
        "POST",
        "/api/v1/tasks",
        {
            "title": "Tổng hợp số liệu báo cáo tuần cho nhóm",
            "description": "Gửi bản tóm tắt tiến độ các đầu việc hoàn thành trong tuần.",
            "life_area": "work",
            "due_at": tomorrow_vn.replace(hour=10, minute=0).isoformat(),
            "is_important": True,
            "first_step": "Mở bảng tổng hợp số liệu và điền cột kết quả tuần này.",
        },
    )
    t_study = _api_call(
        base_url,
        token,
        "POST",
        "/api/v1/tasks",
        {
            "title": "Ôn lại bài giảng Xác suất Thống kê chương 4",
            "description": "Làm 5 bài tập về phân phối chuẩn và công thức Bayes.",
            "life_area": "study",
            "due_at": tomorrow_vn.replace(hour=14, minute=0).isoformat(),
            "is_important": False,
            "first_step": "Mở vở ghi chương 4 và xem lại ví dụ mẫu đầu tiên.",
        },
    )
    study_id = t_study["id"] if isinstance(t_study, dict) else None

    _api_call(
        base_url,
        token,
        "POST",
        "/api/v1/tasks",
        {
            "title": "Kiểm tra cấu hình sao lưu cho dự án cá nhân",
            "description": "Đảm bảo dữ liệu PostgreSQL định kỳ có thể khôi phục gọn nhẹ.",
            "life_area": "personal_project",
            "due_at": tomorrow_vn.replace(hour=17, minute=30).isoformat(),
            "is_important": True,
        },
    )
    _api_call(
        base_url,
        token,
        "POST",
        "/api/v1/tasks",
        {
            "title": "Mua quà sinh nhật cho mẹ và đặt lịch khám định kỳ",
            "life_area": "life",
            "due_at": in_three_days_vn.isoformat(),
            "is_important": False,
        },
    )

    print("2/4 Saving linked Context Items for 'Tài liệu liên quan'...")
    _api_call(
        base_url,
        token,
        "POST",
        "/api/v1/context-items",
        {
            "title": "Tài liệu kiến trúc Corbenix & quy chuẩn API",
            "content": "Tổng hợp các nguyên tắc tách bạch sắp xếp xác định bằng SQL và phần gợi ý AI.",
            "source_url": "https://example.com/corbenix-architecture",
            "life_area": "work",
            "task_id": arch_id,
        },
    )
    _api_call(
        base_url,
        token,
        "POST",
        "/api/v1/context-items",
        {
            "title": "Tóm tắt công thức Xác suất Thống kê chương 4",
            "content": "Công thức Bayes, kỳ vọng, phương sai và bảng tra phân phối chuẩn.",
            "source_url": "https://example.com/xac-suat-chuong-4",
            "life_area": "study",
            "task_id": study_id,
        },
    )

    print("3/4 Running Lossless AI Quick Capture ('Mới từ hộp thư' + 'Xem tin nhắn gốc')...")
    _api_call(
        base_url,
        token,
        "POST",
        "/api/v1/inbox/capture",
        {
            "text": (
                "Nhắc gọi điện xác nhận lịch hẹn nha sĩ sáng thứ Hai; "
                "lưu tài liệu tối ưu Postgres HNSW tại https://example.com/postgres-hnsw"
            ),
            "source_channel": "web",
        },
    )

    print("4/4 Triggering 1 pending HITL approval in 'Chờ duyệt'...")
    _api_call(
        base_url,
        token,
        "POST",
        "/api/v1/inbox/capture",
        {
            "text": "Dời hạn việc Tổng hợp số liệu báo cáo tuần cho nhóm sang ngày kia lúc 16:00",
            "source_channel": "telegram_text",
        },
    )

    # 5. Daily Tech Digest items across today (3) + past 2 days (2), including 1 saved bookmark
    digest_seeds = [
        {
            "title": "Xây dựng Agent hiệu quả trong Production với Tool Contract rõ ràng",
            "source_name": "Anthropic Engineering",
            "source_url": "https://www.anthropic.com/engineering/building-effective-agents",
            "category": "ai_models",
            "published_date": now_vn.date().isoformat(),
            "summary": (
                "Tổng hợp các mẫu kiến trúc agent thực chiến: ưu tiên workflow có cấu trúc trước, "
                "giữ tool schema chặt chẽ bằng Pydantic/JSON Schema và luôn đặt điểm dừng kiểm chứng."
            ),
            "key_takeaways": [
                "Luôn tách workflow tất định khỏi vòng lặp agent mở để giảm chi phí token và lỗi dây chuyền.",
                "Mỗi tool cần doc/contract rõ ràng như tài liệu cho kỹ sư mới, tránh overload nhiều mục đích.",
                "Áp dụng Human-in-the-Loop cho thao tác ghi dữ liệu hoặc gửi tin ra ngoài hệ thống.",
            ],
            "reader_content": (
                "Trong thực tế vận hành, phần lớn bài toán trợ lý cá nhân không cần một vòng lặp tự trị không giới hạn.\n\n"
                "Khi định tuyến rành mạch thành các bước phân loại, trích xuất có schema (structured output) và xác nhận "
                "HITL trước hành động ghi, độ ổn định tăng vọt đồng thời dễ đo lường latency theo từng span.\n\n"
                "Với các tác vụ đa bước, việc lưu checkpoint trạng thái vào PostgreSQL giúp khôi phục phiên làm việc an toàn "
                "mà không mất ngữ cảnh hoặc lặp lại thao tác đã duyệt."
            ),
            "is_saved": True,
            "is_read": False,
        },
        {
            "title": "MVCC và Checkpointer bền vững trên PostgreSQL cho hàng đợi tác vụ",
            "source_name": "PostgreSQL Docs",
            "source_url": "https://www.postgresql.org/docs/current/mvcc.html",
            "category": "engineering",
            "published_date": now_vn.date().isoformat(),
            "summary": (
                "Cách tận dụng isolation snapshot của PostgreSQL để lưu trạng thái agent, "
                "tránh lock contention khi nhiều job nền ghi log telemetry và approval đồng thời."
            ),
            "key_takeaways": [
                "Snapshot isolation đảm bảo tác vụ đọc dashboard không chặn tác vụ ghi trace/usage.",
                "Giữ transaction ngắn bằng cách thực thi LLM call ngoài phạm vi phiên DB đang mở.",
                "Đánh index composite trên (user_id, created_at) và (user_id, published_date) cho truy vấn phân trang nhanh.",
            ],
            "reader_content": (
                "Một lỗi phổ biến khi tích hợp LLM vào FastAPI async là giữ session SQLAlchemy mở suốt thời gian gọi API bên ngoài.\n\n"
                "Thay vì mở transaction dài, hãy tách rành mạch: đọc cấu hình và commit nhẹ, thực thi HTTP request đến model provider, "
                "sau đó mở phiên ghi ngắn để lưu span telemetry và bản ghi kết quả.\n\n"
                "Kết hợp composite index theo user_id và ngày xuất bản giúp truy vấn lịch sử hàng nghìn dòng luôn ổn định dưới vài mili-giây."
            ),
            "is_saved": False,
            "is_read": True,
        },
        {
            "title": "Hybrid Search với pgvector và Reciprocal Rank Fusion cho trí nhớ dài hạn",
            "source_name": "pgvector Repository",
            "source_url": "https://github.com/pgvector/pgvector",
            "category": "tooling",
            "published_date": now_vn.date().isoformat(),
            "summary": (
                "Kết hợp vector cosine similarity với từ khóa chính xác giúp tìm lại ghi chú kỹ thuật, "
                "mã lỗi và link tài liệu tiếng Việt chuẩn xác hơn hẳn thuần embedding."
            ),
            "key_takeaways": [
                "Embedding mạnh về ngữ nghĩa nhưng dễ bỏ sót mã ID, tên biến hoặc thuật ngữ ngắn.",
                "Trọng số RRF (k=60) hòa trộn hai danh sách xếp hạng mà không cần chuẩn hóa điểm thô.",
                "Lọc theo nguồn tin (personal_project, work, digest) giảm nhiễu ngữ cảnh đưa vào prompt.",
            ],
            "reader_content": (
                "Khi kho tri thức cá nhân vượt quá vài trăm ghi chú, người dùng thường tìm cả ý niệm mơ hồ lẫn tên module cụ thể.\n\n"
                "Hybrid retrieval chạy song song truy vấn vector trên pgvector và so khớp từ khóa có dấu/không dấu, sau đó hợp nhất qua "
                "công thức Reciprocal Rank Fusion để đẩy các đoạn vừa trúng từ khóa vừa sát ngữ cảnh lên top 5."
            ),
            "is_saved": False,
            "is_read": False,
        },
        {
            "title": "Structured Outputs nghiêm ngặt giúp giảm lỗi parse JSON trong Agent Pipeline",
            "source_name": "Google AI for Developers",
            "source_url": "https://ai.google.dev/gemini-api/docs/structured-output",
            "category": "big_tech",
            "published_date": (now_vn - timedelta(days=1)).date().isoformat(),
            "summary": (
                "Cơ chế ràng buộc JSON Schema ở tầng decoding loại bỏ markdown fence thừa và sai kiểu dữ liệu, "
                "đảm bảo luồng bóc tách đầu việc và bước đầu tiên chạy ổn định."
            ),
            "key_takeaways": [
                "Luôn kiểm chứng lại kết quả sau khi parse bằng Pydantic v2 thay vì tin tưởng hoàn toàn JSON trả về.",
                "Khi primary provider gặp lỗi schema hoặc HTTP 5xx, failover sang backup giúp giữ trải nghiệm liền mạch.",
                "Không nhúng thẳng prompt dài trong source Python mà quản lý theo file YAML có version hash.",
            ],
            "reader_content": (
                "Structured outputs kết hợp validation Pydantic ở lớp ứng dụng tạo thành hai lớp bảo vệ cho pipeline tự động.\n\n"
                "Ngoài việc giảm retry tốn kém, mỗi prompt YAML được gắn mã băm version giúp theo dõi chính xác trên màn hình Trace "
                "xem phiên bản prompt nào gây tăng độ trễ hoặc tăng lượng token bất thường."
            ),
            "is_saved": False,
            "is_read": False,
        },
        {
            "title": "Thiết kế hàng rào Human-in-the-Loop an toàn với Idempotency & Expiry",
            "source_name": "Patterns of Distributed Systems",
            "source_url": "https://martinfowler.com/articles/patterns-of-distributed-systems/",
            "category": "engineering",
            "published_date": (now_vn - timedelta(days=2)).date().isoformat(),
            "summary": (
                "Đảm bảo mọi thao tác thay đổi lịch hoặc dữ liệu quan trọng qua chat/Telegram đều đi qua đề xuất có hạn chờ "
                "và không bao giờ thực thi trùng lặp khi người dùng bấm xác nhận hai lần."
            ),
            "key_takeaways": [
                "Mỗi PendingApproval gắn trạng thái chờ và thời điểm hết hạn tự động theo lịch dọn nền.",
                "Hàng đợi duyệt cần giữ payload chuẩn hóa để hiển thị minh bạch trên cả Web UI lẫn Telegram.",
                "Kiểm tra URL an toàn (chỉ cho phép http/https) trước khi lưu bất kỳ nguồn đọc nào từ bên ngoài.",
            ],
            "reader_content": (
                "Trong kiến trúc trợ lý cá nhân đồng bộ đa kênh (Web + Telegram), người dùng có thể bấm duyệt gần như cùng lúc.\n\n"
                "Việc khóa chuyển trạng thái một chiều pending -> approved và tự động hết hạn các đề xuất quá cũ tránh hoàn toàn "
                "rủi ro thực thi muộn một thay đổi ngữ cảnh đã lỗi thời."
            ),
            "is_saved": False,
            "is_read": True,
        },
    ]
    digest_created = 0
    for article in digest_seeds:
        _api_call(base_url, token, "POST", "/api/v1/digest", article)
        digest_created += 1

    dashboard = _api_call(base_url, token, "GET", "/api/v1/dashboard")
    alerts = dashboard.get("alerts", {}) if isinstance(dashboard, dict) else {}
    pending = dashboard.get("pending_approvals", []) if isinstance(dashboard, dict) else []

    print("")
    print("Seed complete!")
    print(f"  - Open tasks: {alerts.get('open_total', '?')}")
    print(f"  - Overload days flagged: {len(alerts.get('overload_days', []))}")
    print(f"  - Pending approvals in 'Chờ duyệt': {len(pending)}")
    print(f"  - Curated Daily Tech Digest items: {digest_created} (1 saved)")
    print(f"  - Open Web Dashboard: http://localhost:{web_port}/")
    print(f"  - Local access token: {token}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed disposable Vietnamese demo data for Corbenix.")
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Clear existing default-user rows before seeding fresh demo data.",
    )
    args = parser.parse_args()
    try:
        seed_demo(reset=args.reset)
        return 0
    except Exception as exc:  # noqa: BLE001
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
