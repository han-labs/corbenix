export type LifeArea = "work" | "study" | "personal_project" | "life";
export type TaskStatus = "open" | "in_progress" | "done" | "archived";
export type ActiveBoardStatus = "open" | "in_progress" | "done";
export type SourceChannel =
  | "telegram_text"
  | "telegram_voice"
  | "telegram_image"
  | "telegram_forward"
  | "web";

export type AppView = "board" | "agent_config" | "digest" | "agent_station" | "monitor";

export const LIFE_AREAS: readonly LifeArea[] = [
  "work",
  "study",
  "personal_project",
  "life",
] as const;

export const LIFE_AREA_LABELS: Record<LifeArea, string> = {
  work: "Công việc",
  study: "Học tập",
  personal_project: "Dự án cá nhân",
  life: "Đời sống",
};

export const LIFE_AREA_LABELS_EN: Record<LifeArea, string> = {
  work: "Work",
  study: "Study",
  personal_project: "Personal",
  life: "Life",
};

export interface ChatThreadSummary {
  thread_id: string;
  title: string;
  message_count: number;
  last_message_preview: string;
  created_at: string;
  updated_at: string;
}

export interface ChatThreadDeleteResponse {
  deleted: boolean;
  thread_id: string;
  deleted_messages: number;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  db: "ok" | "error";
  pgvector: boolean;
  version: string;
}

export interface ContextItemSummary {
  id: string;
  raw_inbox_id?: string | null;
  task_id?: string | null;
  title: string;
  content: string;
  source_url: string | null;
  life_area: LifeArea;
  score?: number | null;
  created_at?: string;
}

export interface ContextItemCreateInput {
  title: string;
  content?: string;
  source_url?: string | null;
  life_area?: LifeArea;
  task_id?: string | null;
}

