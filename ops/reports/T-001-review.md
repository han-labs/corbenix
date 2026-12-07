# Task report — T-001 — QA / Reviewer
- Plan revision / contract version: `2` / `1.0`
- Lease generation / reviewer ID: `1` / `bf30525b-f8fe-4b1b-a152-33bddb5ef743`
- Actual model / effort: Gemini 4 Hydrogen (XHigh)
- Workspace / branch / commit or diff reference: `c:/Users/huynh/Study/Ideas Project/corbenix` | branch `feat/phase1-corbenix-core` | base `fd8b50591483f236347dab2608cc18329ad459b4` + uncommitted `T-001` changes (pre-existing Coordinator doc edits in `docs/{PLAN,PROJECT_STATE,SPEC}.md` and `inputs/NOTES.md` noted separately; zero source edits by QA)
- Environment & URLs: Local Docker Compose (`corbenix-postgres`, `corbenix-api` at `http://localhost:8000`, `corbenix-web` at `http://localhost:5173`)
- Result: **PASS**

## AC coverage
| AC/REQ | Expected | Actual | Result | Evidence |
|---|---|---|---|---|
| AC-T001-01 (`REQ-001`, `REQ-002`) | `.env` disposable & gitignored; `postgres` (`pgvector/pgvector:pg16`), `api` (`python:3.12-slim`, `uvicorn --workers 1`, `/data/media`), `web` healthy; `GET /api/v1/health` returns HTTP 200 `{status: "ok", db: "ok", pgvector: true, version: "1.0"}` | `git check-ignore -v .env` matched `.gitignore:2:.env`; all 3 containers Up (healthy); container runs Python `3.12.16` + `/usr/local/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1` with `/data/media`; `GET http://localhost:8000/api/v1/health` returned `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` | PASS | `git check-ignore`, `docker compose ps`, `/proc/*/cmdline`, `Invoke-RestMethod http://localhost:8000/api/v1/health` |
| AC-T001-02 (`REQ-002`) | `alembic upgrade head` installs `vector` & `unaccent`, `IMMUTABLE` `corbenix_unaccent` + triggers for `search_tsv`, all 7 business tables with `user_id` UUID, 768-d HNSW indexes, partial unique index on `pending_approvals`, and `alembic/env.py` `include_object` ignoring `checkpoint*` | Inspected `0001_initial_schema.py`, `alembic/env.py`, and all 6 `modules/*/models.py`; `alembic current` at `0001_initial_schema (head)`, `alembic check` returned `No new upgrade operations detected.` (exit 0); live Postgres pytest verified extensions, `provolatile::text == 'i'`, 7 tables with `user_id`, `vector(768)` + HNSW, Vietnamese FTS triggers, partial unique index (`pending`/`resolving`), and `include_object` | PASS | `apps/api/alembic/versions/0001_initial_schema.py`, `apps/api/alembic/env.py`, `alembic current`, `alembic check`, `pytest tests/unit/test_health_and_schema.py -v` (`8 passed`) |
| AC-T001-03 (`REQ-001`, `REQ-019`) | Phase 1 Python & Node deps locked (`author: Huynh Gia Han`), backend unit test & frontend typecheck/build exit 0, `main.py` mounts stub `core_routers.register(app)` & `agent_routers.register(app)` + lifespans, unused template dirs removed | `pyproject.toml` (`authors = [{ name = "Huynh Gia Han" }]`) and `package.json` (`"author": "Huynh Gia Han"`) + `package-lock.json` verified; all Phase 1 Python deps imported cleanly inside `corbenix-api`; `pytest` `8 passed` (`0.42s`), `typecheck` exit 0, `lint` exit 0, `vitest` exit 0, `build` exit 0; `main.py` wires `core_routers` + `agent_routers` stubs & lifespans; `backend/`, `frontend/`, `src/`, `tests/` removed | PASS | `apps/api/pyproject.toml`, `apps/web/package.json`, `apps/api/app/main.py`, `python -c "import ..."`, `pytest`, `npm run typecheck/lint/test/build`, `Test-Path` |
| AC-T001-04 (`REQ-019`) | Official PO logo `assets/logo-corbenix-official.jpg` copied into `apps/web/public/` and referenced in `vite-plugin-pwa` manifest icons | SHA-256 of `assets/logo-corbenix-official.jpg` and `apps/web/public/logo-corbenix-official.jpg` identical (`A6BE765EE5EB3BD94E633624BD3B496CC712C3A5083AB36990E6AEA5E52FCB1C`); visually verified derived `pwa-192x192.png` and `corbenix-castle-mark.png`; `dist/manifest.webmanifest` includes `/pwa-192x192.png`, `/pwa-512x512.png`, `/logo-corbenix-official.jpg` and `by Huynh Gia Han`; nginx serves `/manifest.webmanifest` as `200` `application/manifest+json` | PASS | `Get-FileHash`, `read_file` on PNGs, `apps/web/dist/manifest.webmanifest`, `Invoke-WebRequest http://localhost:5173/manifest.webmanifest` |
| AC-T001-05 (`REQ-017`) | Combined `postgres` + `api` + `web` RSS under `docker stats --no-stream` <= 1.2 GB | `corbenix-postgres` `39.84 MiB` + `corbenix-api` `62.81 MiB` + `corbenix-web` `18.39 MiB` = **`121.04 MiB` (~0.118 GB)** | PASS | `docker stats --no-stream corbenix-postgres corbenix-api corbenix-web` |

