# Task report — T-001 — DEV2
- Plan revision / contract version: `2` / `1.0`
- Lease generation / worker ID: `1` / `5e8459d6-d4cd-47c1-9118-dd597fd0da62`
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / commit or diff reference: `c:/Users/huynh/Study/Ideas Project/corbenix` | branch `feat/phase1-corbenix-core` | base `fd8b50591483f236347dab2608cc18329ad459b4` (uncommitted Wave 0 changes on branch; pre-existing Coordinator doc edits in `docs/{PLAN,PROJECT_STATE,SPEC}.md` and `inputs/NOTES.md` untouched)
- Result: REVIEW_READY

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T001-01 | `.env.example` copied to disposable `.env`; `docker compose up -d --build` starts `postgres` (`pgvector/pgvector:pg16`), `api` (`python:3.12-slim`, `uvicorn --workers 1`, `/data/media`), and `web` healthy; `GET /api/v1/health` returns 200 `{status: "ok", db: "ok", pgvector: true, version: "1.0"}` | All 3 containers (`corbenix-postgres`, `corbenix-api`, `corbenix-web`) running healthy; `/data/media` present; single uvicorn `--workers 1` process verified; `GET http://localhost:8000/api/v1/health` returned `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` | PASS | `docker compose ps`, `Invoke-RestMethod http://localhost:8000/api/v1/health`, `ls -ld /data/media`, `/proc/*/cmdline` |
| AC-T001-02 | Clean Postgres -> `alembic upgrade head` installs `vector` & `unaccent`, `IMMUTABLE` `corbenix_unaccent` + triggers for `search_tsv`, all 7 business tables with `user_id` UUID and 768-d HNSW indexes, partial unique index on `pending_approvals`, and `alembic/env.py` `include_object` ignoring `checkpoint*` | Verified full `alembic downgrade base` -> `alembic upgrade head` -> `alembic check` (`No new upgrade operations detected.`); verified via live Postgres queries in pytest (`provolatile::text == 'i'`, 7 tables, `vector(768)` + HNSW, FTS triggers, partial unique index allowing historical resolved rows and rejecting duplicate `pending`, and AST-extracted `include_object`) | PASS | `alembic upgrade head`, `alembic check` (`task-313`), `alembic downgrade base && upgrade head` (`task-249`), `pytest tests/unit/test_health_and_schema.py -v` |
| AC-T001-03 | All Phase 1 Python & Node deps locked (`author: Huynh Gia Han`), backend unit test & frontend typecheck/build exit 0, `main.py` mounts stub `core_routers.register(app)` & `agent_routers.register(app)` + lifespans | Python deps in `apps/api/pyproject.toml` & Node deps in `apps/web/package.json` + `package-lock.json` locked with author `Huynh Gia Han`; `pytest` `8 passed` (`0.47s`), `typecheck` exit 0, `lint` exit 0, `vitest` exit 0 (`--passWithNoTests`), `build` exit 0; `create_app()` mounts both stub registrars and lifespans | PASS | `apps/api/pyproject.toml`, `apps/web/package.json`, `apps/web/package-lock.json`, `pytest` & `npm` outputs (`task-313`) |
| AC-T001-04 | Official PO logo `assets/logo-corbenix-official.jpg` copied into `apps/web/public/` and referenced in `vite-plugin-pwa` manifest icons | `assets/logo-corbenix-official.jpg` copied untouched (`151,277` bytes) alongside derived castle-emblem PNG icons (`pwa-192x192.png`, `pwa-512x512.png`, `apple-touch-icon.png`, `corbenix-castle-mark.png`, `favicon-32x32.png`); `dist/manifest.webmanifest` lists `/pwa-192x192.png`, `/pwa-512x512.png`, and `/logo-corbenix-official.jpg` and is served by nginx as `application/manifest+json` | PASS | `apps/web/public/`, `apps/web/dist/manifest.webmanifest`, `Invoke-WebRequest http://localhost:5173/manifest.webmanifest` |
| AC-T001-05 | Combined `postgres` + `api` + `web` RSS under `docker stats --no-stream` <= 1.2 GB | `corbenix-postgres` `39.8 MiB` + `corbenix-api` `61.95 MiB` + `corbenix-web` `18.37 MiB` = **`120.12 MiB` (~0.12 GB)** | PASS | `docker stats --no-stream corbenix-postgres corbenix-api corbenix-web` (`task-313`) |

