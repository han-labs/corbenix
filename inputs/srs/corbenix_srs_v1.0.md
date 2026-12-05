# TÀI LIỆU ĐẶC TẢ YÊU CẦU PHẦN MỀM (SRS)
## Dự án: CORBENIX — Thư ký Trung thực & Trạm Điều phối Bất đồng bộ

| Thông tin tài liệu | Chi tiết |
| :--- | :--- |
| **Tên dự án / Repo** | `corbenix` |
| **Phiên bản tài liệu** | 1.0 (Baseline Specification) |
| **Định vị sản phẩm** | Honest Chief of Staff & Async Agent Control Tower |
| **Đối tượng sử dụng** | Giai đoạn đầu: 1 người dùng (Laptop Windows + iPhone). Định hướng mở rộng: Open-Source Self-Host (dự phòng cấu trúc đa người dùng). |
| **Kiến trúc tổng thể** | Modular Monolith (Local-First, Dockerized) |

---

## 1. Tổng quan & Nguyên tắc cốt lõi

### 1.1. Bối cảnh và Bài toán cần giải quyết
Các công cụ AI đa năng hiện nay (ChatGPT, Gemini, Codex, Antigravity) có năng lực suy luận và thực thi rất mạnh nhưng để lại ba khoảng trống trong nhịp làm việc hằng ngày:
1. **Gánh nặng bộ nhớ tạm và ma sát bắt đầu:** Công việc, học tập, dự án cá nhân và sinh hoạt bị phân tán, tạo áp lực tâm lý khiến người dùng khó chọn việc ưu tiên và dễ rơi vào trạng thái đứng hình.
2. **Trạng thái chờ đợi thụ động (Canh máy):** Khi giao tác vụ chạy lâu cho các công cụ lập trình cục bộ (Codex Desktop, Antigravity Desktop), người dùng phải ngồi canh màn hình để biết tác vụ đã xong, bị lỗi hay đang dừng chờ cấp quyền.
3. **Nhiễu thông tin và giao tiếp lê thê:** Các giao diện chat truyền thống tạo ra văn bản dài, đòi hỏi người dùng liên tục chủ động gọi prompt, làm tăng thêm gánh nặng nhận thức thay vì giảm việc.

### 1.2. Mục tiêu sản phẩm
Xây dựng **Corbenix** — một hệ thống AI Agent thực thụ vận hành ở tầng điều phối cá nhân nhằm:
* Tiếp nhận, cấu trúc hóa và lưu giữ **đầy đủ 100%** mọi đầu việc và thông tin đầu vào, giải phóng trí nhớ cho người dùng mà không tạo cảm giác nhẹ nhõm ảo.
* Giám sát bất đồng bộ các tác tử chạy cục bộ trên Windows để người dùng có thể rời máy và chỉ nhận thông báo khi cần can thiệp.
* Tự động tổng hợp nguồn tin công nghệ đáng tin cậy có kiểm chứng trích dẫn.
* Đạt chuẩn kỹ thuật của một hệ thống Agentic AI production (Stateful Orchestration, Hybrid RAG, MCP 2 chiều, HITL, Telemetry và Evaluation).

### 1.3. Năm nguyên tắc thiết kế bất di bất dịch
1. **Trung thực tuyệt đối (Zero-Drop Policy):** Hệ thống không bao giờ tự ẩn việc, tự xóa dữ liệu hay tự quyết định thay người dùng rằng một đầu việc "không quan trọng". Mọi bản ghi AI tạo ra đều phải liên kết tới dữ liệu gốc.
2. **Phân tách Tất định và Xác suất (Deterministic vs. Probabilistic):** Các phép toán cần chính xác 100% (đếm ngược hạn chót, tính độ gấp, phát hiện dồn tải, bắt sự kiện tiến trình) bắt buộc thực hiện bằng mã nguồn và SQL thuần. LLM chỉ đảm nhận bóc tách ngữ nghĩa, tạo bước khởi động và tổng hợp tri thức.
3. **Người dùng nắm quyền kiểm soát (Human-in-the-Loop):** Mọi hành động đọc, thu nạp mới và tạo nháp được chạy tự động (`Auto`). Mọi hành động mang tính phá hủy hoặc ghi đè (sửa dữ liệu cũ, xóa việc, dời lịch, ghi ra hệ thống ngoài) bắt buộc tạm dừng để người dùng duyệt (`Ask`).
4. **Tối ưu mật độ thông tin:** Giao diện và thông báo thiết kế để đọc hiểu trạng thái trong 3–5 giây, hạn chế tối đa văn bản dài dòng.
5. **Chi phí vận hành tối giản:** Tổng thời gian người dùng bỏ ra để bảo trì/quản trị hệ thống phải $\le 5$ phút/ngày; chi phí gọi API LLM mục tiêu $\le 5$ USD/tháng.

---

## 2. Kiến trúc hệ thống (System Architecture)