## Changes / files audited
- Verified against `ops/tasks/T-001.md` allowed scope via `git status -uall --short` and `git diff --stat`:
  - Deleted unused placeholders: `backend/.gitkeep`, `frontend/.gitkeep`, `src/.gitkeep`, `tests/.gitkeep`.
  - Added strictly within `T-001` scope: `.env.example`, `docker-compose.yml`, `apps/watcher/.gitkeep`, `apps/api/**` (`pyproject.toml`, `Dockerfile`, `alembic.ini`, `alembic/**`, `app/{__init__,main,config,core_routers,agent_routers}.py`, `app/core/{__init__,db}.py`, `app/modules/*/models.py`, `tests/**`), `apps/web/**` (`package.json`, `package-lock.json`, `Dockerfile`, `vite.config.ts`, `tsconfig*.json`, `postcss.config.js`, `tailwind.config.ts`, `index.html`, `public/**`, `src/{main.tsx,App.tsx,index.css}`).
  - Pre-existing unrelated working-tree modifications outside `T-001`: `docs/PLAN.md`, `docs/PROJECT_STATE.md`, `docs/SPEC.md`, `inputs/NOTES.md` (Coordinator Wave/G2 edits; untouched by DEV2).
  - Secrets hygiene: `.env` is ignored by `.gitignore` and absent from tracked/untracked Git status; `.env.example` contains placeholder/empty keys only.

