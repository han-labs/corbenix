# Technology stack — CONFIRMED (2026-12-05, PO A1 + A6)

Locked per `inputs/srs/corbenix_srs_v1.0.md` Section 2 & 3.1 and confirmed by PO on 2026-12-05:

| Hạng mục | Lựa chọn đã xác nhận | Trạng thái |
|---|---|---|
| Ngôn ngữ / runtime | Python 3.12+ (Backend in Docker `python:3.12-slim`; Windows Watcher in Phase 2), TypeScript / Node 20+ (Frontend) | CONFIRMED |
| Frontend / UI | React 19, TypeScript, Vite, Tailwind CSS, `vite-plugin-pwa`, TanStack Query, Lucide React SVG icons (`ui-ux-pro-max` installed locally) | CONFIRMED |
| Backend & Orchestration | FastAPI, LangGraph (`AsyncPostgresSaver`, `StateGraph`, `interrupt()`), Pydantic v2 + `pydantic-settings`, SQLAlchemy 2.0 (Async / `asyncpg`), Alembic, APScheduler (`Asia/Ho_Chi_Minh`) | CONFIRMED |
| Data store | PostgreSQL 16 + `pgvector` (single container: business tables, `unaccent` + `simple` FTS, HNSW vector + RRF `k=60`, LangGraph checkpoints, OTel-aligned telemetry) | CONFIRMED |
| AI / Model Routing | Provider-agnostic via `.env` + pluggable mock/stub for offline dev/CI: Gemini Flash (reasoning, image multimodal, embeddings), Groq (fast response + Whisper large-v3 Vietnamese STT), OpenRouter (optional fallback) | CONFIRMED |
| Integration / Protocol | Telegram Bot API (Long Polling + `TELEGRAM_ALLOWED_USER_ID`), REST + WebSocket (Phase 1 REST; Phase 2 WS live watchdog & Bidirectional MCP) | CONFIRMED |
| Packaging / Deploy | Docker Compose (`postgres` + `api` + `web`), `.env.example`, Tailscale HTTPS for iPhone PWA post-Phase 1 | CONFIRMED |
| Testing & Eval | `pytest` (`tests/unit/`, `tests/evals/` with >=30 Vietnamese Golden Dataset; offline CI mode + `--live` on-demand), Vitest / typecheck / build, live browser verification (1440px desktop + 375px iPhone viewport) | CONFIRMED |