### 2.1. Lựa chọn mô hình: Modular Monolith
Corbenix áp dụng kiến trúc **Modular Monolith** đóng gói qua Docker Compose:
* **Lý do chọn:** Tối ưu tiêu thụ RAM trên máy cá nhân Windows, tránh độ trễ mạng nội bộ và gánh nặng vận hành của Microservices/Kubernetes; đồng thời cho phép cộng đồng tự triển khai (Open-Source Self-Host) chỉ bằng một lệnh duy nhất.
* **Kỷ luật phân tách module:** Mã nguồn backend được chia thành các miền nghiệp vụ độc lập (`inbox`, `planning`, `watchdog`, `digest`, `mcp`, `telemetry`). Các module giao tiếp qua interface/service nội bộ rõ ràng và không truy vấn chéo trực tiếp vào bảng nghiệp vụ của module khác, đảm bảo sẵn sàng tách dịch vụ nếu mở rộng quy mô sau này.

### 2.2. Sơ đồ kiến trúc tổng thể

```mermaid
flowchart TD
    subgraph Mobile["iPhone (Di động)"]
        TG["Telegram App<br/>(Thu nạp nhanh, Voice, Ảnh, Duyệt HITL, Cảnh báo)"]
        PWA_M["PWA Dashboard<br/>(Truy cập qua LAN / Tailscale)"]
    end

    subgraph Laptop["Laptop Windows (Local-First)"]
        PWA_D["React TypeScript PWA<br/>(Control Dashboard 4 vùng)"]
        TOOLS["Codex Desktop &<br/>Antigravity Desktop"]
        WATCHER["Windows Watcher Daemon<br/>(Hook Bridge + Heartbeat Monitor)"]
    end

    subgraph Core["Corbenix Modular Monolith (FastAPI - Python)"]
        direction TB
        GW["Adapters Layer<br/>Telegram Bot | REST & WebSocket | MCP Server"]
        AGENT["Agent & Domain Core<br/>LangGraph StateGraphs + Deterministic Services<br/>Prompt Registry | Guardrails | MCP Client | LLM Router"]
        OBS["Lightweight Telemetry<br/>(OTel-compatible Trace, Latency, Token Cost)"]
        GW --> AGENT --> OBS
    end

    subgraph Data["PostgreSQL 16 + pgvector (Single Database)"]
        DB["Nghiệp vụ | Hybrid Search (FTS + Vector) |<br/>LangGraph Checkpoints | Telemetry Logs"]
    end

    TG <-->|Bot API Polling| GW
    PWA_M <-->|HTTPS / WS| GW
    PWA_D <-->|HTTP / WS| GW
    TOOLS -->|Lifecycle Hooks| WATCHER
    TOOLS <-->|MCP Streamable HTTP| GW
    WATCHER -->|POST Localhost| GW
    Core <--> DB
```

### 2.3. Làm rõ lựa chọn lõi Agent: LangGraph + Pydantic v2
* **LangGraph (Agent Orchestration Framework duy nhất):** Đảm nhận điều phối máy trạng thái (`StateGraph`), xen kẽ node code thuần với node LLM, lưu checkpoint vào PostgreSQL (`AsyncPostgresSaver`), quản lý vòng lặp tự kiểm chứng có giới hạn và hỗ trợ cơ chế tạm dừng/chạy tiếp (`interrupt()`) cho quy trình duyệt HITL.
* **Pydantic v2 (Data Validation Library — không phải PydanticAI):** Thư viện định nghĩa schema dữ liệu chuẩn của Python, vốn có sẵn trong FastAPI và được LangGraph sử dụng trực tiếp để ràng buộc đầu ra có cấu trúc (`Structured Output`). Việc không cài thêm framework agent thứ hai giúp giữ mã nguồn tinh gọn và nhất quán.

### 2.4. Cấu trúc Monorepo (`corbenix`)

```text
corbenix/
├── apps/
│   ├── api/                        # Modular Monolith Backend (FastAPI + LangGraph)
│   │   ├── app/
│   │   │   ├── main.py             # Entrypoint, Lifecycle & APScheduler
│   │   │   ├── config.py           # Pydantic Settings & Model Provider Routing
│   │   │   ├── core/               # Database, Security, Telemetry (OTel-ready)
│   │   │   ├── modules/
│   │   │   │   ├── inbox/          # Thu nạp nhanh, Multimodal, Lossless Graph
│   │   │   │   ├── planning/       # Deterministic Urgency, Bảng 2 tầng, Nhịp ngày
│   │   │   │   ├── memory/         # Hybrid Search (FTS + pgvector + RRF)
│   │   │   │   ├── watchdog/       # Tiếp nhận sự kiện Codex/Antigravity & WS Push
│   │   │   │   ├── digest/         # Bản tin công nghệ sạch (Maker-Critic Graph)
│   │   │   │   └── mcp/            # Corbenix MCP Server & MCP Client Registry
│   │   │   ├── prompts/            # Versioned YAML Prompt Templates
│   │   │   └── channels/           # Telegram Bot Adapter
│   │   └── tests/
│   │       ├── unit/               # Kiểm thử logic tất định & Guardrails
│   │       └── evals/              # Golden Dataset & Automated Eval Runner
│   ├── web/                        # React + TypeScript + Vite + Tailwind (PWA)
│   └── watcher/                    # Windows Native Watcher (Hook Bridge & Daemon)
├── docs/                           # SRS.md, ADR (Architecture Decision Records)
├── docker-compose.yml              # PostgreSQL (pgvector) + API + Web
└── .env.example                    # Biến môi trường mẫu cho Self-Host
```