export interface TaskSummary {
  id: string;
  raw_inbox_id: string | null;
  title: string;
  description: string | null;
  life_area: LifeArea;
  status: TaskStatus;
  due_at: string | null;
  is_important: boolean;
  tier1_pinned_at: string | null;
  inbox_unreviewed: boolean;
  first_step: string | null;
  last_touched_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskWithContext extends TaskSummary {
  context_pack: ContextItemSummary[];
}

export interface OverloadDay {
  date: string;
  task_count: number;
  task_titles?: string[];
}

export interface WatcherSessionSummary {
  id: string;
  tool_name: string;
  session_key: string;
  project_name: string | null;
  status: "running" | "waiting_approval" | "done" | "error" | "stalled";
  summary: string | null;
  last_heartbeat_at: string;
}

export interface PendingApproval {
  id: string;
  thread_id: string;
  action_type: "update_task" | "delete_task" | "reschedule_task";
  target_task_id: string | null;
  proposed_payload: Record<string, unknown>;
  summary_text: string;
  status: "pending" | "resolving" | "approved" | "rejected" | "expired";
  expires_at: string;
  resolved_at: string | null;
  resolved_via: "telegram" | "web" | null;
  created_at: string;
}

export interface Tier2Bucket {
  count: number;
  items: TaskSummary[];
}

export interface DashboardResponse {
  watchdog: {
    mode: "phase2_standby" | string;
    sessions: WatcherSessionSummary[];
  };
  tier1: TaskWithContext[];
  tier1_overflow_count?: number;
  alerts: {
    overload_days: OverloadDay[];
    stale_tasks: TaskSummary[];
    completed_today: number;
    open_total: number;
  };
  tier2: Record<LifeArea, Tier2Bucket>;
  pending_approvals: PendingApproval[];
}

export interface TaskCreateInput {
  title: string;
  description?: string | null;
  life_area: LifeArea;
  status?: ActiveBoardStatus;
  due_at?: string | null;
  is_important?: boolean;
  tier1_pinned?: boolean;
  first_step?: string | null;
}

export interface TaskUpdateInput {
  title?: string;
  description?: string | null;
  life_area?: LifeArea;
  status?: TaskStatus;
  due_at?: string | null;
  is_important?: boolean;
  tier1_pinned?: boolean;
  inbox_unreviewed?: boolean;
  first_step?: string | null;
}

export interface InboxCaptureInput {
  text: string;
  source_channel?: SourceChannel;
}

export interface InboxCaptureResponse {
  raw_id: string;
  processing_status: string;
  summary_message: string;
  tasks_created?: number;
  context_items_created?: number;
  pending_approval_ids?: string[];
}

export interface InboxRawRecord {
  id: string;
  source_channel: SourceChannel;
  external_message_id: string | null;
  raw_text: string;
  transcript_text: string | null;
  has_media: boolean;
  media_kind: "none" | "audio" | "image";
  media_purged_at: string | null;
  processing_status: "pending" | "processed" | "fallback_raw" | "failed";
  error_message: string | null;
  created_at: string;
}

export interface ApprovalResolveInput {
  decision: "approved" | "rejected";
  source: "web" | "telegram";
}

export interface RhythmPreviewResponse {
  kind: "morning" | "evening";
  generated_at: string;
  message_text: string;
}

export interface ProviderUsageBreakdown {
  provider: string;
  model: string;
  calls: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
}

export interface TelemetrySummary {
  month: string;
  total_traces: number;
  success_count?: number;
  success_rate_pct?: number;
  error_count: number;
  avg_latency_ms: number;
  p95_latency_ms?: number;
  total_tokens_in: number;
  total_tokens_out: number;
  total_cost_usd: number;
  monthly_budget_usd: number;
  projected_monthly_cost_usd: number;
  by_provider?: ProviderUsageBreakdown[];
}

export interface AgentTraceItem {
  id: string;
  trace_id: string;
  span_id: string;
  parent_span_id: string | null;
  graph_name: string;
  node_name: string;
  prompt_name: string | null;
  prompt_version: string | null;
  prompt_hash: string | null;
  status: string;
  latency_ms: number;
  tokens_in?: number | null;
  tokens_out?: number | null;
  estimated_cost_usd?: number | null;
  provider?: string | null;
  model?: string | null;
  created_at: string;
}

export type PrimaryProviderType =
  | "gemini"
  | "groq"
  | "openrouter"
  | "openai_compatible"
  | "stub";
export type SttProviderType = "groq" | "stub";
export type EmbeddingProviderType = "gemini" | "stub";
export type ResponseStyle = "concise" | "balanced" | "detailed";
export type AgentLanguage = "vi" | "en";

export interface BackupProviderConfig {
  id: string;
  provider: PrimaryProviderType;
  model: string;
  base_url: string | null;
  api_key_masked: string | null;
  has_api_key: boolean;
  enabled: boolean;
  priority: number;
}

export interface BackupProviderUpdateInput {
  id?: string;
  provider: PrimaryProviderType;
  model: string;
  base_url?: string | null;
  api_key?: string | null;
  enabled: boolean;
  priority: number;
}

export type ToolIntegrationCategory = "core" | "channel" | "tool";
export type ToolIntegrationPhaseStatus = "active" | "beta" | "phase2_ready";

export interface ToolIntegrationItem {
  id: string;
  name: string;
  category: ToolIntegrationCategory;
  description: string;
  enabled: boolean;
  phase_status: ToolIntegrationPhaseStatus;
  endpoint_url: string | null;
}

export interface AgentConfigResponse {
  primary_provider: PrimaryProviderType;
  primary_model: string;
  primary_base_url: string | null;
  primary_api_key_masked: string | null;
  has_primary_api_key: boolean;
  backup_providers: BackupProviderConfig[];
  stt_provider: SttProviderType;
  stt_model: string;
  stt_api_key_masked: string | null;
  has_stt_api_key: boolean;
  embedding_provider: EmbeddingProviderType;
  embedding_model: string;
  temperature: number;
  timeout_seconds: number;
  max_retries: number;
  response_style: ResponseStyle;
  language: AgentLanguage;
  require_hitl_for_mutations: boolean;
  auto_extract_brain_dump: boolean;
  auto_generate_first_step: boolean;
  overload_threshold: number;
  stale_days_threshold: number;
  morning_briefing_time: string;
  evening_wrapup_time: string;
  monthly_budget_usd: number;
  custom_instructions: string;
  telegram_enabled: boolean;
  telegram_bot_token_masked: string | null;
  has_telegram_bot_token: boolean;
  telegram_chat_id: string | null;
  tool_integrations: ToolIntegrationItem[];
  updated_at: string;
}

export interface AgentConfigUpdateInput {
  primary_provider: PrimaryProviderType;
  primary_model: string;
  primary_base_url?: string | null;
  primary_api_key?: string | null;
  backup_providers: BackupProviderUpdateInput[];
  stt_provider: SttProviderType;
  stt_model: string;
  stt_api_key?: string | null;
  embedding_provider: EmbeddingProviderType;
  embedding_model: string;
  temperature: number;
  timeout_seconds: number;
  max_retries: number;
  response_style: ResponseStyle;
  language: AgentLanguage;
  require_hitl_for_mutations: boolean;
  auto_extract_brain_dump: boolean;
  auto_generate_first_step: boolean;
  overload_threshold: number;
  stale_days_threshold: number;
  morning_briefing_time: string;
  evening_wrapup_time: string;
  monthly_budget_usd: number;
  custom_instructions: string;
  telegram_enabled?: boolean;
  telegram_bot_token?: string | null;
  telegram_chat_id?: string | null;
  tool_integrations?: ToolIntegrationItem[];
}

export interface TelegramTestInput {
  bot_token?: string | null;
  chat_id?: string | null;
}

export interface TelegramTestResponse {
  ok: boolean;
  bot_username: string | null;
  latency_ms: number;
  message: string;
}

export type AiSurfaceStatus = "active" | "standby" | "disabled" | "error";

export interface AiSurfaceItem {
  id: string;
  name: string;
  area_label: string;
  provider: string;
  model: string;
  status: AiSurfaceStatus;
  enabled: boolean;
  backup_count: number;
  calls_this_month: number;
  success_count?: number;
  success_rate_pct?: number;
  error_count: number;
  avg_latency_ms: number;
  cost_usd: number;
  notes: string;
}

export interface AiSurfacesResponse {
  month: string;
  surfaces: AiSurfaceItem[];
}

export interface AgentTestConnectionInput {
  provider: PrimaryProviderType;
  model: string;
  base_url?: string | null;
  api_key?: string | null;
  backup_id?: string | null;
  slot?: "primary" | "stt" | "backup" | "embedding";
}

export interface AgentTestConnectionResponse {
  ok: boolean;
  provider: string;
  model: string;
  latency_ms: number;
  message: string;
}

export interface AgentSandboxTestInput {
  prompt: string;
}

export interface AgentSandboxTestResponse {
  ok: boolean;
  provider: string;
  model: string;
  latency_ms: number;
  reply_text: string;
}

export type DigestCategory = "ai_models" | "engineering" | "big_tech" | "tooling";

export interface DigestItem {
  id: string;
  title: string;
  source_name: string;
  source_url: string;
  category: DigestCategory;
  published_date: string;
  summary: string;
  key_takeaways: string[];
  reader_content: string;
  citation_grounded?: boolean;
  is_saved: boolean;
  is_read: boolean;
  created_at: string;
}

export type DigestSourceType = "rss" | "blog" | "changelog";

export interface DigestSource {
  id: string;
  name: string;
  feed_url: string;
  source_type: DigestSourceType;
  enabled: boolean;
  last_fetched_at: string | null;
}

export interface DigestSourceCreateInput {
  name: string;
  feed_url: string;
  source_type?: DigestSourceType;
  enabled?: boolean;
}

export interface DigestSourceUpdateInput {
  name?: string;
  source_type?: DigestSourceType;
  enabled?: boolean;
}

export interface DigestSourceDeleteResponse {
  deleted: boolean;
  id: string;
}

export interface DigestRefreshResponse {
  sources_checked: number;
  fetched: number;
  deduped: number;
  drama_filtered: number;
  rejected_ungrounded: number;
  published: number;
  items: DigestItem[];
  errors: string[];
}

export interface DigestFeedResponse {
  items: DigestItem[];
  selected_date: string | null;
  available_dates: string[];
  saved_count: number;
  retention_days: number;
}

export interface PagedAgentTracesResponse {
  items: AgentTraceItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export type WatcherSessionStatus = WatcherSessionSummary["status"];

export type WatchdogConnectionState =
  | "connected"
  | "connecting"
  | "reconnecting"
  | "disconnected";

export interface WatchdogDeleteResponse {
  deleted: boolean;
  session_key: string;
}

export interface WatchdogWsMessage {
  type: "snapshot" | "session_update" | "session_removed" | "pong";
  mode?: string;
  sessions?: WatcherSessionSummary[];
  session?: WatcherSessionSummary;
  session_key?: string;
}

export type WatchdogToolName = "codex" | "antigravity";

export interface WatchdogConfig {
  telegram_alerts_enabled: boolean;
  watch_codex: boolean;
  watch_antigravity: boolean;
  notify_done: boolean;
  notify_waiting_approval: boolean;
  notify_error: boolean;
  notify_stalled: boolean;
  stall_minutes: number;
  long_command_stall_minutes: number;
  cooldown_seconds: number;
  updated_at?: string | null;
}

export type WatchdogConfigUpdateInput = Omit<WatchdogConfig, "updated_at">;

export interface WatchdogTestAlertInput {
  tool_name: WatchdogToolName;
}

export interface WatchdogTestAlertResponse {
  ok: boolean;
  delivered: boolean;
  message: string;
  preview_text: string;
}

export type McpPermission = "auto" | "ask";
export type McpToolMode = "read" | "write";

export interface McpToolInfo {
  name: string;
  description: string;
  permission: McpPermission;
  input_schema: Record<string, unknown>;
}

export interface McpToolsDiscoveryResponse {
  server_name: string;
  protocol_version: string;
  endpoint_path: string;
  tools: McpToolInfo[];
}

export interface McpServerSummary {
  id: string;
  name: string;
  transport: "streamable_http";
  url: string;
  enabled: boolean;
  default_permission: McpPermission;
  read_tools: string[];
  write_tools: string[];
  status: "configured" | "disabled";
}

export interface McpServersListResponse {
  config_path: string;
  servers: McpServerSummary[];
}

export interface McpDiscoveredTool {
  name: string;
  description: string;
  mode: McpToolMode;
  permission: McpPermission;
  input_schema: Record<string, unknown>;
}

export interface McpServerPingResponse {
  ok: boolean;
  server_id: string;
  latency_ms: number;
  tools: McpDiscoveredTool[];
  message: string;
}

export interface DocumentUploadResponse {
  filename: string;
  file_type: "pdf" | "md" | "txt";
  page_count: number;
  chunks_created: number;
  total_chars: number;
  estimated_tokens: number;
  items: ContextItemSummary[];
}

export interface ContextAskInput {
  question: string;
  task_id?: string | null;
  life_area?: LifeArea | null;
  top_k?: number;
  max_context_tokens?: number;
}

export interface ContextCitation {
  item_id: string;
  title: string;
  excerpt: string;
  source_url: string | null;
  score: number;
  matched_by: string[];
}

export interface TokenBudgetStats {
  used_tokens: number;
  budget_tokens: number;
  chunks_used: number;
  chunks_dropped: number;
}

export interface ContextAskResponse {
  question: string;
  answer: string;
  citations: ContextCitation[];
  token_budget: TokenBudgetStats;
  provider: string;
  model: string;
  latency_ms: number;
}

export interface AgentChatToolCall {
  tool_name: string;
  arguments: Record<string, unknown>;
  summary: string;
  status: string;
}

export interface ChatInlineApproval {
  id: string;
  action_type: "update_task" | "delete_task" | "reschedule_task";
  summary_text: string;
  status: "pending" | "resolving" | "approved" | "rejected" | "expired";
  expires_at: string;
}

export interface AgentChatMessage {
  id: string;
  thread_id: string;
  role: "user" | "assistant";
  content: string;
  tool_calls: AgentChatToolCall[];
  approval_ids: string[];
  pending_approvals?: ChatInlineApproval[];
  provider: string | null;
  model: string | null;
  latency_ms: number;
  created_at: string;
}

export interface AgentChatHistoryResponse {
  thread_id: string;
  messages: AgentChatMessage[];
}

export interface AgentChatTurnResponse {
  thread_id: string;
  user_message: AgentChatMessage;
  assistant_message: AgentChatMessage;
  board_mutated: boolean;
  approval_created: boolean;
  pending_approvals?: ChatInlineApproval[];
}

export type UserMemoryCategory =
  | "project"
  | "preference"
  | "habit"
  | "fact"
  | "priority_rule";

export interface UserMemoryItem {
  id: string;
  category: UserMemoryCategory;
  memory_key: string;
  content: string;
  source: "web_chat" | "telegram" | "manual";
  confidence: number;
  updated_at: string;
}

export interface UserMemoryCreateInput {
  category: UserMemoryCategory;
  content: string;
  memory_key?: string | null;
}

export interface TrashedTaskItem {
  id: string;
  title: string;
  life_area: LifeArea;
  status: TaskStatus;
  due_at: string | null;
  deleted_at: string;
  purge_at: string;
}

export interface TrashListResponse {
  retention_days: number;
  items: TrashedTaskItem[];
}

export interface MemoryConsolidationResponse {
  archived_done_count: number;
  purged_trash_count: number;
  memories_deduped: number;
  weekly_insight_updated: boolean;
  summary_message: string;
}