## Changes / files
- **Deleted unused template placeholders:** `backend/.gitkeep`, `frontend/.gitkeep`, `src/.gitkeep`, `tests/.gitkeep`
- **Root / Docker / Env:** `.env.example`, `docker-compose.yml` (disposable `.env` created locally and gitignored)
- **Watcher placeholder:** `apps/watcher/.gitkeep`
- **API (`apps/api/`):**
  - `apps/api/pyproject.toml`, `apps/api/Dockerfile`, `apps/api/alembic.ini`
  - `apps/api/alembic/env.py`, `apps/api/alembic/script.py.mako`, `apps/api/alembic/versions/0001_initial_schema.py`
  - `apps/api/app/__init__.py`, `apps/api/app/config.py`, `apps/api/app/main.py`
  - `apps/api/app/core/__init__.py`, `apps/api/app/core/db.py`
  - `apps/api/app/core_routers.py`, `apps/api/app/agent_routers.py`
  - `apps/api/app/modules/__init__.py`, `apps/api/app/modules/{inbox,planning,memory,approvals,telemetry,watchdog}/{__init__.py,models.py}`
  - `apps/api/tests/__init__.py`, `apps/api/tests/conftest.py`, `apps/api/tests/unit/__init__.py`, `apps/api/tests/unit/test_health_and_schema.py`
- **Web (`apps/web/`):**
  - `apps/web/package.json`, `apps/web/package-lock.json`, `apps/web/Dockerfile`, `apps/web/vite.config.ts`, `apps/web/tsconfig.json`, `apps/web/tsconfig.node.json`, `apps/web/postcss.config.js`, `apps/web/tailwind.config.ts`, `apps/web/index.html`
  - `apps/web/public/{logo-corbenix-official.jpg,corbenix-castle-mark.png,pwa-192x192.png,pwa-512x512.png,apple-touch-icon.png,favicon-32x32.png}`
  - `apps/web/src/{main.tsx,App.tsx,index.css}` (minimal Illuminated Ledger bootstrap shell only; `T-005` views excluded)

## Commands and observed results
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `docker compose up -d --build` (initial full stack) | Host Windows + Docker Desktop 27.5.1 | 0 | PASS | `corbenix-postgres`, `corbenix-api`, `corbenix-web` created & started healthy (`task-230`) |
| `docker compose exec -T api alembic downgrade base` / `upgrade head` / `check` | Docker `api` (`python:3.12-slim`) | 0 / 0 / 0 | PASS | Clean roundtrip & `No new upgrade operations detected.` (`task-249`) |
| `docker compose up -d --build web` | Host Windows + Docker Desktop | 0 | PASS | Rebuilt `corbenix-web` with `application/manifest+json` (`task-313`) |
| `npm --prefix apps/web run typecheck` | Host Windows Node v22.18.0 | 0 | PASS | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit` (`task-313`) |
| `npm --prefix apps/web run lint` | Host Windows Node v22.18.0 | 0 | PASS | `eslint src --ext ts,tsx --max-warnings 0` (`task-313`) |
| `npm --prefix apps/web run test` | Host Windows Node v22.18.0 | 0 | PASS | `vitest run --passWithNoTests` (`task-313`) |
| `npm --prefix apps/web run build` | Host Windows Node v22.18.0 | 0 | PASS | Vite + Workbox PWA bundle (`dist/sw.js`, `dist/manifest.webmanifest` 0.51 kB) (`task-313`) |
| `docker compose exec -T api alembic upgrade head` | Docker `api` | 0 | PASS | At `0001_initial_schema` (`task-313`) |
| `docker compose exec -T api alembic check` | Docker `api` | 0 | PASS | `No new upgrade operations detected.` (`task-313`) |
| `docker compose exec -T api pytest tests/unit/test_health_and_schema.py -v` | Docker `api` (`python:3.12.16`) | 0 | PASS | `8 passed, 1 warning in 0.47s` (`task-313`) |
| `Invoke-RestMethod http://localhost:8000/api/v1/health` | Host -> Docker `api` | 0 | PASS | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` (`task-313`) |
| `(Invoke-WebRequest -UseBasicParsing http://localhost:5173/manifest.webmanifest).Headers['Content-Type']` | Host -> Docker `web` | 0 | PASS | `application/manifest+json` (`task-313`) |
| `docker stats --no-stream corbenix-postgres corbenix-api corbenix-web` | Host Docker Engine | 0 | PASS | `39.8 MiB + 61.95 MiB + 18.37 MiB = 120.12 MiB` (`task-313`) |