### 2.5. Thiết kế Cơ sở dữ liệu (PostgreSQL 16 + `pgvector`)
Dùng duy nhất một instance PostgreSQL để giảm tối đa RAM tiêu thụ (không dùng Redis hay Vector DB rời ở giai đoạn hiện tại). Mọi bảng nghiệp vụ đều chứa `user_id` (mặc định UUID người dùng đơn, dự phòng mở rộng).

| Nhóm bảng | Tên bảng | Chức năng cốt lõi |
| :--- | :--- | :--- |
| **Nghiệp vụ lõi** | `inbox_raw` | Lưu nguyên văn 100% mọi đầu vào (text, bản chép voice, đường dẫn ảnh) trước khi AI xử lý. |
| **Nghiệp vụ lõi** | `tasks` | Lưu đầu việc Tầng 1 & Tầng 2; khóa ngoại `raw_inbox_id`; cờ `is_important` (người dùng quyết), `inbox_unreviewed`, `first_step`; cột `search_tsv` và `embedding (vector)`. |
| **Trí nhớ & Ngữ cảnh** | `context_items` | Kho link, ghi chú, tài liệu phục vụ tìm kiếm lai (Hybrid Search: FTS + `pgvector` HNSW + RRF) để tự lắp ghép Gói ngữ cảnh. |
| **Giám sát tác tử** | `watcher_sessions` | Trạng thái thời gian thực của các phiên Codex & Antigravity (`running`, `waiting_approval`, `done`, `error`, `stalled`) cùng dấu thời gian chống spam thông báo. |
| **Bản tin công nghệ** | `digest_items` | Lưu bản tin đã kiểm chứng trích dẫn, trạng thái đã đọc và chống trùng lặp theo URL/Vector. |
| **Điều phối & HITL** | `pending_approvals` & bảng LangGraph | Lưu trạng thái đóng băng (`thread_id`, `checkpoints`) và payload chờ người dùng bấm duyệt trên Telegram/Dashboard. |
| **Giám sát kỹ thuật** | `agent_traces`, `llm_usage_logs` | Ghi nhận `trace_id`, `span_id`, phiên bản prompt, độ trễ, token vào/ra và chi phí ước tính. |

---

## 3. Yêu cầu Kỹ thuật & Phi chức năng (Technical & NFR)

### 3.1. Bộ công nghệ tiêu chuẩn (Tech Stack)
* **Backend & Orchestration:** Python 3.12+, FastAPI, LangGraph, Pydantic v2, SQLAlchemy (Async), Alembic, APScheduler.
* **Model Routing (Provider-Agnostic):** Hỗ trợ cấu hình qua `.env` — mặc định **Gemini Flash** (tác vụ suy luận, đa phương thức ảnh, tổng hợp), **Groq** (phản hồi nhanh & **Whisper large-v3** cho giọng nói tiếng Việt), **OpenRouter** (dự phòng).
* **Database:** PostgreSQL 16 tích hợp sẵn extension `pgvector`.
* **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, `vite-plugin-pwa` (Responsive cho cả desktop và màn hình iPhone).
* **Tích hợp mở rộng:** Model Context Protocol (MCP Python SDK) hai chiều (Streamable HTTP / `stdio`).
* **Windows Watcher:** Python script gọn nhẹ chạy native trên Windows (tiêu thụ $< 30$ MB RAM).

### 3.2. Tám trụ cột của một AI Agent đạt chuẩn
Mọi tính năng AI trong Corbenix phải tuân thủ đầy đủ 8 trụ cột kỹ thuật sau (tuyệt đối không viết hàm gọi LLM đơn lẻ thiếu kiểm soát):
1. **Stateful Orchestration:** Mọi luồng xử lý chính chạy trên LangGraph có checkpoint lưu xuống PostgreSQL.
2. **Layered Memory:** Tách biệt trí nhớ phiên làm việc (Short-term state) và trí nhớ dài hạn (Long-term semantic/episodic trên PostgreSQL + `pgvector`).
3. **Agentic Hybrid RAG:** Kết hợp Full-Text Search và Vector Search qua thuật toán RRF; có bước đánh giá mức độ liên quan và bắt buộc trích dẫn nguồn gốc.
4. **Bidirectional MCP:** Chuẩn hóa cổng giao tiếp tool theo chuẩn MCP (vừa cung cấp dữ liệu có kiểm soát cho Codex/Antigravity, vừa sẵn sàng kết nối tool ngoài).
5. **Versioned Prompt Registry:** Tách toàn bộ prompt ra khỏi mã nguồn Python sang các file YAML có số phiên bản để truy vết và so sánh chất lượng.
6. **Layered Guardrails & HITL:** Kiểm định đầu ra bằng Pydantic v2 kết hợp quy tắc đối chiếu dữ liệu gốc; đóng băng đồ thị bằng `interrupt()` khi gặp thao tác rủi ro.
7. **Multimodal Pipeline:** Xử lý thống nhất văn bản, giọng nói tiếng Việt (kèm lưu transcript gốc) và ảnh chụp màn hình.
8. **Lightweight Telemetry & Evaluation:** Lưu vết theo chuẩn trường dữ liệu OpenTelemetry (OTel-ready để dễ dàng đấu nối Langfuse sau này) đi kèm bộ kiểm thử đánh giá tự động (`tests/evals/`).