## Commands and observed results (independently executed by QA)
| Command | Environment | Exit code | Result | Evidence |
|---|---|---|---|---|
| `git status -uall --short` & `git diff --stat` & `git check-ignore -v .env` | Host Windows | 0 (git status exited 1 only from PS stderr formatting on CRLF warning) | PASS | Verified scope boundaries & `.env` ignored |
| `docker compose ps` | Host Windows + Docker | 0 | PASS | `corbenix-postgres`, `corbenix-api`, `corbenix-web` all `Up ... (healthy)` |
| `docker compose exec -T api sh -c "ls -ld /data/media ..."` & Python `/proc/*/cmdline` check | Docker `api` (`python:3.12.16`) | 0 | PASS | `/data/media` exists; `uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1` |
| `docker compose exec -T api alembic current` & `alembic check` | Docker `api` | 0 / 0 | PASS | `0001_initial_schema (head)`; `No new upgrade operations detected.` |
| `docker compose exec -T api pytest tests/unit/test_health_and_schema.py -v` | Docker `api` | 0 | PASS | `8 passed, 1 warning in 0.42s` |
| `docker compose exec -T api python -c "import fastapi, ..., pytest_asyncio; print('ALL_PHASE1_PY_DEPS_IMPORT_OK')"` | Docker `api` | 0 | PASS | `ALL_PHASE1_PY_DEPS_IMPORT_OK` |
| `Invoke-RestMethod http://localhost:8000/api/v1/health` | Host -> Docker `api` | 0 | PASS | `{"status":"ok","db":"ok","pgvector":true,"version":"1.0"}` |
| `Invoke-WebRequest -UseBasicParsing http://localhost:5173/manifest.webmanifest` | Host -> Docker `web` | 0 | PASS | HTTP `200`, `Content-Type: application/manifest+json` |
| `Get-FileHash assets/logo-corbenix-official.jpg, apps/web/public/logo-corbenix-official.jpg` | Host Windows | 0 | PASS | Identical SHA-256 `A6BE765E...52FCB1C` |
| `npm --prefix apps/web run typecheck` | Host Windows Node | 0 | PASS | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit` |
| `npm --prefix apps/web run lint` | Host Windows Node | 0 | PASS | `eslint src --ext ts,tsx --max-warnings 0` |
| `npm --prefix apps/web run test` | Host Windows Node | 0 | PASS | `vitest run --passWithNoTests` |
| `npm --prefix apps/web run build` | Host Windows Node | 0 | PASS | Built `dist/` + `dist/sw.js` + `dist/manifest.webmanifest` (0.51 kB) |
| `docker stats --no-stream corbenix-postgres corbenix-api corbenix-web` | Host Docker Engine | 0 | PASS | `39.84 MiB + 62.81 MiB + 18.39 MiB = 121.04 MiB` |

## Findings (BUG-ID, severity, repro, expected/actual)
No critical, high, or medium defects found in `T-001`. Two non-blocking low/advisory notes for upcoming waves:
1. **ADV-T001-01 (`low` — carry into `T-005`):**
   - **Location:** `apps/web/vite.config.ts`, `apps/web/dist/sw.js`
   - **Observation:** Workbox generates `new NavigationRoute(createHandlerBoundToURL("index.html"))` without `navigateFallbackDenylist`, and direct browser request to `/manifest.webmanifest` in the persistent browser context reported `application/octet-stream` while direct nginx (`Invoke-WebRequest`) returned `application/manifest+json`.
   - **Recommendation:** Configure `workbox: { navigateFallbackDenylist: [/^\/api/, /^\/manifest\.webmanifest$/] }` in `T-005`.
2. **ADV-T001-02 (`low` — advisory for `T-002` / `T-003` / `T-004`):**
   - **Location:** `apps/api/app/core/db.py` (`_settings = get_settings()` at module import time)
   - **Observation:** `DATABASE_URL` and `engine` bind at import time; future test suites overriding env vars dynamically should keep `get_settings.cache_clear()` / FastAPI dependency overrides in mind.

## Limitations / risk / unresolved items
- **Browser `page.evaluate` limitation in sandbox:** Browser subagent could not run arbitrary `page.evaluate` (`naturalWidth` property read directly), mitigated by verifying HTTP `200`, `96x96` visible bounding box, and direct visual inspection of screenshot `final_step_6.png` via `read_file`.
- **Fresh destructive DB wipe not re-run by QA:** QA verified `alembic current` + `alembic check` + live schema tests against the running Compose DB rather than wiping `corbenix_pgdata`; DEV2 previously recorded a `downgrade base && upgrade head` roundtrip in `ops/reports/T-001-dev.md`.

## Remaining work / next owner
- Coordinator (`39d038bd-0be2-4b67-b399-ef97c4f9640b`): Accept `T-001` (`DONE`), update `docs/PROJECT_STATE.md` / `docs/PLAN.md`, and launch Parallel Wave 1 (`T-002` DEV1 || `T-005` DEV2).

## Browser verification
- **Host-verified `BROWSER_HOST_FACTS` (`f6597def-998c-482f-b081-9c637e2cd4f6`):**
  - `visited_origins`: `http://localhost:5173`
  - `blocked_origins`: `none`
  - `latest_screenshot`: `C:/Users/huynh/.gemini/antigravity/brain/bf30525b-f8fe-4b1b-a152-33bddb5ef743/browser_evidence/f6597def-998c-482f-b081-9c637e2cd4f6/final_step_6.png`
- **Observed UI & network behavior:**
  - `1440x900` desktop & `375x812` iPhone mobile: HTTP `200 OK`, title `Corbenix — Honest Chief of Staff`, `0` console errors, `9/9` initial requests `200 OK`, `18/18` cumulative requests `200 OK` after `page.reload()`, `0` failed requests (`4xx`/`5xx`).
  - Visual screenshot (`final_step_6.png` inspected via `read_file`): Illuminated Ledger warm vellum `#F6F1E7` backdrop, ivory `#FFFDF8` card, visible official Corbenix castle corner logo (`96x96`), Lucide `ShieldCheck` badge `"Phase 1 Foundation Ready"`, Newsreader heading `"Corbenix Control Tower"`, and subtle footer `"Corbenix · by Huynh Gia Han"`; zero horizontal overflow on both `1440px` and `375px` viewports.
