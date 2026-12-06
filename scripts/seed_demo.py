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

    # 5. Daily Tech Digest items across 3-day window (2 today, 1 yesterday, 1 two days ago; 1 saved)
    digest_seeds = [
        {
            "title": "Tool Contract giúp Agent ổn định trên Production",
            "source_name": "Anthropic Engineering",
            "source_url": "https://www.anthropic.com/engineering/building-effective-agents",
            "category": "ai_models",
            "published_date": now_vn.date().isoformat(),
            "summary": (
                "Ưu tiên workflow tất định kết hợp JSON Schema chặt chẽ để giảm lỗi gọi công cụ và giữ chi phí ổn định."
            ),
            "key_takeaways": [
                "Tách bước phân loại có schema khỏi vòng lặp mở để dễ kiểm soát độ trễ.",
                "Giữ điểm dừng Human-in-the-Loop trước mọi thao tác thay đổi dữ liệu.",
            ],
            "reader_content": (
                "Phần lớn tác vụ trợ lý cá nhân vận hành tin cậy hơn khi thiết kế theo luồng tất định, "
                "trong đó mỗi tool đều có schema đầu vào/đầu ra rõ ràng bằng Pydantic.\n\n"
                "Kết hợp lưu checkpoint PostgreSQL và xác nhận HITL cho thao tác ghi giúp hệ thống an toàn, "
                "dễ theo dõi qua từng span telemetry."
            ),
            "is_saved": True,
            "is_read": False,
        },
        {
            "title": "PostgreSQL Checkpointer bền vững cho tác vụ bất đồng bộ",
            "source_name": "PostgreSQL Docs",
            "source_url": "https://www.postgresql.org/docs/current/mvcc.html",
            "category": "engineering",
            "published_date": now_vn.date().isoformat(),
            "summary": (
                "Giữ transaction DB ngắn gọn tách khỏi thời gian gọi LLM giúp tránh lock contention trên bảng telemetry."
            ),
            "key_takeaways": [
                "Không giữ async SQLAlchemy session mở suốt thời gian chờ HTTP từ model provider.",
                "Đánh index composite theo (user_id, created_at) cho bảng traces phân trang mượt.",
            ],
            "reader_content": (
                "Snapshot isolation (MVCC) cho phép dashboard đọc song song khi worker nền ghi trace và pending approvals.\n\n"
                "Chỉ mở phiên ghi ngắn sau khi nhận phản hồi từ model giúp kết nối PostgreSQL luôn thông suốt."
            ),
            "is_saved": False,
            "is_read": True,
        },
        {
            "title": "Hybrid Search với pgvector & RRF cho ghi chú tiếng Việt",
            "source_name": "pgvector Repository",
            "source_url": "https://github.com/pgvector/pgvector",
            "category": "tooling",
            "published_date": (now_vn - timedelta(days=1)).date().isoformat(),
            "summary": (
                "Hòa trộn vector cosine similarity với Full-Text không dấu giúp tìm đúng cả ý niệm lẫn mã lỗi ngắn."
            ),
            "key_takeaways": [
                "RRF (k=60) ghép hai bảng xếp hạng mà không cần chuẩn hóa điểm thô.",
                "Bổ sung FTS không dấu khắc phục điểm yếu của embedding với tên module và ID.",
            ],
            "reader_content": (
                "Hybrid retrieval kết hợp đồng thời pgvector và PostgreSQL unaccent tsvector.\n\n"
                "Những đoạn ghi chú trùng cả từ khóa chính xác lẫn ngữ nghĩa sẽ nổi lên đầu trong top ngữ cảnh."
            ),
            "is_saved": False,
            "is_read": False,
        },
        {
            "title": "Structured Outputs giảm lỗi parse JSON trong Pipeline",
            "source_name": "Google AI for Developers",
            "source_url": "https://ai.google.dev/gemini-api/docs/structured-output",
            "category": "big_tech",
            "published_date": (now_vn - timedelta(days=2)).date().isoformat(),
            "summary": (
                "Ràng buộc JSON Schema ở tầng decoding loại bỏ markdown fence thừa và bảo đảm khớp kiểu Pydantic v2."
            ),
            "key_takeaways": [
                "Luôn kiểm chứng lại JSON sau decoding bằng Pydantic và dự phòng provider backup.",
                "Quản lý prompt theo file YAML gắn version hash thay vì hardcode trong mã Python.",
            ],
            "reader_content": (
                "Structured outputs kết hợp failover sang provider dự phòng giữ luồng tách việc chạy liền mạch.\n\n"
                "Mỗi phiên bản prompt YAML đều gắn hash rõ ràng để đối chiếu trên màn hình Giám sát."
            ),
            "is_saved": False,
            "is_read": False,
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
    print(f"  - Curated Daily Tech Digest items: {digest_created} (1 saved, 3-day window)")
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