### 3.3. Yêu cầu phi chức năng (NFR)
* **Tài nguyên máy trạm:** Tổng mức tiêu thụ RAM của toàn bộ stack chạy nền cục bộ (Postgres + API + Web + Watcher) giữ ở mức nhẹ ($\le 1.2$ GB RAM), không triển khai các dịch vụ giám sát nặng (như Langfuse container) ở giai đoạn local.
* **Độ trễ:** Cảnh báo trạng thái từ Codex/Antigravity về tới Telegram trên iPhone đạt $< 3$ giây kể từ lúc kích hoạt hook; phản hồi xác nhận Thu nạp nhanh $< 5$ giây với văn bản.
* **Bảo mật & Riêng tư:** Khóa chặt quyền tương tác Telegram theo `TELEGRAM_ALLOWED_USER_ID` duy nhất; API Dashboard và MCP Server yêu cầu Bearer Token cục bộ; không đẩy dữ liệu cá nhân ra dịch vụ bên thứ ba ngoài các lệnh gọi LLM được cấu hình.
* **Khả năng đóng gói & Tự triển khai:** Hỗ trợ khởi chạy toàn bộ hệ thống (trừ Windows Watcher) qua một lệnh `docker compose up` với tệp `.env.example` và tài liệu hướng dẫn rõ ràng.

---

## 4. Yêu cầu Nghiệp vụ (Business & Functional Requirements)

### BR-01: Thu nạp nhanh & Hộp thư đầu vào trung thực (Quick Capture & Unified Inbox)
* **Nhập liệu đa kênh:** Người dùng gửi văn bản dài không theo cấu trúc, ghi âm tiếng Việt, chuyển tiếp tin nhắn, đường dẫn web hoặc ảnh chụp màn hình qua Telegram; đồng thời có thể tạo/sửa/xóa trực tiếp thủ công trên Web Dashboard.
* **Bóc tách và lưu trữ không hao hụt:** Hệ thống lưu nguyên bản vào `inbox_raw` trước, sau đó tự động tách thành từng đầu việc hoặc mục tri thức riêng biệt, gán nhãn mảng cuộc sống (*Công việc, Học tập, Dự án cá nhân, Đời sống*), trích xuất hạn chót (nếu có) và lưu đủ 100% vào hệ thống.
* **Cơ chế hậu kiểm minh bạch:** Các mục tạo tự động được gắn nhãn *"Mới từ Hộp thư"* trên Dashboard và luôn hiển thị kèm nguyên văn tin nhắn/bản chép giọng nói gốc để người dùng đối chiếu hoặc chỉnh sửa tay bất cứ lúc nào.
* **Phản hồi tinh gọn:** Sau khi lưu, bot trả về đúng một tin nhắn liệt kê ngắn gọn danh sách các mục vừa ghi nhận.

### BR-02: Bảng Hai tầng, Gói ngữ cảnh & Nhịp ngày (Two-Tier Workspace & Daily Rhythm)
* **Tầng 1 — Bàn làm việc hôm nay (Tối đa 3 việc):** Hiển thị tối đa 3 việc dựa trên phép tính khách quan về độ gấp (`due_at`) kết hợp cờ `Quan trọng` do chính người dùng đánh dấu. Mỗi việc Tầng 1 bắt buộc đi kèm:
  * **Bước khởi động siêu nhỏ (2–5 phút):** Một hành động cụ thể, ít ma sát để người dùng vượt qua cảm giác khó bắt đầu.
  * **Gói ngữ cảnh:** Tự động gom các link, ghi chú và tài liệu cũ liên quan từ kho tri thức.