## Findings (BUG-ID, severity, repro, expected/actual)
None unresolved. Issues caught and resolved during self-test:
1. `provolatile` in `pg_proc` returned `b'i'` under `asyncpg`; fixed query to `provolatile::text`.
2. `Task` FK validation raised `NoReferencedTableError` when `InboxRaw` was not yet imported; registered all 6 module `models` cleanly in `apps/api/app/main.py` and `apps/api/tests/conftest.py` using non-shadowing `from ... import models as _...` imports.
3. `tsc -b` emitted stray `.js`/`.d.ts`/`.tsbuildinfo` files beside `vite.config.ts` and `tailwind.config.ts`; switched `tsconfig.node.json` to `noEmit: true` and removed the emitted artifacts.

## Limitations / risk / unresolved items
- **Browser Service Worker cache note for `T-005`:** Live browser checks confirmed clean rendering on `1440x900` and `375x812`, while the follow-up reload in the same persistent browser session received the Workbox precached `manifest.webmanifest` from the first run (`application/octet-stream`), and `?cb=2` hit Workbox `navigateFallback` returning `index.html`. Direct HTTP check against nginx confirmed `application/manifest+json`. Recommend configuring `workbox.navigateFallbackDenylist: [/^\/api/, /^\/manifest\.webmanifest$/]` in `T-005`.
- **Docker Desktop daemon:** Docker Desktop is kept running via a DEV2 background daemon (`task-224`) so QA/Reviewer can inspect the live Compose stack immediately.
- **Unrelated repo changes:** `docs/PLAN.md`, `docs/PROJECT_STATE.md`, `docs/SPEC.md`, and `inputs/NOTES.md` were modified before `T-001` assignment and left untouched.

## Remaining work / next owner
- Independent G4 QA review of `T-001` by standalone **Reviewer** (`bf30525b-f8fe-4b1b-a152-33bddb5ef743`). Once `T-001` passes QA and Coordinator marks `DONE`, Wave 1 (`T-002` DEV1 || `T-005` DEV2) is unblocked.

## Browser verification (if affected UI)
- **Verified URLs / health:** `http://localhost:8000/api/v1/health` (HTTP 200 `{status: "ok", db: "ok", pgvector: true, version: "1.0"}`), `http://localhost:5173/` (HTTP 200).
- **Subagent & host-verified facts (`b6a75eea-ec19-4b1a-bb1a-3db12c153366`):** `visited_origins: http://localhost:5173`, `blocked_origins: none`, `latest_screenshot: C:/Users/huynh/.gemini/antigravity/brain/5e8459d6-d4cd-47c1-9118-dd597fd0da62/browser_evidence/b6a75eea-ec19-4b1a-bb1a-3db12c153366/final_step_24.png`.
- **Viewports & observations:**
  - `1440x900` desktop & `375x812` mobile: Illuminated Ledger warm vellum `#F6F1E7` / ivory `#FFFDF8` shell rendered with `Newsreader` + `Inter` + `JetBrains Mono`, official logo `/logo-corbenix-official.jpg` (`96x96`, visible), Lucide `ShieldCheck` icon, badge `"Phase 1 Foundation Ready"`, heading `"Corbenix Control Tower"`, footer `"Corbenix · by Huynh Gia Han"`, and zero horizontal overflow (`html`/`body` width matched viewport width).
  - Reload (`page.reload()`): `9/9` requests HTTP 200 (`0` console errors, `0` failed requests).
  - Visual confirmation: Inspected `final_step_10.png` and `final_step_24.png` directly via `read_file`.