* **Tầng 2 — Toàn cảnh 100%:** Hiển thị đầy đủ toàn bộ đầu việc và mục ghi chú còn lại, gom nhóm gọn theo từng mảng cuộc sống kèm bộ đếm số lượng chính xác. Người dùng có thể mở từng mảng để xem, gắn sao ưu tiên hoặc chỉnh sửa thủ công.
* **Cảnh báo quá tải trung thực:** Hệ thống tự phát hiện bằng truy vấn SQL các ngày bị dồn nhiều hạn chót hoặc các đầu việc bị bỏ quên lâu ngày ($> 5$ ngày) và hiển thị cảnh báo trực diện để người dùng chủ động điều chỉnh.
* **Nhịp ngày cố định:** Tự động gửi 2 bản tóm tắt qua Telegram mỗi ngày: **Điểm tin sáng** (Tầng 1 + tổng quan số liệu Tầng 2 + cảnh báo dồn hạn) và **Chốt ngày tối** (việc đã hoàn thành, việc còn dở cần xác nhận chuyển ngày, hạn chót trong 48 giờ tới).

### BR-03: Giám sát tác tử bất đồng bộ (Async Agent Watchdog)
* **Mục tiêu:** Theo dõi các phiên làm việc cục bộ của **Codex Desktop** và **Antigravity Desktop** trên Windows.
* **Bốn trạng thái giám sát chuẩn:**
  1. `done`: Tác vụ hoàn tất.
  2. `waiting_approval`: Tác tử dừng lại chờ người dùng duyệt lệnh terminal, xác nhận sửa file hoặc cung cấp thêm thông tin.
  3. `error`: Tiến trình gặp lỗi hoặc dừng bất thường.
  4. `stalled`: Không có tín hiệu hoạt động mới vượt ngưỡng thời gian cấu hình (mặc định 8 phút).
* **Kênh thông báo tức thì:** Ngay khi phiên làm việc chuyển sang một trong 4 trạng thái trên, hệ thống gửi duy nhất 1 tin nhắn tóm tắt siêu gọn về Telegram (tên công cụ, tên dự án, thời gian chạy, tình huống và hành động cần làm) đồng thời cập nhật thời gian thực lên Dashboard qua WebSocket. Hệ thống chỉ quan sát và báo tin, tuyệt đối không tự động bấm duyệt thay người dùng.

### BR-04: Bản tin công nghệ sạch & Kho đọc kiểm chứng (Clean Tech Digest)
* **Nguồn tin chọn lọc:** Chỉ thu thập từ danh sách nguồn chính thống do người dùng cấu hình (RSS, blog kỹ thuật, release notes, changelog).
* **Lọc nhiễu và kiểm chứng:** Tự động loại bỏ tin trùng lặp và nội dung giật gân/drama; tóm tắt súc tích các điểm kỹ thuật cốt lõi kèm đường dẫn gốc bắt buộc.
* **Vòng phản biện có giới hạn:** Áp dụng cơ chế Maker–Critic tối đa 1 vòng sửa để kiểm tra mọi nhận định trong bản tóm tắt đều có căn cứ từ bài gốc.
* **Phân phối theo nhịp:** Lưu vào mục Kho đọc trên Dashboard và gom gửi qua Telegram theo lịch cố định (không gửi rải rác trong ngày).

### BR-05: Control Dashboard (PWA Responsive) & Quy tắc Thông báo
* **Bố cục 4 vùng tối giản trên màn hình chính:**
  1. *Trạm giám sát tác tử* (trạng thái realtime của Codex/Antigravity).
  2. *Tầng 1: Bàn làm việc hôm nay* (tối đa 3 việc + Bước khởi động + Gói ngữ cảnh).
  3. *Cảnh báo & Nhịp hạn* (cảnh báo dồn tải, việc bỏ quên, tiến độ trong ngày).
  4. *Tầng 2: Toàn cảnh 100%* (danh sách theo mảng + nút tạo/sửa thủ công + hàng chờ duyệt HITL).
* **Tab phụ trợ:** Kho đọc Bản tin công nghệ (Phase 3) và Màn hình Giám sát Kỹ thuật (Trace, Latency, Chi phí ước tính theo tháng).
* **Phân tách luồng thông báo:** Cảnh báo từ *Trạm giám sát tác tử* gửi **tức thì**; *Nhịp ngày* và *Bản tin công nghệ* chỉ gửi **gom 2–3 khung giờ cố định** mỗi ngày.

---

## 5. Lộ trình Triển khai theo Phase & Definition of Done

Hệ thống được chia thành **3 Phase lớn** theo lát cắt dọc (mỗi Phase hoàn thiện xong có thể đưa vào sử dụng thực tế ngay). Trong từng tính năng có ghi chú phân loại rõ:
* **`[Đặc biệt cần chú ý]`**: Các yêu cầu cốt lõi mang tính đặc thù của Corbenix, cần thiết kế cẩn trọng và tự kiểm duyệt kỹ.
* **`[Follow Best Practice]`**: Các phần kỹ thuật tiêu chuẩn đã có mẫu mực rõ ràng, áp dụng trực tiếp chuẩn công nghiệp mà không cần tốn công thiết kế lại.

---

### PHASE 1: Nền tảng Modular Monolith & Thư ký Trung thực
*Mục tiêu: Đưa hệ thống Thu nạp nhanh, Bảng 2 tầng, Nhịp ngày và lõi Agent bền vững vào sử dụng thực tế hằng ngày.*

#### Feature 1.1: Thu nạp nhanh đa phương thức & Hộp thư đầu vào trung thực
* **Mô tả:** Kết nối Telegram Bot tiếp nhận text, voice tiếng Việt, link, ảnh; chạy LangGraph bóc tách đầu việc và lưu trữ 100% kèm bản gốc vào PostgreSQL; đồng thời hỗ trợ CRUD thủ công trên Web.
* **`[Đặc biệt cần chú ý]`:**
  * Bắt buộc ghi dữ liệu nguyên bản vào `inbox_raw` trong transaction riêng **trước** khi gọi LLM để đảm bảo không bao giờ mất dữ liệu kể cả khi API AI gặp sự cố.
  * Thiết kế lớp **Lossless Guardrail** (Pydantic v2 + kiểm tra đối chiếu số lượng ý/đường dẫn/mốc hạn) để ngăn LLM bỏ sót việc khi người dùng nhập chuỗi dài lộn xộn; giới hạn tối đa 1 vòng tự sửa.
  * Bản chép giọng nói từ Groq Whisper phải được lưu nguyên văn kèm đầu việc để đối chiếu khi có lỗi nhận diện thuật ngữ chuyên ngành.
* **`[Follow Best Practice]`:**
  * Cấu hình Telegram Bot Long Polling với middleware chặn `TELEGRAM_ALLOWED_USER_ID`.
  * Chuẩn REST API CRUD FastAPI, Alembic migration và quản lý cấu hình bằng Pydantic Settings.

#### Feature 1.2: Bảng 2 tầng, Gói ngữ cảnh thông minh & Nhịp ngày
* **Mô tả:** Xây dựng động cơ tính độ gấp/dồn tải bằng SQL thuần, Hybrid Search (`pgvector` + FTS + RRF) tạo Gói ngữ cảnh, lịch gửi Điểm tin sáng/Chốt tối qua Telegram và giao diện Control Dashboard PWA (4 vùng chính).
* **`[Đặc biệt cần chú ý]`:**
  * Giữ ranh giới cứng: code tất định tính độ gấp và cảnh báo quá tải; LLM chỉ sinh *Bước khởi động 2–5 phút* và định dạng bản tin ngắn gọn — không để LLM tự ý hạ cấp hoặc ẩn đầu việc của người dùng.
  * Thiết kế UI Dashboard cực gọn, ưu tiên khả năng quét mắt trong 3–5 giây và tương thích mượt trên cả màn hình laptop lẫn iPhone.
  * Tối ưu truy vấn Hybrid Search + RRF cho tiếng Việt (kết hợp chuẩn hóa từ khóa và embedding đa ngôn ngữ/Gemini embedding).
* **`[Follow Best Practice]`:**
  * Cấu trúc React + TypeScript + Tailwind, `vite-plugin-pwa`, quản lý state nhẹ (TanStack Query).
  * Lập lịch định kỳ bằng APScheduler với múi giờ `Asia/Ho_Chi_Minh`.

#### Feature 1.3: Lõi Agent bền vững, Cơ chế duyệt HITL & Giám sát chi phí nhẹ
* **Mô tả:** Kích hoạt `AsyncPostgresSaver` cho LangGraph, luồng đóng băng `interrupt()` gửi nút duyệt (Inline Keyboard) sang Telegram khi phát hiện yêu cầu sửa/xóa việc cũ, tách Prompt Registry dạng YAML, ghi log Trace/Cost vào PostgreSQL và xây dựng bộ Eval cơ sở.
* **`[Đặc biệt cần chú ý]`:**
  * Bảo đảm nút bấm duyệt/từ chối trên Telegram map chính xác tới `thread_id` trong `pending_approvals` và xử lý an toàn trường hợp bấm trùng (idempotency).
  * Xây dựng **Golden Dataset** tối thiểu 30 mẫu thu nạp tiếng Việt sát đời thực (trộn nhiều mảng, mốc thời gian tương đối) để đo định lượng *Zero-Drop Recall* và *Extraction Accuracy*.
* **`[Follow Best Practice]`:**
  * Quy ước tên trường trace tương thích chuẩn OpenTelemetry (`trace_id`, `span_id`, `latency_ms`, `tokens`).
  * Bảng quy đổi đơn giá token theo model cấu hình ngoài để dễ cập nhật khi nhà cung cấp đổi giá.

#### Definition of Done — Phase 1
1. Quăng hỗn hợp text, voice tiếng Việt và ảnh chụp vào Telegram $\rightarrow$ hệ thống tách đúng việc, lưu đủ 100% kèm bản gốc và phản hồi trong $< 5$ giây (với text).
2. Dashboard PWA hiển thị đúng Bảng 2 tầng, cảnh báo dồn tải chính xác theo SQL, thêm/sửa/xóa thủ công hoạt động mượt trên laptop và iPhone.
3. Thử nghiệm thao tác rủi ro (xóa/dời lịch qua chat) $\rightarrow$ đồ thị đóng băng vào PostgreSQL, tắt/mở lại container API vẫn bấm duyệt tiếp trên Telegram thành công.
4. Bộ `pytest tests/evals/` đạt **Zero-Drop Recall $\ge 95\%$** trên Golden Dataset và Tab Telemetry hiển thị đầy đủ Trace + chi phí ước tính tháng.
5. Vận hành thực tế ổn định trong 2 tuần với thời gian tự bảo trì $\le 5$ phút/ngày.

---

### PHASE 2: Trạm Giám sát Tác tử & Kết nối MCP 2 chiều
*Mục tiêu: Giải phóng người dùng khỏi việc ngồi canh máy khi chạy Codex/Antigravity, đồng thời chuẩn hóa giao tiếp công cụ theo chuẩn MCP.*

#### Feature 2.1: Trạm giám sát bất đồng bộ trên Windows (Windows Watcher)
* **Mô tả:** Xây dựng daemon nhẹ chạy native trên Windows gồm `hook_bridge.py` (nhận lifecycle hooks từ Codex Desktop và Antigravity Desktop) và `daemon.py` (giám sát heartbeat để phát hiện lỗi bất thường hoặc treo quá ngưỡng), đẩy sự kiện về API để bắn Telegram tức thì và cập nhật Vùng 1 trên Dashboard qua WebSocket.
* **`[Đặc biệt cần chú ý]`:**
  * Cơ chế chống spam thông báo (deduplication & cooldown theo `session_id` + `status`), đảm bảo chỉ báo 1 tin duy nhất cho mỗi lần chuyển trạng thái quan trọng.
  * Xử lý tinh tế trạng thái `stalled` (nghi treo) để hạn chế báo động giả (false positive) khi tác tử đang chạy lệnh build/test dài hợp lệ.
  * Tuyệt đối giữ nguyên tắc **chỉ quan sát và báo tin**, không can thiệp tự động bấm duyệt quyền trên máy cục bộ.
* **`[Follow Best Practice]`:**
  * Kênh WebSocket đẩy trạng thái realtime từ FastAPI sang React PWA (có cơ chế tự kết nối lại khi rớt).
  * Script PowerShell (`install_windows.ps1`) đăng ký chạy nền khi khởi động Windows (Task Scheduler) và ghi log xoay vòng (log rotation).

#### Feature 2.2: Tích hợp Model Context Protocol (MCP) 2 chiều
* **Mô tả:** Mở **Corbenix MCP Server** để Codex/Antigravity truy vấn danh sách việc Tầng 1, Gói ngữ cảnh và báo tiến độ; đồng thời xây dựng **MCP Client Registry** để lõi LangGraph nạp động các công cụ bên ngoài qua file cấu hình.
* **`[Đặc biệt cần chú ý]`:**
  * Phân tầng bảo mật cho MCP Server: các tool đọc (`list_tier1_tasks`, `search_context`, `get_task_detail`) chạy tự động; tool đề xuất thay đổi việc (`propose_task_update`) chỉ được phép tạo bản ghi chờ duyệt trong `pending_approvals`, không ghi đè trực tiếp dữ liệu.
  * Bọc lớp **Permission Policy** quanh mọi tool nạp từ MCP Client: phân loại rõ `read` (`Auto`) và `write` (`Ask` kích hoạt HITL `interrupt()`).
* **`[Follow Best Practice]`:**
  * Triển khai đúng chuẩn đặc tả giao thức MCP (Streamable HTTP có Bearer Token và adapter `stdio` khi cần).
  * Quản lý danh sách server ngoài bằng tệp cấu hình `mcp_servers.json` tách biệt khỏi mã nguồn.

#### Definition of Done — Phase 2
1. Khi chạy tác vụ thực tế trên cả **Codex Desktop** và **Antigravity Desktop**, người dùng rời khỏi máy và nhận được tin báo Telegram trên iPhone trong $< 3$ giây khi tác vụ xong hoặc dừng chờ duyệt quyền.
2. Kịch bản giả lập tiến trình dừng bất thường hoặc treo quá ngưỡng kích hoạt đúng cảnh báo `error` / `stalled` mà không spam tin nhắn.
3. Vùng 1 (*Trạm canh máy*) trên Dashboard cập nhật trạng thái trực tiếp không cần tải lại trang.
4. Kết nối thành công Codex/Antigravity vào Corbenix MCP Server: đọc được Gói ngữ cảnh qua Hybrid Search và mọi yêu cầu chỉnh sửa task đều đi qua hàng chờ duyệt HITL.
5. `apps/watcher` hoạt động ổn định qua nhiều lần sleep/wake của Windows với mức tiêu thụ RAM $< 30$ MB.

---

### PHASE 3: Bản tin Công nghệ Kiểm chứng & Đóng gói Self-Host
*Mục tiêu: Hoàn thiện luồng cập nhật kiến thức sạch không drama và đóng gói dự án đạt chuẩn Open-Source Self-Host sẵn sàng chia sẻ và đưa vào hồ sơ năng lực.*

#### Feature 3.1: Bản tin công nghệ sạch với vòng kiểm chứng Maker–Critic
* **Mô tả:** Xây dựng LangGraph thu thập bài viết từ nguồn whitelist (RSS/blog kỹ thuật/changelog), loại bỏ trùng lặp bằng URL + Vector similarity, lọc tin drama và chạy tối đa 1 vòng kiểm chứng nguồn (Critic) trước khi lưu vào Kho đọc Dashboard và gom gửi theo lịch.
* **`[Đặc biệt cần chú ý]`:**
  * Ràng buộc **Citation Grounding bắt buộc**: mọi ý chính trong bản tóm tắt phải gắn link gốc thuộc whitelist; bước Critic kiểm tra tự động nếu phát hiện nhận định không có căn cứ hoặc thiếu nguồn thì yêu cầu Maker viết lại (tối đa 1 lần, nếu vẫn không đạt thì loại bỏ thay vì gửi bậy).
  * Mở rộng bộ Eval (`tests/evals/`) bổ sung bộ dữ liệu tin kỹ thuật vs. tin drama để đo tỷ lệ lọc nhiễu và *Citation Grounding Rate*.
* **`[Follow Best Practice]`:**
  * Thu thập RSS/HTML bằng thư viện chuẩn bất đồng bộ (httpx, feedparser, trafilatura) có timeout và tôn trọng tốc độ truy cập.
  * Lưu trữ, đánh dấu đã đọc và tìm kiếm bài viết ngay trong giao diện Kho đọc trên Dashboard.

#### Feature 3.2: Hoàn thiện PWA, Tài liệu Kiến trúc & Đóng gói Open-Source Self-Host
* **Mô tả:** Rà soát toàn bộ trải nghiệm người dùng, hoàn thiện cấu hình Docker Compose sản xuất, viết bộ tài liệu kỹ thuật (`README.md`, `docs/adr/` giải thích các quyết định kiến trúc) và công bố báo cáo kết quả benchmark từ bộ Eval.
* **`[Đặc biệt cần chú ý]`:**
  * Đảm bảo một người dùng mới có thể tự cài đặt bản Corbenix riêng bằng API key của họ trong $\le 10$ phút chỉ dựa vào `README.md` và `.env.example`, không dính bất kỳ đường dẫn hay thông tin cá nhân nào bị hard-code.
  * Ghi nhận đầy đủ các ADR (Architecture Decision Records) giải thích lý do chọn Modular Monolith, LangGraph + PostgreSQL đơn khối, Hybrid Deterministic/Probabilistic và MCP 2 chiều.
* **`[Follow Best Practice]`:**
  * Multi-stage Dockerfile tối ưu dung lượng image, healthcheck cho từng container và quy trình CI cơ bản (lint, unit test) bằng GitHub Actions.
  * Cung cấp lệnh sao lưu/khôi phục nhanh cơ sở dữ liệu PostgreSQL (`pg_dump`).

#### Definition of Done — Phase 3
1. Bản tin công nghệ tự động chạy đúng nhịp mỗi ngày từ danh sách whitelist, không trùng bài, không lẫn drama và đạt **Citation Grounding Rate $\ge 98\%$** trên bộ test Eval.
2. Toàn bộ bộ kiểm thử (`unit` + `evals`) chạy qua một lệnh duy nhất và xuất báo cáo định lượng (Recall, Accuracy, Grounding, Latency, Monthly Cost).
3. Kiểm thử cài mới sạch (clean install) bằng `docker compose up` hoạt động trơn tru không cần chỉnh tay mã nguồn.
4. Tài liệu kiến trúc, ADR và hướng dẫn Self-Host hoàn chỉnh, tổng chi phí API thực tế duy trì ổn định $\le 5$ USD/tháng.

---

## 6. Rủi ro kỹ thuật & Các điểm cần kiểm chứng sớm (Pre-Implementation Spike)

Trước khi bước vào viết mã chính thức cho từng Phase, cần thực hiện 3 bước kiểm chứng nhanh (mỗi bước 15–30 phút) để loại trừ rủi ro:
1. **Cơ chế Hook của Codex Desktop & Antigravity trên Windows:** Kiểm tra chính xác tệp cấu hình hook và payload JSON đầu ra trên đúng phiên bản ứng dụng đang cài trên máy để chốt định dạng cho `hook_bridge.py`.
2. **Độ chính xác tiếng Việt chuyên ngành của Groq Whisper:** Thử nghiệm 5–10 đoạn ghi âm trộn thuật ngữ tiếng Anh/IT (ví dụ: *FastAPI, pgvector, deploy, PR*) để quyết định có cần thêm danh sách từ gợi ý (`prompt` parameter của Whisper) hay không.
3. **Truy cập PWA từ iPhone khi chạy Local-First:** Kiểm tra phương án truy cập ổn định nhất cho Dashboard từ iPhone về laptop Windows (mạng LAN nội bộ kết hợp **Tailscale** miễn phí để có HTTPS sạch cho PWA mà không cần mở port router).
