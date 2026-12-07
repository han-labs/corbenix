import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  MessageSquare,
  Play,
  Plug,
  Plus,
  Save,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  Wrench,
  Zap,
} from "lucide-react";
import { getApiBaseUrl } from "../api/client";
import {
  useAgentConfigQuery,
  useAgentMemoriesQuery,
  useConsolidateMemoriesMutation,
  useCreateAgentMemoryMutation,
  useDeleteAgentMemoryMutation,
  useMcpServersQuery,
  useMcpToolsQuery,
  usePingMcpServerMutation,
  useSandboxTestAgentMutation,
  useTestAgentConnectionMutation,
  useTestTelegramMutation,
  useUpdateAgentConfigMutation,
} from "../api/hooks";
import type {
  AgentConfigResponse,
  AgentLanguage,
  AgentSandboxTestResponse,
  AgentTestConnectionResponse,
  EmbeddingProviderType,
  McpPermission,
  McpServerPingResponse,
  PrimaryProviderType,
  ResponseStyle,
  SttProviderType,
  TelegramTestResponse,
  ToolIntegrationCategory,
  ToolIntegrationItem,
  ToolIntegrationPhaseStatus,
  UserMemoryCategory,
  UserMemoryItem,
} from "../types/corbenix";
import { isSafeHttpUrl } from "../utils/format";

type ConfigSubTab = "models" | "behavior" | "integrations" | "quick_test";

interface BackupDraft {
  clientKey: string;
  id?: string;
  provider: PrimaryProviderType;
  model: string;
  baseUrl: string;
  apiKeyMasked: string | null;
  hasSavedKey: boolean;
  apiKeyInput: string;
  clearSavedKey: boolean;
  showKey: boolean;
  enabled: boolean;
}

const SUB_TABS: readonly { id: ConfigSubTab; label: string }[] = [
  { id: "models", label: "Mô hình & API" },
  { id: "behavior", label: "Hành vi & Lịch" },
  { id: "integrations", label: "Kết nối & Công cụ" },
  { id: "quick_test", label: "Kiểm tra nhanh" },
] as const;

const PRIMARY_PROVIDER_OPTIONS: { value: PrimaryProviderType; label: string }[] = [
  { value: "gemini", label: "Google Gemini" },
  { value: "groq", label: "Groq Cloud" },
  { value: "openrouter", label: "OpenRouter" },
  { value: "openai_compatible", label: "OpenAI-Compatible API" },
  { value: "stub", label: "Local Stub (Ngoại tuyến, $0)" },
];

const MODEL_PRESETS: Record<PrimaryProviderType, readonly string[]> = {
  gemini: ["gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-2.5-flash"],
  groq: ["llama-3.3-70b-versatile", "qwen/qwen3-32b"],
  openrouter: [
    "openrouter/free",
    "google/gemma-3-27b-it:free",
    "meta-llama/llama-3.3-70b-instruct:free",
  ],
  openai_compatible: ["gpt-4o-mini", "deepseek-chat"],
  stub: ["stub-rules-v1"],
};

const CORE_TOOL_IDS = new Set([
  "inbox_capture",
  "voice_stt",
  "digest_curator",
  "daily_rhythm",
  "mcp_tools",
]);

const DEFAULT_TOOL_INTEGRATIONS: readonly ToolIntegrationItem[] = [
  {
    id: "inbox_capture",
    name: "Tách việc & Ngữ cảnh",
    category: "core",
    description: "Phân tách nội dung nhập nhanh thành thẻ công việc và tài liệu.",
    enabled: true,
    phase_status: "active",
    endpoint_url: null,
  },
  {
    id: "voice_stt",
    name: "Nhập nhanh bằng giọng nói",
    category: "tool",
    description: "Nhận diện giọng nói sang chữ và sẵn sàng kết nối Whisper.",
    enabled: true,
    phase_status: "beta",
    endpoint_url: null,
  },
  {
    id: "digest_curator",
    name: "Lọc & Tóm tắt Bảng tin",
    category: "tool",
    description: "Lọc bỏ tin giật tít và tóm gọn kiến thức cốt lõi theo ngày.",
    enabled: true,
    phase_status: "active",
    endpoint_url: null,
  },
  {
    id: "daily_rhythm",
    name: "Nhắc nhịp sáng / tối",
    category: "channel",
    description: "Tổng hợp lịch làm việc và cảnh báo quá tải đầu/cuối ngày.",
    enabled: true,
    phase_status: "active",
    endpoint_url: null,
  },
  {
    id: "mcp_tools",
    name: "Công cụ ngoài (MCP / Watcher)",
    category: "tool",
    description: "Kết nối công cụ cục bộ và tác nhân nền ở giai đoạn tiếp theo.",
    enabled: false,
    phase_status: "phase2_ready",
    endpoint_url: null,
  },
];

const TOOL_CATEGORY_LABELS: Record<ToolIntegrationCategory, string> = {
  core: "Cốt lõi",
  channel: "Kênh",
  tool: "Công cụ",
};

const TOOL_PHASE_BADGES: Record<ToolIntegrationPhaseStatus, { label: string; cls: string }> = {
  active: {
    label: "Đang dùng",
    cls: "border-olive/45 bg-olive-tint text-olive-ink",
  },
  beta: {
    label: "Thử nghiệm",
    cls: "border-ochre/45 bg-ochre-tint text-ochre-ink",
  },
  phase2_ready: {
    label: "Sẵn sàng Phase 2",
    cls: "border-slate-ink/35 bg-slate-tint text-slate-ink",
  },
};

function makeDraftFromConfig(cfg: AgentConfigResponse) {
  return {
    primaryProvider: cfg.primary_provider,
    primaryModel: cfg.primary_model,
    primaryBaseUrl: cfg.primary_base_url ?? "",
    primaryKeyInput: "",
    clearPrimaryKey: false,
    showPrimaryKey: false,
    backups: [...cfg.backup_providers]
      .sort((a, b) => a.priority - b.priority)
      .map(
        (b, idx): BackupDraft => ({
          clientKey: b.id || `bk-${idx}-${b.provider}-${b.model}`,
          id: b.id,
          provider: b.provider,
          model: b.model,
          baseUrl: b.base_url ?? "",
          apiKeyMasked: b.api_key_masked,
          hasSavedKey: b.has_api_key,
          apiKeyInput: "",
          clearSavedKey: false,
          showKey: false,
          enabled: b.enabled,
        })
      ),
    sttProvider: cfg.stt_provider,
    sttModel: cfg.stt_model,
    sttKeyInput: "",
    clearSttKey: false,
    showSttKey: false,
    embeddingProvider: cfg.embedding_provider,
    embeddingModel: cfg.embedding_model,
    temperature: cfg.temperature,
    timeoutSeconds: cfg.timeout_seconds,
    maxRetries: cfg.max_retries,
    responseStyle: cfg.response_style,
    language: cfg.language,
    requireHitlForMutations: cfg.require_hitl_for_mutations,
    autoExtractBrainDump: cfg.auto_extract_brain_dump,
    autoGenerateFirstStep: cfg.auto_generate_first_step,
    overloadThreshold: cfg.overload_threshold,
    staleDaysThreshold: cfg.stale_days_threshold,
    morningBriefingTime: cfg.morning_briefing_time,
    eveningWrapupTime: cfg.evening_wrapup_time,
    monthlyBudgetUsd: cfg.monthly_budget_usd,
    customInstructions: cfg.custom_instructions ?? "",
    telegramEnabled: Boolean(cfg.telegram_enabled),
    telegramChatId: cfg.telegram_chat_id ?? "",
    toolIntegrations:
      Array.isArray(cfg.tool_integrations) && cfg.tool_integrations.length > 0
        ? cfg.tool_integrations
        : [...DEFAULT_TOOL_INTEGRATIONS],
  };
}

const MEMORY_CATEGORY_META: Record<
  UserMemoryCategory,
  { label: string; badgeClass: string }
> = {
  project: {
    label: "Dự án",
    badgeClass: "border-slate-blue/45 bg-slate-tint text-slate-ink",
  },
  preference: {
    label: "Sở thích",
    badgeClass: "border-plum/45 bg-plum-tint text-plum-ink",
  },
  habit: {
    label: "Thói quen",
    badgeClass: "border-olive/45 bg-olive-tint text-olive-ink",
  },
  fact: {
    label: "Thông tin",
    badgeClass: "border-aged-stone bg-vellum text-iron-ink",
  },
  priority_rule: {
    label: "Quy tắc ưu tiên",
    badgeClass: "border-ochre/55 bg-ochre-tint text-ochre-ink",
  },
};

const MEMORY_SOURCE_LABELS: Record<UserMemoryItem["source"], string> = {
  web_chat: "Chat Web",
  telegram: "Telegram",
  manual: "Thủ công",
};

const MCP_PERMISSION_META: Record<
  McpPermission,
  { label: string; pillClass: string }
> = {
  auto: {
    label: "Tự động",
    pillClass: "border-olive/45 bg-olive-tint text-olive-ink",
  },
  ask: {
    label: "Cần duyệt HITL",
    pillClass: "border-ochre/65 bg-ochre-tint text-ochre-ink",
  },
};

function buildFullMcpUrl(endpointPath: string): string {
  const base = getApiBaseUrl();
  const normalizedPath = endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`;
  if (/^https?:\/\//i.test(base)) {
    return `${base}${normalizedPath}`;
  }
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}${base}${normalizedPath}`;
}

export function AgentConfigView() {
  const configQuery = useAgentConfigQuery(true);
  const updateMutation = useUpdateAgentConfigMutation();
  const testMutation = useTestAgentConnectionMutation();
  const telegramTestMutation = useTestTelegramMutation();
  const sandboxMutation = useSandboxTestAgentMutation();
  const pingMcpServerMutation = usePingMcpServerMutation();

  const [activeSubTab, setActiveSubTab] = useState<ConfigSubTab>("models");
  const isIntegrationsTab = activeSubTab === "integrations";
  const isBehaviorTab = activeSubTab === "behavior";
  const mcpToolsQuery = useMcpToolsQuery(isIntegrationsTab);
  const mcpServersQuery = useMcpServersQuery(isIntegrationsTab);
  const agentMemoriesQuery = useAgentMemoriesQuery(isBehaviorTab);
  const createMemoryMutation = useCreateAgentMemoryMutation();
  const deleteMemoryMutation = useDeleteAgentMemoryMutation();
  const consolidateMemoriesMutation = useConsolidateMemoriesMutation();

  const [sttEmbedExpanded, setSttEmbedExpanded] = useState(false);
  const [memoriesExpanded, setMemoriesExpanded] = useState(false);
  const [newMemoryContent, setNewMemoryContent] = useState("");
  const [newMemoryCategory, setNewMemoryCategory] = useState<UserMemoryCategory>("fact");
  const [memoryActionError, setMemoryActionError] = useState<string | null>(null);
  const [consolidateMessage, setConsolidateMessage] = useState<string | null>(null);
  const [deletingMemoryId, setDeletingMemoryId] = useState<string | null>(null);
  const [mcpUrlCopied, setMcpUrlCopied] = useState(false);
  const [mcpPingResults, setMcpPingResults] = useState<Record<string, McpServerPingResponse>>({});
  const [mcpPingErrors, setMcpPingErrors] = useState<Record<string, string>>({});
  const [pingingServerId, setPingingServerId] = useState<string | null>(null);

  const [primaryProvider, setPrimaryProvider] = useState<PrimaryProviderType>("stub");
  const [primaryModel, setPrimaryModel] = useState("stub-rules-v1");
  const [primaryBaseUrl, setPrimaryBaseUrl] = useState("");
  const [primaryKeyInput, setPrimaryKeyInput] = useState("");
  const [clearPrimaryKey, setClearPrimaryKey] = useState(false);
  const [showPrimaryKey, setShowPrimaryKey] = useState(false);

  const [backups, setBackups] = useState<BackupDraft[]>([]);

  const [sttProvider, setSttProvider] = useState<SttProviderType>("stub");
  const [sttModel, setSttModel] = useState("whisper-large-v3");
  const [sttKeyInput, setSttKeyInput] = useState("");
  const [clearSttKey, setClearSttKey] = useState(false);
  const [showSttKey, setShowSttKey] = useState(false);

  const [embeddingProvider, setEmbeddingProvider] = useState<EmbeddingProviderType>("stub");
  const [embeddingModel, setEmbeddingModel] = useState("stub-hash-768");

  const [temperature, setTemperature] = useState(0.2);
  const [timeoutSeconds, setTimeoutSeconds] = useState(25);
  const [maxRetries, setMaxRetries] = useState(1);
  const [responseStyle, setResponseStyle] = useState<ResponseStyle>("concise");
  const [language, setLanguage] = useState<AgentLanguage>("vi");
  const [requireHitlForMutations, setRequireHitlForMutations] = useState(true);
  const [autoExtractBrainDump, setAutoExtractBrainDump] = useState(true);
  const [autoGenerateFirstStep, setAutoGenerateFirstStep] = useState(true);
  const [overloadThreshold, setOverloadThreshold] = useState(3);
  const [staleDaysThreshold, setStaleDaysThreshold] = useState(5);
  const [morningBriefingTime, setMorningBriefingTime] = useState("08:00");
  const [eveningWrapupTime, setEveningWrapupTime] = useState("21:30");
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState(5.0);
  const [customInstructions, setCustomInstructions] = useState("");

  // Telegram & Tool Integrations (Contract v1.3)
  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [telegramTokenInput, setTelegramTokenInput] = useState("");
  const [clearTelegramToken, setClearTelegramToken] = useState(false);
  const [showTelegramToken, setShowTelegramToken] = useState(false);
  const [telegramChatId, setTelegramChatId] = useState("");
  const [telegramTestResult, setTelegramTestResult] = useState<TelegramTestResponse | null>(null);
  const [telegramTestError, setTelegramTestError] = useState<string | null>(null);

  const [toolIntegrations, setToolIntegrations] = useState<ToolIntegrationItem[]>([
    ...DEFAULT_TOOL_INTEGRATIONS,
  ]);
  const [showAddToolForm, setShowAddToolForm] = useState(false);
  const [newToolName, setNewToolName] = useState("");
  const [newToolCategory, setNewToolCategory] = useState<ToolIntegrationCategory>("tool");
  const [newToolDesc, setNewToolDesc] = useState("");
  const [newToolUrl, setNewToolUrl] = useState("");
  const [newToolError, setNewToolError] = useState<string | null>(null);

  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, AgentTestConnectionResponse>>({});
  const [testingSlotKey, setTestingSlotKey] = useState<string | null>(null);

  const [sandboxPrompt, setSandboxPrompt] = useState(
    "Tóm tắt ngắn 3 việc ưu tiên nếu hôm nay tôi vừa có deadline báo cáo vừa phải học bài."
  );
  const [sandboxResult, setSandboxResult] = useState<AgentSandboxTestResponse | null>(null);
  const [sandboxError, setSandboxError] = useState<string | null>(null);

  useEffect(() => {
    const cfg = configQuery.data;
    if (!cfg) return;
    const d = makeDraftFromConfig(cfg);
    setPrimaryProvider(d.primaryProvider);
    setPrimaryModel(d.primaryModel);
    setPrimaryBaseUrl(d.primaryBaseUrl);
    setPrimaryKeyInput(d.primaryKeyInput);
    setClearPrimaryKey(d.clearPrimaryKey);
    setShowPrimaryKey(d.showPrimaryKey);
    setBackups(d.backups);
    setSttProvider(d.sttProvider);
    setSttModel(d.sttModel);
    setSttKeyInput(d.sttKeyInput);
    setClearSttKey(d.clearSttKey);
    setShowSttKey(d.showSttKey);
    setEmbeddingProvider(d.embeddingProvider);
    setEmbeddingModel(d.embeddingModel);
    setTemperature(d.temperature);
    setTimeoutSeconds(d.timeoutSeconds);
    setMaxRetries(d.maxRetries);
    setResponseStyle(d.responseStyle);
    setLanguage(d.language);
    setRequireHitlForMutations(d.requireHitlForMutations);
    setAutoExtractBrainDump(d.autoExtractBrainDump);
    setAutoGenerateFirstStep(d.autoGenerateFirstStep);
    setOverloadThreshold(d.overloadThreshold);
    setStaleDaysThreshold(d.staleDaysThreshold);
    setMorningBriefingTime(d.morningBriefingTime);
    setEveningWrapupTime(d.eveningWrapupTime);
    setMonthlyBudgetUsd(d.monthlyBudgetUsd);
    setCustomInstructions(d.customInstructions);
    setTelegramEnabled(d.telegramEnabled);
    setTelegramTokenInput("");
    setClearTelegramToken(false);
    setShowTelegramToken(false);
    setTelegramChatId(d.telegramChatId);
    setToolIntegrations(d.toolIntegrations);
  }, [configQuery.data]);

  const savedConfig = configQuery.data;

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveNotice(null);
    setSaveError(null);

    try {
      await updateMutation.mutateAsync({
        primary_provider: primaryProvider,
        primary_model: primaryModel.trim() || MODEL_PRESETS[primaryProvider][0],
        primary_base_url: primaryBaseUrl.trim() || null,
        primary_api_key: clearPrimaryKey
          ? ""
          : primaryKeyInput.trim()
            ? primaryKeyInput.trim()
            : undefined,
        backup_providers: backups.map((b, idx) => ({
          id: b.id,
          provider: b.provider,
          model: b.model.trim() || MODEL_PRESETS[b.provider][0],
          base_url: b.baseUrl.trim() || null,
          api_key: b.clearSavedKey
            ? ""
            : b.apiKeyInput.trim()
              ? b.apiKeyInput.trim()
              : undefined,
          enabled: b.enabled,
          priority: idx + 1,
        })),
        stt_provider: sttProvider,
        stt_model: sttModel.trim() || (sttProvider === "groq" ? "whisper-large-v3" : "stub"),
        stt_api_key: clearSttKey
          ? ""
          : sttKeyInput.trim()
            ? sttKeyInput.trim()
            : undefined,
        embedding_provider: embeddingProvider,
        embedding_model:
          embeddingModel.trim() ||
          (embeddingProvider === "gemini" ? "gemini-embedding-001" : "stub-hash-768"),
        temperature,
        timeout_seconds: timeoutSeconds,
        max_retries: maxRetries,
        response_style: responseStyle,
        language,
        require_hitl_for_mutations: requireHitlForMutations,
        auto_extract_brain_dump: autoExtractBrainDump,
        auto_generate_first_step: autoGenerateFirstStep,
        overload_threshold: overloadThreshold,
        stale_days_threshold: staleDaysThreshold,
        morning_briefing_time: morningBriefingTime,
        evening_wrapup_time: eveningWrapupTime,
        monthly_budget_usd: monthlyBudgetUsd,
        custom_instructions: customInstructions,
        telegram_enabled: telegramEnabled,
        telegram_bot_token: clearTelegramToken
          ? ""
          : telegramTokenInput.trim()
            ? telegramTokenInput.trim()
            : undefined,
        telegram_chat_id: telegramChatId.trim() || null,
        tool_integrations: toolIntegrations,
      });
      setSaveNotice("Đã lưu cấu hình trợ lý AI.");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Không lưu được cấu hình.");
    }
  };

  const runTestConnection = async (
    slotKey: string,
    payload: Parameters<typeof testMutation.mutateAsync>[0]
  ) => {
    setTestingSlotKey(slotKey);
    try {
      const res = await testMutation.mutateAsync(payload);
      setTestResults((prev) => ({ ...prev, [slotKey]: res }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [slotKey]: {
          ok: false,
          provider: payload.provider,
          model: payload.model,
          latency_ms: 0,
          message: err instanceof Error ? err.message : "Kiểm tra kết nối thất bại.",
        },
      }));
    } finally {
      setTestingSlotKey(null);
    }
  };

  const handleTestTelegram = async () => {
    setTelegramTestResult(null);
    setTelegramTestError(null);
    try {
      const res = await telegramTestMutation.mutateAsync({
        bot_token: clearTelegramToken
          ? ""
          : telegramTokenInput.trim()
            ? telegramTokenInput.trim()
            : undefined,
        chat_id: telegramChatId.trim() || null,
      });
      setTelegramTestResult(res);
    } catch (err) {
      setTelegramTestError(err instanceof Error ? err.message : "Không thể kiểm tra kết nối Telegram.");
    }
  };

  const handleAddToolIntegration = () => {
    const trimmedName = newToolName.trim();
    if (!trimmedName) {
      setNewToolError("Vui lòng nhập tên công cụ.");
      return;
    }
    const trimmedUrl = newToolUrl.trim();
    if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
      setNewToolError("Đường dẫn công cụ chỉ hỗ trợ định dạng http:// hoặc https://.");
      return;
    }
    setNewToolError(null);

    const slugBase =
      trimmedName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 32) || "custom_tool";

    const nextTool: ToolIntegrationItem = {
      id: `${slugBase}_${Date.now().toString(36)}`,
      name: trimmedName,
      category: newToolCategory,
      description: newToolDesc.trim() || "Công cụ tích hợp tùy chỉnh.",
      enabled: true,
      phase_status: "beta",
      endpoint_url: trimmedUrl || null,
    };

    setToolIntegrations((prev) => [...prev, nextTool]);
    setNewToolName("");
    setNewToolDesc("");
    setNewToolUrl("");
    setShowAddToolForm(false);
  };

  const handleRunSandbox = async () => {
    const trimmed = sandboxPrompt.trim();
    if (!trimmed) {
      setSandboxError("Vui lòng nhập câu thử nghiệm.");
      return;
    }
    setSandboxError(null);
    setSandboxResult(null);
    try {
      const res = await sandboxMutation.mutateAsync({ prompt: trimmed });
      setSandboxResult(res);
    } catch (err) {
      setSandboxError(err instanceof Error ? err.message : "Không chạy được kiểm tra nhanh.");
    }
  };

  const handleAddMemory = async () => {
    const trimmed = newMemoryContent.trim();
    if (!trimmed) {
      setMemoryActionError("Vui lòng nhập nội dung ghi nhớ.");
      return;
    }
    setMemoryActionError(null);
    try {
      await createMemoryMutation.mutateAsync({
        category: newMemoryCategory,
        content: trimmed,
      });
      setNewMemoryContent("");
    } catch (err) {
      setMemoryActionError(
        err instanceof Error ? err.message : "Không lưu được ghi nhớ."
      );
    }
  };

  const handleDeleteMemory = async (memoryId: string) => {
    setMemoryActionError(null);
    setDeletingMemoryId(memoryId);
    try {
      await deleteMemoryMutation.mutateAsync(memoryId);
    } catch (err) {
      setMemoryActionError(
        err instanceof Error ? err.message : "Không xóa được ghi nhớ."
      );
    } finally {
      setDeletingMemoryId(null);
    }
  };

  const handleConsolidateMemories = async () => {
    setMemoryActionError(null);
    setConsolidateMessage(null);
    try {
      const res = await consolidateMemoriesMutation.mutateAsync();
      setConsolidateMessage(res.summary_message);
    } catch (err) {
      setMemoryActionError(
        err instanceof Error ? err.message : "Không thể củng cố trí nhớ lúc này."
      );
    }
  };

  const addBackupProvider = () => {
    setBackups((prev) => [
      ...prev,
      {
        clientKey: `new-${Date.now()}-${prev.length}`,
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        baseUrl: "",
        apiKeyMasked: null,
        hasSavedKey: false,
        apiKeyInput: "",
        clearSavedKey: false,
        showKey: false,
        enabled: true,
      },
    ]);
  };

  const moveBackup = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= backups.length) return;
    setBackups((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removeBackup = (index: number) => {
    setBackups((prev) => prev.filter((_, i) => i !== index));
  };

  const renderTestBadge = (slotKey: string) => {
    const res = testResults[slotKey];
    if (!res) return null;
    const hasLatencyText = /\d+\s*ms/i.test(res.message);
    return (
      <div
        role="status"
        className={`flex items-start gap-2 rounded-xl border px-3.5 py-2 text-sm ${
          res.ok
            ? "border-olive/50 bg-olive-tint text-olive-ink"
            : "border-wax-crimson/45 bg-crimson-tint text-crimson-ink"
        }`}
      >
        {res.ok ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <span className="tabular-nums">
          {hasLatencyText ? res.message : `${res.message} (${res.latency_ms} ms)`}
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {configQuery.isError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {configQuery.error instanceof Error
              ? configQuery.error.message
              : "Không tải được cấu hình trợ lý AI."}
          </span>
        </div>
      )}

      {/* ONE Single Cohesive Cream-Vellum Card with 4 Streamlined Sub-Tabs */}
      <form
        id="agent-config-form"
        onSubmit={(e) => void handleSave(e)}
        className="codex-card overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-aged-stone flex flex-wrap items-center justify-between gap-3 bg-parchment/35">
          <div>
            <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink">
              Trợ lý AI
            </h1>
            <p className="mt-1 text-sm text-muted-stone">
              Thiết lập mô hình, hành vi, kết nối Telegram &amp; công cụ, và chạy thử trợ lý trong một nơi.
            </p>
          </div>
          {savedConfig?.has_primary_api_key && !clearPrimaryKey && (
            <span className="rounded-full border border-olive/50 bg-olive-tint px-3 py-1 text-[13px] font-medium text-olive-ink">
              Đã lưu khóa API chính
            </span>
          )}
        </div>

        {/* Clean Horizontal Sub-Tabs inside the single card */}
        <div
          role="tablist"
          aria-label="Mục cấu hình trợ lý AI"
          className="px-6 py-3 border-b border-aged-stone bg-vellum/60 flex flex-wrap gap-2"
        >
          {SUB_TABS.map((tab) => {
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveSubTab(tab.id)}
                className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss ${
                  isActive
                    ? "bg-forest-moss text-sidebar-ink shadow-codex"
                    : "bg-ivory/80 border border-aged-stone text-iron-ink hover:bg-parchment"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {configQuery.isLoading ? (
          <div className="p-6 space-y-4 animate-pulse">
            <div className="h-12 rounded-xl bg-parchment/50" />
            <div className="h-32 rounded-xl bg-parchment/50" />
          </div>
        ) : (
          <div className="p-6">
            {/* Sub-Tab 1: Mô hình & API (Primary + Compact Backup + Collapsible STT/Embedding) */}
            {activeSubTab === "models" && (
              <div className="space-y-6">
                {/* Primary Provider & Model */}
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-plum-ink" aria-hidden="true" />
                      <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                        Mô hình ngôn ngữ chính
                      </h2>
                    </div>

                    <button
                      type="button"
                      disabled={testingSlotKey === "primary"}
                      onClick={() =>
                        void runTestConnection("primary", {
                          provider: primaryProvider,
                          model: primaryModel.trim() || MODEL_PRESETS[primaryProvider][0],
                          base_url: primaryBaseUrl.trim() || null,
                          api_key: primaryKeyInput.trim() || null,
                          slot: "primary",
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment disabled:opacity-60 px-3 py-1.5 text-sm font-medium text-iron-ink cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 text-ochre-ink" aria-hidden="true" />
                      <span>{testingSlotKey === "primary" ? "Đang thử..." : "Kiểm tra"}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="primary-provider-select" className="block text-sm font-medium text-iron-ink mb-1.5">
                        Nhà cung cấp
                      </label>
                      <select
                        id="primary-provider-select"
                        value={primaryProvider}
                        onChange={(e) => {
                          const next = e.target.value as PrimaryProviderType;
                          setPrimaryProvider(next);
                          setPrimaryModel(MODEL_PRESETS[next][0]);
                        }}
                        className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer"
                      >
                        {PRIMARY_PROVIDER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="primary-model-input" className="block text-sm font-medium text-iron-ink mb-1.5">
                        Tên mô hình
                      </label>
                      <input
                        id="primary-model-input"
                        type="text"
                        value={primaryModel}
                        onChange={(e) => setPrimaryModel(e.target.value)}
                        className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {MODEL_PRESETS[primaryProvider].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPrimaryModel(preset)}
                        className={`rounded-full border px-2.5 py-0.5 text-[13px] cursor-pointer transition-colors ${
                          primaryModel === preset
                            ? "border-forest-moss bg-forest-moss text-sidebar-ink"
                            : "border-aged-stone bg-vellum/70 text-muted-stone hover:text-iron-ink"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label htmlFor="primary-api-key" className="text-sm font-medium text-iron-ink">
                          API Key
                        </label>
                        {savedConfig?.has_primary_api_key && (
                          <button
                            type="button"
                            onClick={() => {
                              setClearPrimaryKey((prev) => !prev);
                              setPrimaryKeyInput("");
                            }}
                            className="text-[13px] font-medium text-crimson-ink underline cursor-pointer"
                          >
                            {clearPrimaryKey ? "Giữ lại khóa cũ" : "Xóa khóa đã lưu"}
                          </button>
                        )}
                      </div>
                      <div className="relative flex items-center">
                        <input
                          id="primary-api-key"
                          type={showPrimaryKey ? "text" : "password"}
                          disabled={clearPrimaryKey}
                          value={primaryKeyInput}
                          onChange={(e) => setPrimaryKeyInput(e.target.value)}
                          placeholder={
                            clearPrimaryKey
                              ? "Sẽ xóa khóa khi bấm Lưu cấu hình"
                              : savedConfig?.primary_api_key_masked ?? "Nhập API key mới..."
                          }
                          className="w-full rounded-xl border border-aged-stone bg-white/85 pl-3.5 pr-10 py-2 text-sm text-iron-ink placeholder:text-muted-stone/80 disabled:bg-parchment/60"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPrimaryKey((prev) => !prev)}
                          aria-label={showPrimaryKey ? "Ẩn API key chính" : "Hiện API key chính"}
                          className="absolute right-2.5 p-1 text-muted-stone hover:text-iron-ink cursor-pointer"
                        >
                          {showPrimaryKey ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {(primaryProvider === "openai_compatible" || primaryBaseUrl.trim() !== "") && (
                      <div>
                        <label htmlFor="primary-base-url" className="block text-sm font-medium text-iron-ink mb-1.5">
                          Base URL (tùy chọn)
                        </label>
                        <input
                          id="primary-base-url"
                          type="url"
                          value={primaryBaseUrl}
                          onChange={(e) => setPrimaryBaseUrl(e.target.value)}
                          placeholder="https://api.openai.com/v1"
                          className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink"
                        />
                      </div>
                    )}
                  </div>

                  {renderTestBadge("primary")}
                </div>

                {/* Compact Backup Provider Chain */}
                <div className="pt-5 border-t border-aged-stone space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                        Nguồn dự phòng
                      </h2>
                      <p className="text-[13px] text-muted-stone mt-0.5">
                        Tự động chuyển sang nguồn kế tiếp theo thứ tự khi mô hình chính lỗi hoặc hết hạn mức.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addBackupProvider}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3.5 py-2 text-sm font-medium text-iron-ink cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Thêm nguồn dự phòng</span>
                    </button>
                  </div>

                  {backups.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-aged-stone bg-vellum/50 p-4 text-sm text-muted-stone text-center">
                      Chưa có nguồn dự phòng. Bấm &ldquo;Thêm nguồn dự phòng&rdquo; để thiết lập dự phòng tự động.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {backups.map((b, idx) => {
                        const slotKey = `backup-${b.clientKey}`;
                        return (
                          <li
                            key={b.clientKey}
                            className="rounded-xl border border-aged-stone bg-white/80 p-3.5 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="inline-flex items-center justify-center rounded-md bg-forest-moss px-2 py-0.5 text-[13px] font-semibold text-sidebar-ink tabular-nums">
                                  #{idx + 1}
                                </span>
                                <label className="inline-flex items-center gap-2 text-sm font-medium text-iron-ink cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={b.enabled}
                                    onChange={(e) =>
                                      setBackups((prev) =>
                                        prev.map((item, i) =>
                                          i === idx ? { ...item, enabled: e.target.checked } : item
                                        )
                                      )
                                    }
                                    className="rounded border-aged-stone text-forest-moss cursor-pointer"
                                  />
                                  <span>Bật dự phòng</span>
                                </label>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveBackup(idx, -1)}
                                  aria-label={`Đưa nguồn dự phòng #${idx + 1} lên trên`}
                                  className="p-1.5 rounded-lg border border-aged-stone/70 text-muted-stone hover:text-iron-ink disabled:opacity-40 cursor-pointer"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === backups.length - 1}
                                  onClick={() => moveBackup(idx, 1)}
                                  aria-label={`Đưa nguồn dự phòng #${idx + 1} xuống dưới`}
                                  className="p-1.5 rounded-lg border border-aged-stone/70 text-muted-stone hover:text-iron-ink disabled:opacity-40 cursor-pointer"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeBackup(idx)}
                                  aria-label={`Xóa nguồn dự phòng #${idx + 1}`}
                                  className="p-1.5 rounded-lg border border-wax-crimson/40 text-crimson-ink hover:bg-crimson-tint cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                              <select
                                aria-label={`Nhà cung cấp dự phòng #${idx + 1}`}
                                value={b.provider}
                                onChange={(e) => {
                                  const nextProv = e.target.value as PrimaryProviderType;
                                  setBackups((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            provider: nextProv,
                                            model: MODEL_PRESETS[nextProv][0],
                                          }
                                        : item
                                    )
                                  );
                                }}
                                className="rounded-xl border border-aged-stone bg-ivory px-3 py-2 text-sm text-iron-ink cursor-pointer"
                              >
                                {PRIMARY_PROVIDER_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>

                              <input
                                type="text"
                                aria-label={`Mô hình dự phòng #${idx + 1}`}
                                value={b.model}
                                onChange={(e) =>
                                  setBackups((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, model: e.target.value } : item
                                    )
                                  )
                                }
                                placeholder="Tên mô hình..."
                                className="rounded-xl border border-aged-stone bg-ivory px-3 py-2 text-sm text-iron-ink"
                              />

                              <div className="flex gap-2">
                                <input
                                  type={b.showKey ? "text" : "password"}
                                  aria-label={`API key dự phòng #${idx + 1}`}
                                  value={b.apiKeyInput}
                                  onChange={(e) =>
                                    setBackups((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, apiKeyInput: e.target.value } : item
                                      )
                                    )
                                  }
                                  placeholder={b.apiKeyMasked ?? "Nhập API key dự phòng..."}
                                  className="flex-1 rounded-xl border border-aged-stone bg-ivory px-3 py-2 text-sm text-iron-ink"
                                />
                                <button
                                  type="button"
                                  disabled={testingSlotKey === slotKey}
                                  onClick={() =>
                                    void runTestConnection(slotKey, {
                                      provider: b.provider,
                                      model: b.model,
                                      base_url: b.baseUrl.trim() || null,
                                      api_key: b.apiKeyInput.trim() || null,
                                      backup_id: b.id ?? null,
                                      slot: "backup",
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3 py-2 text-sm font-medium text-iron-ink cursor-pointer shrink-0"
                                >
                                  <Zap className="w-3.5 h-3.5 text-ochre-ink" aria-hidden="true" />
                                  <span>{testingSlotKey === slotKey ? "Đang thử..." : "Kiểm tra"}</span>
                                </button>
                              </div>
                            </div>

                            {b.provider === "openai_compatible" && (
                              <input
                                type="url"
                                aria-label={`Base URL dự phòng #${idx + 1}`}
                                value={b.baseUrl}
                                onChange={(e) =>
                                  setBackups((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, baseUrl: e.target.value } : item
                                    )
                                  )
                                }
                                placeholder="https://api.openai.com/v1"
                                className="w-full rounded-xl border border-aged-stone bg-ivory px-3 py-2 text-sm text-iron-ink"
                              />
                            )}

                            {renderTestBadge(slotKey)}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Compact Collapsible STT & Embedding Accordion */}
                <div className="pt-4 border-t border-aged-stone">
                  <button
                    type="button"
                    aria-expanded={sttEmbedExpanded}
                    onClick={() => setSttEmbedExpanded((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-3 rounded-xl border border-aged-stone/80 bg-vellum/65 hover:bg-parchment/60 px-4 py-3 text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-sm font-medium text-iron-ink">
                      <Volume2 className="w-4 h-4 text-slate-ink" aria-hidden="true" />
                      <span>Giọng nói (STT) &amp; Tìm kiếm ngữ nghĩa (Embedding)</span>
                      <span className="text-[12px] text-muted-stone font-normal">
                        ({sttProvider} · {embeddingProvider})
                      </span>
                    </span>
                    {sttEmbedExpanded ? (
                      <ChevronUp className="w-4 h-4 text-muted-stone" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-muted-stone" aria-hidden="true" />
                    )}
                  </button>

                  {sttEmbedExpanded && (
                    <div className="mt-3 rounded-xl border border-aged-stone bg-white/75 p-4 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label htmlFor="stt-provider" className="block text-sm font-medium text-iron-ink mb-1.5">
                            Chuyển giọng nói (STT)
                          </label>
                          <select
                            id="stt-provider"
                            value={sttProvider}
                            onChange={(e) => {
                              const v = e.target.value as SttProviderType;
                              setSttProvider(v);
                              setSttModel(v === "groq" ? "whisper-large-v3" : "stub");
                            }}
                            className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer"
                          >
                            <option value="groq">Groq Whisper large-v3</option>
                            <option value="stub">Local Stub (Ngoại tuyến)</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="stt-model" className="block text-sm font-medium text-iron-ink mb-1.5">
                            Mô hình giọng nói
                          </label>
                          <input
                            id="stt-model"
                            type="text"
                            value={sttModel}
                            onChange={(e) => setSttModel(e.target.value)}
                            className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <label htmlFor="stt-api-key" className="text-sm font-medium text-iron-ink">
                              API Key STT
                            </label>
                            {savedConfig?.has_stt_api_key && (
                              <button
                                type="button"
                                onClick={() => {
                                  setClearSttKey((prev) => !prev);
                                  setSttKeyInput("");
                                }}
                                className="text-[13px] font-medium text-crimson-ink underline cursor-pointer"
                              >
                                {clearSttKey ? "Giữ khóa cũ" : "Xóa khóa"}
                              </button>
                            )}
                          </div>
                          <div className="relative flex items-center">
                            <input
                              id="stt-api-key"
                              type={showSttKey ? "text" : "password"}
                              disabled={clearSttKey}
                              value={sttKeyInput}
                              onChange={(e) => setSttKeyInput(e.target.value)}
                              placeholder={savedConfig?.stt_api_key_masked ?? "Nhập Groq API key..."}
                              className="w-full rounded-xl border border-aged-stone bg-white/85 pl-3.5 pr-10 py-2 text-sm text-iron-ink"
                            />
                            <button
                              type="button"
                              onClick={() => setShowSttKey((prev) => !prev)}
                              aria-label={showSttKey ? "Ẩn STT API key" : "Hiện STT API key"}
                              className="absolute right-2.5 p-1 text-muted-stone hover:text-iron-ink cursor-pointer"
                            >
                              {showSttKey ? (
                                <EyeOff className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <Eye className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          disabled={testingSlotKey === "stt"}
                          onClick={() =>
                            void runTestConnection("stt", {
                              provider: sttProvider as PrimaryProviderType,
                              model: sttModel.trim() || (sttProvider === "groq" ? "whisper-large-v3" : "stub"),
                              api_key: sttKeyInput.trim() || null,
                              slot: "stt",
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3.5 py-2 text-sm font-medium text-iron-ink cursor-pointer disabled:opacity-50"
                        >
                          {testingSlotKey === "stt" ? (
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Zap className="w-4 h-4 text-slate-ink" aria-hidden="true" />
                          )}
                          <span>Kiểm tra STT</span>
                        </button>
                      </div>

                      {renderTestBadge("stt")}

                      <div className="pt-2 border-t border-aged-stone/60 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="embedding-provider" className="block text-sm font-medium text-iron-ink mb-1.5">
                              Tìm kiếm ngữ nghĩa (Embedding)
                            </label>
                            <select
                              id="embedding-provider"
                              value={embeddingProvider}
                              onChange={(e) => {
                                const v = e.target.value as EmbeddingProviderType;
                                setEmbeddingProvider(v);
                                setEmbeddingModel(v === "gemini" ? "gemini-embedding-001" : "stub-hash-768");
                              }}
                              className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer"
                            >
                              <option value="gemini">Gemini Embedding (gemini-embedding-001)</option>
                              <option value="stub">Local Stub (Hash 768d)</option>
                            </select>
                          </div>

                          <div>
                            <label htmlFor="embedding-model" className="block text-sm font-medium text-iron-ink mb-1.5">
                              Mô hình Embedding
                            </label>
                            <input
                              id="embedding-model"
                              type="text"
                              value={embeddingModel}
                              onChange={(e) => setEmbeddingModel(e.target.value)}
                              className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink"
                            />
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEmbeddingProvider("gemini");
                                  setEmbeddingModel("gemini-embedding-001");
                                }}
                                className={`rounded-full border px-2.5 py-0.5 text-[12px] font-medium cursor-pointer transition-colors ${
                                  embeddingModel === "gemini-embedding-001"
                                    ? "border-forest-moss bg-forest-moss text-sidebar-ink"
                                    : "border-aged-stone bg-vellum/70 text-muted-stone hover:text-iron-ink"
                                }`}
                              >
                                gemini-embedding-001
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEmbeddingProvider("stub");
                                  setEmbeddingModel("stub-hash-768");
                                }}
                                className={`rounded-full border px-2.5 py-0.5 text-[12px] font-medium cursor-pointer transition-colors ${
                                  embeddingModel === "stub-hash-768"
                                    ? "border-forest-moss bg-forest-moss text-sidebar-ink"
                                    : "border-aged-stone bg-vellum/70 text-muted-stone hover:text-iron-ink"
                                }`}
                              >
                                stub-hash-768
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="button"
                            disabled={testingSlotKey === "embedding"}
                            onClick={() =>
                              void runTestConnection("embedding", {
                                provider: embeddingProvider,
                                model:
                                  embeddingModel.trim() ||
                                  (embeddingProvider === "gemini"
                                    ? "gemini-embedding-001"
                                    : "stub-hash-768"),
                                api_key:
                                  primaryProvider === "gemini"
                                    ? primaryKeyInput.trim() || null
                                    : null,
                                slot: "embedding",
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3.5 py-2 text-sm font-medium text-iron-ink cursor-pointer disabled:opacity-50"
                          >
                            {testingSlotKey === "embedding" ? (
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <Zap className="w-4 h-4 text-forest-ink" aria-hidden="true" />
                            )}
                            <span>Kiểm tra Embedding</span>
                          </button>
                        </div>

                        {renderTestBadge("embedding")}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Sub-Tab 2: Hành vi & Lịch (Streamlined) */}
            {activeSubTab === "behavior" && (
              <div className="space-y-5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-olive-ink" aria-hidden="true" />
                  <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                    Hành vi, An toàn &amp; Nhịp làm việc
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="temperature-range" className="block text-sm font-medium text-iron-ink mb-1 tabular-nums">
                      Độ sáng tạo: {temperature.toFixed(2)}
                    </label>
                    <input
                      id="temperature-range"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={temperature}
                      onChange={(e) => setTemperature(Number.parseFloat(e.target.value))}
                      className="w-full accent-forest-moss cursor-pointer"
                    />
                  </div>

                  <div>
                    <label htmlFor="timeout-input" className="block text-sm font-medium text-iron-ink mb-1">
                      Timeout (giây)
                    </label>
                    <input
                      id="timeout-input"
                      type="number"
                      min={5}
                      max={120}
                      value={timeoutSeconds}
                      onChange={(e) => setTimeoutSeconds(Number.parseInt(e.target.value || "25", 10))}
                      className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm tabular-nums text-iron-ink"
                    />
                  </div>

                  <div>
                    <label htmlFor="retries-input" className="block text-sm font-medium text-iron-ink mb-1">
                      Số lần thử lại (0–3)
                    </label>
                    <input
                      id="retries-input"
                      type="number"
                      min={0}
                      max={3}
                      value={maxRetries}
                      onChange={(e) => setMaxRetries(Number.parseInt(e.target.value || "1", 10))}
                      className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm tabular-nums text-iron-ink"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="style-select" className="block text-sm font-medium text-iron-ink mb-1.5">
                      Phong cách trả lời
                    </label>
                    <select
                      id="style-select"
                      value={responseStyle}
                      onChange={(e) => setResponseStyle(e.target.value as ResponseStyle)}
                      className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer"
                    >
                      <option value="concise">Siêu gọn (3–5 giây)</option>
                      <option value="balanced">Cân bằng</option>
                      <option value="detailed">Chi tiết đầy đủ</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="language-select" className="block text-sm font-medium text-iron-ink mb-1.5">
                      Ngôn ngữ ưu tiên
                    </label>
                    <select
                      id="language-select"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as AgentLanguage)}
                      className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer"
                    >
                      <option value="vi">Tiếng Việt</option>
                      <option value="en">English</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="flex items-center gap-2.5 text-sm text-iron-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requireHitlForMutations}
                      onChange={(e) => setRequireHitlForMutations(e.target.checked)}
                      className="rounded border-aged-stone text-forest-moss cursor-pointer"
                    />
                    <span>Hỏi duyệt trước khi sửa/xóa việc cũ</span>
                  </label>

                  <label className="flex items-center gap-2.5 text-sm text-iron-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoExtractBrainDump}
                      onChange={(e) => setAutoExtractBrainDump(e.target.checked)}
                      className="rounded border-aged-stone text-forest-moss cursor-pointer"
                    />
                    <span>Tự tách nhiều việc khi nhập nhanh</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-aged-stone/70">
                  <div>
                    <label htmlFor="overload-input" className="block text-[13px] font-medium text-muted-stone mb-1">
                      Dồn tải/ngày
                    </label>
                    <input
                      id="overload-input"
                      type="number"
                      min={2}
                      max={10}
                      value={overloadThreshold}
                      onChange={(e) => setOverloadThreshold(Number.parseInt(e.target.value || "3", 10))}
                      className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm tabular-nums text-iron-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="stale-input" className="block text-[13px] font-medium text-muted-stone mb-1">
                      Bỏ quên (ngày)
                    </label>
                    <input
                      id="stale-input"
                      type="number"
                      min={1}
                      max={30}
                      value={staleDaysThreshold}
                      onChange={(e) => setStaleDaysThreshold(Number.parseInt(e.target.value || "5", 10))}
                      className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm tabular-nums text-iron-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="morning-time" className="block text-[13px] font-medium text-muted-stone mb-1">
                      Tin sáng
                    </label>
                    <input
                      id="morning-time"
                      type="time"
                      value={morningBriefingTime}
                      onChange={(e) => setMorningBriefingTime(e.target.value)}
                      className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm tabular-nums text-iron-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="evening-time" className="block text-[13px] font-medium text-muted-stone mb-1">
                      Chốt tối
                    </label>
                    <input
                      id="evening-time"
                      type="time"
                      value={eveningWrapupTime}
                      onChange={(e) => setEveningWrapupTime(e.target.value)}
                      className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm tabular-nums text-iron-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="budget-input" className="block text-[13px] font-medium text-muted-stone mb-1">
                      Ngân sách ($)
                    </label>
                    <input
                      id="budget-input"
                      type="number"
                      min={0.5}
                      max={500}
                      step={0.5}
                      value={monthlyBudgetUsd}
                      onChange={(e) => setMonthlyBudgetUsd(Number.parseFloat(e.target.value || "5"))}
                      className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm tabular-nums text-iron-ink"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-aged-stone/70 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="custom-instructions" className="text-sm font-medium text-iron-ink">
                      Hướng dẫn cá nhân hóa cho trợ lý
                    </label>
                    <span className="text-[13px] text-muted-stone tabular-nums">
                      {customInstructions.length} / 2000 ký tự
                    </span>
                  </div>
                  <textarea
                    id="custom-instructions"
                    rows={3}
                    maxLength={2000}
                    value={customInstructions}
                    onChange={(e) => setCustomInstructions(e.target.value)}
                    placeholder="Ví dụ: Xưng hô gọn gàng, ưu tiên việc bảo mật..."
                    className="w-full rounded-xl border border-aged-stone bg-white/85 px-4 py-2.5 text-sm text-iron-ink"
                  />
                </div>

                {/* Collapsible Long-Term Memory Manager for Liod */}
                <div className="pt-4 border-t border-aged-stone">
                  <button
                    type="button"
                    aria-expanded={memoriesExpanded}
                    onClick={() => setMemoriesExpanded((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-3 rounded-xl border border-aged-stone/80 bg-vellum/65 hover:bg-parchment/60 px-4 py-3 text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-sm font-medium text-iron-ink">
                      <Brain className="w-4 h-4 text-forest-ink" aria-hidden="true" />
                      <span>Trí nhớ dài hạn của Liod</span>
                      <span className="text-[12px] text-muted-stone font-normal tabular-nums">
                        ({agentMemoriesQuery.data?.length ?? 0} mục)
                      </span>
                    </span>
                    {memoriesExpanded ? (
                      <ChevronUp className="w-4 h-4 text-muted-stone" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-muted-stone" aria-hidden="true" />
                    )}
                  </button>

                  {memoriesExpanded && (
                    <div className="mt-3 rounded-xl border border-aged-stone bg-white/80 p-4 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <p className="text-[13px] text-muted-stone leading-relaxed">
                          Thông tin về dự án, thói quen và ưu tiên mà Liod tự học qua trò chuyện hoặc bạn thêm thủ công (dùng chung cho Web và Telegram).
                        </p>

                        <button
                          type="button"
                          disabled={consolidateMemoriesMutation.isPending}
                          onClick={() => void handleConsolidateMemories()}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment disabled:opacity-60 px-3 py-1.5 text-[13px] font-medium text-forest-ink transition-colors cursor-pointer shrink-0"
                        >
                          {consolidateMemoriesMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {consolidateMemoriesMutation.isPending
                              ? "Đang củng cố..."
                              : "Củng cố & dọn trí nhớ"}
                          </span>
                        </button>
                      </div>

                      {consolidateMessage && (
                        <div
                          role="status"
                          className="flex items-start gap-2 rounded-xl border border-olive/50 bg-olive-tint px-3.5 py-2 text-sm text-olive-ink"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{consolidateMessage}</span>
                        </div>
                      )}

                      <div
                        role="group"
                        aria-label="Thêm ghi nhớ mới cho Liod"
                        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                      >
                        <label htmlFor="new-memory-content" className="sr-only">
                          Thêm ghi nhớ cho Liod
                        </label>
                        <input
                          id="new-memory-content"
                          type="text"
                          maxLength={500}
                          value={newMemoryContent}
                          onChange={(e) => {
                            setNewMemoryContent(e.target.value);
                            if (memoryActionError) setMemoryActionError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                              e.preventDefault();
                              void handleAddMemory();
                            }
                          }}
                          placeholder="Thêm ghi nhớ cho Liod..."
                          className="flex-1 min-w-0 rounded-xl border border-aged-stone bg-white/95 px-3.5 py-2 text-sm text-iron-ink placeholder:text-muted-stone/80"
                        />

                        <label htmlFor="new-memory-category" className="sr-only">
                          Phân loại ghi nhớ
                        </label>
                        <select
                          id="new-memory-category"
                          value={newMemoryCategory}
                          onChange={(e) =>
                            setNewMemoryCategory(e.target.value as UserMemoryCategory)
                          }
                          className="rounded-xl border border-aged-stone bg-white/95 px-3 py-2 text-sm text-iron-ink cursor-pointer"
                        >
                          {(Object.keys(MEMORY_CATEGORY_META) as UserMemoryCategory[]).map(
                            (cat) => (
                              <option key={cat} value={cat}>
                                {MEMORY_CATEGORY_META[cat].label}
                              </option>
                            )
                          )}
                        </select>

                        <button
                          type="button"
                          disabled={createMemoryMutation.isPending}
                          onClick={() => void handleAddMemory()}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-4 py-2 text-sm font-medium text-sidebar-ink cursor-pointer shrink-0"
                        >
                          {createMemoryMutation.isPending ? (
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Plus className="w-4 h-4" aria-hidden="true" />
                          )}
                          <span>Thêm</span>
                        </button>
                      </div>

                      {(memoryActionError || agentMemoriesQuery.isError) && (
                        <div
                          role="alert"
                          className="flex items-start gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2 text-sm text-crimson-ink"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            {memoryActionError ??
                              (agentMemoriesQuery.error instanceof Error
                                ? agentMemoriesQuery.error.message
                                : "Không tải được danh sách trí nhớ của Liod.")}
                          </span>
                        </div>
                      )}

                      {agentMemoriesQuery.isLoading ? (
                        <p className="text-sm text-muted-stone">Đang tải trí nhớ dài hạn...</p>
                      ) : (agentMemoriesQuery.data?.length ?? 0) === 0 ? (
                        <p className="rounded-xl border border-dashed border-aged-stone bg-vellum/45 p-4 text-center text-sm text-muted-stone">
                          Liod chưa lưu ghi nhớ dài hạn nào. Hãy trò chuyện với Liod hoặc thêm trực tiếp ở trên.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {(agentMemoriesQuery.data ?? []).map((mem) => {
                            const catMeta =
                              MEMORY_CATEGORY_META[mem.category] ?? MEMORY_CATEGORY_META.fact;
                            const isDeleting =
                              deleteMemoryMutation.isPending && deletingMemoryId === mem.id;
                            return (
                              <li
                                key={mem.id}
                                className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 rounded-xl border border-aged-stone/80 bg-vellum/55 px-3.5 py-2.5"
                              >
                                <div className="space-y-1 min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                                    <span
                                      className={`inline-flex rounded-full border px-2 py-0.5 font-medium ${catMeta.badgeClass}`}
                                    >
                                      {catMeta.label}
                                    </span>
                                    <span className="text-muted-stone">
                                      · {MEMORY_SOURCE_LABELS[mem.source] ?? mem.source}
                                    </span>
                                  </div>
                                  <p className="text-sm text-iron-ink leading-snug break-words">
                                    {mem.content}
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  aria-label={`Xóa ghi nhớ ${mem.content}`}
                                  onClick={() => void handleDeleteMemory(mem.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-wax-crimson/45 bg-ivory hover:bg-crimson-tint disabled:opacity-50 px-2.5 py-1 text-[12px] font-medium text-crimson-ink cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Xóa</span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Sub-Tab 3: Kết nối & Công cụ (Telegram Quick Config + tool_integrations) */}
            {activeSubTab === "integrations" && (
              <div className="space-y-6">
                {/* Telegram Quick Config */}
                <section aria-label="Telegram cấu hình nhanh" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-5 h-5 text-slate-ink" aria-hidden="true" />
                      <div>
                        <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                          Telegram (Cấu hình nhanh)
                        </h2>
                        <p className="text-[13px] text-muted-stone">
                          Nhận tóm tắt ngày, cảnh báo quá tải và gửi việc trực tiếp qua bot Telegram.
                        </p>
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 rounded-full border border-aged-stone bg-vellum px-3.5 py-1.5 text-sm font-medium text-iron-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={telegramEnabled}
                        onChange={(e) => setTelegramEnabled(e.target.checked)}
                        className="rounded border-aged-stone text-forest-moss cursor-pointer"
                      />
                      <span>Bật Telegram Bot</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label htmlFor="telegram-bot-token" className="text-sm font-medium text-iron-ink">
                          Bot Token
                        </label>
                        {savedConfig?.has_telegram_bot_token && (
                          <button
                            type="button"
                            onClick={() => {
                              setClearTelegramToken((prev) => !prev);
                              setTelegramTokenInput("");
                            }}
                            className="text-[13px] font-medium text-crimson-ink underline cursor-pointer"
                          >
                            {clearTelegramToken ? "Giữ lại token cũ" : "Xóa token đã lưu"}
                          </button>
                        )}
                      </div>
                      <div className="relative flex items-center">
                        <input
                          id="telegram-bot-token"
                          type={showTelegramToken ? "text" : "password"}
                          disabled={clearTelegramToken}
                          value={telegramTokenInput}
                          onChange={(e) => setTelegramTokenInput(e.target.value)}
                          placeholder={
                            clearTelegramToken
                              ? "Sẽ xóa token khi bấm Lưu cấu hình"
                              : savedConfig?.telegram_bot_token_masked ?? "123456:ABC-DEF..."
                          }
                          className="w-full rounded-xl border border-aged-stone bg-white/85 pl-3.5 pr-10 py-2 text-sm text-iron-ink placeholder:text-muted-stone/80 disabled:bg-parchment/60"
                        />
                        <button
                          type="button"
                          onClick={() => setShowTelegramToken((prev) => !prev)}
                          aria-label={showTelegramToken ? "Ẩn Telegram Bot Token" : "Hiện Telegram Bot Token"}
                          className="absolute right-2.5 p-1 text-muted-stone hover:text-iron-ink cursor-pointer"
                        >
                          {showTelegramToken ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="telegram-chat-id" className="block text-sm font-medium text-iron-ink mb-1.5">
                        Chat ID
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="telegram-chat-id"
                          type="text"
                          value={telegramChatId}
                          onChange={(e) => setTelegramChatId(e.target.value)}
                          placeholder="Ví dụ: 987654321"
                          className="flex-1 rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm tabular-nums text-iron-ink"
                        />
                        <button
                          type="button"
                          disabled={telegramTestMutation.isPending}
                          onClick={() => void handleTestTelegram()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment disabled:opacity-60 px-3.5 py-2 text-sm font-medium text-iron-ink cursor-pointer shrink-0"
                        >
                          <Zap className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
                          <span>
                            {telegramTestMutation.isPending ? "Đang thử..." : "Kiểm tra Telegram"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {telegramTestError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2 text-sm text-crimson-ink"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{telegramTestError}</span>
                    </div>
                  )}

                  {telegramTestResult && (
                    <div
                      role="status"
                      className={`flex items-start gap-2 rounded-xl border px-3.5 py-2 text-sm ${
                        telegramTestResult.ok
                          ? "border-olive/50 bg-olive-tint text-olive-ink"
                          : "border-wax-crimson/45 bg-crimson-tint text-crimson-ink"
                      }`}
                    >
                      {telegramTestResult.ok ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <span className="tabular-nums">
                        {telegramTestResult.message}
                        {telegramTestResult.bot_username
                          ? ` (@${telegramTestResult.bot_username})`
                          : ""}{" "}
                        ({telegramTestResult.latency_ms} ms)
                      </span>
                    </div>
                  )}
                </section>

                {/* Tool & Channel Integrations Manager */}
                <section aria-label="Quản lý công cụ và tích hợp" className="pt-5 border-t border-aged-stone space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Wrench className="w-5 h-5 text-ochre-ink" aria-hidden="true" />
                      <div>
                        <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                          Quản lý công cụ &amp; Tích hợp
                        </h2>
                        <p className="text-[13px] text-muted-stone">
                          Bật/tắt nhanh từng năng lực trợ lý hoặc khai báo tích hợp bổ sung.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowAddToolForm((prev) => !prev);
                        setNewToolError(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3.5 py-2 text-sm font-medium text-iron-ink cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Thêm công cụ</span>
                    </button>
                  </div>

                  {showAddToolForm && (
                    <div className="rounded-xl border border-aged-stone bg-vellum/80 p-4 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <label htmlFor="new-tool-name" className="block text-[13px] font-medium text-iron-ink mb-1">
                            Tên công cụ
                          </label>
                          <input
                            id="new-tool-name"
                            type="text"
                            value={newToolName}
                            onChange={(e) => setNewToolName(e.target.value)}
                            placeholder="Ví dụ: Webhook Notion"
                            className="w-full rounded-xl border border-aged-stone bg-white/90 px-3 py-2 text-sm text-iron-ink"
                          />
                        </div>

                        <div>
                          <label htmlFor="new-tool-category" className="block text-[13px] font-medium text-iron-ink mb-1">
                            Nhóm
                          </label>
                          <select
                            id="new-tool-category"
                            value={newToolCategory}
                            onChange={(e) =>
                              setNewToolCategory(e.target.value as ToolIntegrationCategory)
                            }
                            className="w-full rounded-xl border border-aged-stone bg-white/90 px-3 py-2 text-sm text-iron-ink cursor-pointer"
                          >
                            <option value="tool">Công cụ</option>
                            <option value="channel">Kênh</option>
                            <option value="core">Cốt lõi</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="new-tool-url" className="block text-[13px] font-medium text-iron-ink mb-1">
                            Endpoint URL (tùy chọn)
                          </label>
                          <input
                            id="new-tool-url"
                            type="url"
                            value={newToolUrl}
                            onChange={(e) => setNewToolUrl(e.target.value)}
                            placeholder="https://example.com/hook"
                            className="w-full rounded-xl border border-aged-stone bg-white/90 px-3 py-2 text-sm text-iron-ink"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="new-tool-desc" className="block text-[13px] font-medium text-iron-ink mb-1">
                          Mô tả ngắn
                        </label>
                        <input
                          id="new-tool-desc"
                          type="text"
                          value={newToolDesc}
                          onChange={(e) => setNewToolDesc(e.target.value)}
                          placeholder="Mục đích sử dụng công cụ..."
                          className="w-full rounded-xl border border-aged-stone bg-white/90 px-3 py-2 text-sm text-iron-ink"
                        />
                      </div>

                      {newToolError && (
                        <p role="alert" className="text-[13px] font-medium text-crimson-ink">
                          {newToolError}
                        </p>
                      )}

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAddToolForm(false)}
                          className="rounded-xl border border-aged-stone bg-ivory px-3.5 py-1.5 text-sm font-medium text-iron-ink cursor-pointer"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          onClick={handleAddToolIntegration}
                          className="rounded-xl bg-forest-moss hover:bg-forest-deep px-4 py-1.5 text-sm font-medium text-sidebar-ink cursor-pointer"
                        >
                          Xác nhận thêm
                        </button>
                      </div>
                    </div>
                  )}

                  <ul className="space-y-2.5">
                    {toolIntegrations.map((tool) => {
                      const phaseBadge =
                        TOOL_PHASE_BADGES[tool.phase_status] ?? TOOL_PHASE_BADGES.active;
                      const isCustom = !CORE_TOOL_IDS.has(tool.id);

                      return (
                        <li
                          key={tool.id}
                          className="rounded-xl border border-aged-stone bg-white/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-iron-ink">
                                {tool.name}
                              </span>
                              <span className="rounded-md border border-aged-stone bg-parchment/75 px-2 py-0.5 text-[12px] text-muted-stone">
                                {TOOL_CATEGORY_LABELS[tool.category] ?? tool.category}
                              </span>
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${phaseBadge.cls}`}
                              >
                                {phaseBadge.label}
                              </span>
                            </div>
                            <p className="text-[13px] text-muted-stone">{tool.description}</p>
                            {tool.endpoint_url && isSafeHttpUrl(tool.endpoint_url) && (
                              <p className="text-[12px] text-slate-ink truncate">
                                {tool.endpoint_url}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {isCustom && (
                              <button
                                type="button"
                                aria-label={`Xóa công cụ ${tool.name}`}
                                onClick={() =>
                                  setToolIntegrations((prev) =>
                                    prev.filter((item) => item.id !== tool.id)
                                  )
                                }
                                className="p-1.5 rounded-lg border border-wax-crimson/40 text-crimson-ink hover:bg-crimson-tint cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                            <label className="inline-flex items-center gap-2 text-sm font-medium text-iron-ink cursor-pointer">
                              <input
                                type="checkbox"
                                aria-label={`Bật hoặc tắt ${tool.name}`}
                                checked={tool.enabled}
                                onChange={(e) =>
                                  setToolIntegrations((prev) =>
                                    prev.map((item) =>
                                      item.id === tool.id
                                        ? { ...item, enabled: e.target.checked }
                                        : item
                                    )
                                  )
                                }
                                className="rounded border-aged-stone text-forest-moss cursor-pointer"
                              />
                              <span>{tool.enabled ? "Đang bật" : "Đang tắt"}</span>
                            </label>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>

                {/* Live Two-Way MCP Protocol Section (Contract v2.0) */}
                <section
                  aria-label="Giao thức MCP (2 chiều)"
                  className="pt-5 border-t border-aged-stone space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Plug className="w-5 h-5 text-forest-ink shrink-0" aria-hidden="true" />
                      <div>
                        <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                          Giao thức MCP (2 chiều)
                        </h2>
                        <p className="text-[13px] text-muted-stone">
                          Kết nối trực tiếp công cụ Corbenix với trợ lý lập trình ngoài và máy chủ mở rộng.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Corbenix Outbound MCP Server */}
                  <div className="rounded-xl border border-aged-stone bg-ivory/75 p-4 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-iron-ink">
                            Cổng MCP của Corbenix (Server)
                          </h3>
                          {mcpToolsQuery.data && (
                            <span className="rounded-full border border-slate-ink/35 bg-slate-tint px-2.5 py-0.5 text-[12px] font-medium text-slate-ink tabular-nums">
                              Phiên bản {mcpToolsQuery.data.protocol_version}
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] text-muted-stone tabular-nums">
                          Điểm cuối:{" "}
                          <span className="font-medium text-iron-ink">
                            {mcpToolsQuery.data?.endpoint_path ?? "/api/v1/mcp"}
                          </span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const targetUrl = buildFullMcpUrl(
                            mcpToolsQuery.data?.endpoint_path ?? "/api/v1/mcp"
                          );
                          try {
                            void navigator.clipboard?.writeText(targetUrl);
                          } catch {
                            // Ignore clipboard write failure in restricted contexts
                          }
                          setMcpUrlCopied(true);
                          window.setTimeout(() => setMcpUrlCopied(false), 2500);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3 py-1.5 text-[13px] font-medium text-iron-ink transition-colors cursor-pointer"
                      >
                        {mcpUrlCopied ? (
                          <Check className="w-3.5 h-3.5 text-olive-ink" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-forest-ink" aria-hidden="true" />
                        )}
                        <span>{mcpUrlCopied ? "Đã sao chép URL" : "Sao chép URL"}</span>
                      </button>
                    </div>

                    {mcpToolsQuery.isLoading && (
                      <p className="text-[13px] text-muted-stone">
                        Đang tải danh sách công cụ cổng MCP...
                      </p>
                    )}

                    {mcpToolsQuery.isError && (
                      <p className="text-[13px] text-crimson-ink">
                        Chưa thể đọc danh sách công cụ MCP từ máy chủ cục bộ.
                      </p>
                    )}

                    {mcpToolsQuery.data && mcpToolsQuery.data.tools.length > 0 && (
                      <ul className="divide-y divide-aged-stone/60 border-t border-aged-stone/60 pt-2">
                        {mcpToolsQuery.data.tools.map((mcpTool) => {
                          const permMeta =
                            MCP_PERMISSION_META[mcpTool.permission] ?? MCP_PERMISSION_META.ask;
                          return (
                            <li
                              key={mcpTool.name}
                              className="py-2.5 first:pt-1 last:pb-0 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="text-[13px] font-semibold text-iron-ink">
                                  {mcpTool.name}
                                </p>
                                <p className="text-[12px] text-muted-stone leading-snug">
                                  {mcpTool.description}
                                </p>
                              </div>
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-medium shrink-0 ${permMeta.pillClass}`}
                              >
                                {permMeta.label}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {/* External MCP Servers Registry (mcp_servers.json) */}
                  <div className="rounded-xl border border-aged-stone bg-ivory/75 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Server className="w-4 h-4 text-slate-ink shrink-0" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-iron-ink">
                          Máy chủ MCP bên ngoài (mcp_servers.json)
                        </h3>
                      </div>
                      {mcpServersQuery.data && (
                        <span className="text-[12px] text-muted-stone tabular-nums">
                          {mcpServersQuery.data.servers.length} máy chủ đã khai báo
                        </span>
                      )}
                    </div>

                    {mcpServersQuery.isLoading && (
                      <p className="text-[13px] text-muted-stone">
                        Đang kiểm tra tệp cấu hình máy chủ MCP ngoài...
                      </p>
                    )}

                    {mcpServersQuery.isError && (
                      <p className="text-[13px] text-crimson-ink">
                        Chưa thể đọc danh sách máy chủ MCP bên ngoài.
                      </p>
                    )}

                    {mcpServersQuery.data && mcpServersQuery.data.servers.length === 0 && (
                      <p className="text-[13px] text-muted-stone">
                        Chưa có máy chủ MCP ngoài nào được bật trong cấu hình.
                      </p>
                    )}

                    {mcpServersQuery.data && mcpServersQuery.data.servers.length > 0 && (
                      <ul className="space-y-2.5">
                        {mcpServersQuery.data.servers.map((srv) => {
                          const defaultPerm =
                            MCP_PERMISSION_META[srv.default_permission] ??
                            MCP_PERMISSION_META.ask;
                          const pingResult = mcpPingResults[srv.id];
                          const pingError = mcpPingErrors[srv.id];
                          const isPinging = pingingServerId === srv.id;

                          return (
                            <li
                              key={srv.id}
                              className="rounded-xl border border-aged-stone bg-white/85 px-4 py-3 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-semibold text-iron-ink">
                                      {srv.name}
                                    </span>
                                    <span
                                      className={`rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${
                                        srv.enabled
                                          ? "border-olive/45 bg-olive-tint text-olive-ink"
                                          : "border-aged-stone bg-parchment text-muted-stone"
                                      }`}
                                    >
                                      {srv.enabled ? "Đang bật" : "Đang tắt"}
                                    </span>
                                    <span
                                      className={`rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${defaultPerm.pillClass}`}
                                    >
                                      Mặc định: {defaultPerm.label}
                                    </span>
                                  </div>
                                  <p className="text-[12px] text-slate-ink truncate">
                                    {isSafeHttpUrl(srv.url)
                                      ? srv.url
                                      : "Địa chỉ không hợp lệ (chỉ hỗ trợ HTTP/HTTPS)"}
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  disabled={isPinging}
                                  aria-label={`Kiểm tra máy chủ ${srv.name}`}
                                  onClick={async () => {
                                    setPingingServerId(srv.id);
                                    setMcpPingErrors((prev) => {
                                      const next = { ...prev };
                                      delete next[srv.id];
                                      return next;
                                    });
                                    try {
                                      const res = await pingMcpServerMutation.mutateAsync(srv.id);
                                      setMcpPingResults((prev) => ({
                                        ...prev,
                                        [srv.id]: res,
                                      }));
                                    } catch (err) {
                                      setMcpPingErrors((prev) => ({
                                        ...prev,
                                        [srv.id]:
                                          err instanceof Error
                                            ? err.message
                                            : "Không thể kiểm tra kết nối máy chủ MCP.",
                                      }));
                                    } finally {
                                      setPingingServerId((curr) =>
                                        curr === srv.id ? null : curr
                                      );
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3 py-1.5 text-[13px] font-medium text-iron-ink cursor-pointer disabled:opacity-50"
                                >
                                  {isPinging ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <Zap className="w-3.5 h-3.5 text-forest-ink" aria-hidden="true" />
                                  )}
                                  <span>{isPinging ? "Đang kiểm tra..." : "Kiểm tra"}</span>
                                </button>
                              </div>

                              {pingError && (
                                <p role="alert" className="text-[13px] text-crimson-ink">
                                  {pingError}
                                </p>
                              )}

                              {pingResult && (
                                <div className="rounded-lg border border-aged-stone/70 bg-vellum/80 p-3 space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                    <span
                                      className={`font-medium ${
                                        pingResult.ok ? "text-olive-ink" : "text-crimson-ink"
                                      }`}
                                    >
                                      {pingResult.message}
                                    </span>
                                    <span className="text-muted-stone tabular-nums">
                                      Độ trễ: {pingResult.latency_ms} ms
                                    </span>
                                  </div>

                                  {pingResult.tools.length > 0 && (
                                    <ul className="space-y-1.5 border-t border-aged-stone/50 pt-2">
                                      {pingResult.tools.map((discovered) => {
                                        const discPerm =
                                          MCP_PERMISSION_META[discovered.permission] ??
                                          MCP_PERMISSION_META.ask;
                                        return (
                                          <li
                                            key={discovered.name}
                                            className="flex flex-wrap items-center justify-between gap-2 text-[12px]"
                                          >
                                            <div className="min-w-0 flex-1">
                                              <span className="font-semibold text-iron-ink">
                                                {discovered.name}
                                              </span>
                                              <span className="text-muted-stone">
                                                {" · "}
                                                {discovered.mode === "read"
                                                  ? "Chỉ đọc"
                                                  : "Ghi dữ liệu"}
                                              </span>
                                              {discovered.description && (
                                                <span className="text-muted-stone">
                                                  {" — "}
                                                  {discovered.description}
                                                </span>
                                              )}
                                            </div>
                                            <span
                                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium shrink-0 ${discPerm.pillClass}`}
                                            >
                                              {discPerm.label}
                                            </span>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* Sub-Tab 4: Kiểm tra nhanh (Connection Test + Live Sandbox Prompt) */}
            {activeSubTab === "quick_test" && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                    Kiểm tra kết nối mô hình chính
                  </h2>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={testingSlotKey === "primary"}
                      onClick={() =>
                        void runTestConnection("primary", {
                          provider: primaryProvider,
                          model: primaryModel.trim() || MODEL_PRESETS[primaryProvider][0],
                          base_url: primaryBaseUrl.trim() || null,
                          api_key: primaryKeyInput.trim() || null,
                          slot: "primary",
                        })
                      }
                      className="inline-flex items-center gap-2 rounded-xl border-[1.5px] border-aged-stone bg-vellum hover:bg-parchment disabled:opacity-60 px-4 py-2 text-sm font-medium text-iron-ink cursor-pointer"
                    >
                      <Zap className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
                      <span>
                        {testingSlotKey === "primary" ? "Đang kiểm tra..." : "Kiểm tra kết nối"}
                      </span>
                    </button>
                    <span className="text-[13px] text-muted-stone">
                      Đang chọn: {primaryProvider} / {primaryModel}
                    </span>
                  </div>
                  {renderTestBadge("primary")}
                </div>

                <div className="pt-5 border-t border-aged-stone space-y-3">
                  <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                    Thử nghiệm trợ lý (Sandbox)
                  </h2>
                  <textarea
                    rows={3}
                    maxLength={500}
                    aria-label="Câu hỏi thử nghiệm trợ lý"
                    value={sandboxPrompt}
                    onChange={(e) => setSandboxPrompt(e.target.value)}
                    placeholder="Nhập câu hỏi ngắn để thử phản hồi thực tế của cấu hình đã lưu..."
                    className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 px-4 py-2.5 text-sm text-iron-ink"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] text-muted-stone tabular-nums">
                      {sandboxPrompt.length} / 500 ký tự
                    </span>
                    <button
                      type="button"
                      disabled={sandboxMutation.isPending}
                      onClick={() => void handleRunSandbox()}
                      className="inline-flex items-center gap-2 rounded-xl bg-plum hover:bg-plum-ink disabled:opacity-60 px-4 py-2 text-sm font-medium text-white cursor-pointer"
                    >
                      <Play className="w-4 h-4" aria-hidden="true" />
                      <span>{sandboxMutation.isPending ? "Đang chạy thử..." : "Chạy thử trợ lý"}</span>
                    </button>
                  </div>

                  {sandboxError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{sandboxError}</span>
                    </div>
                  )}

                  {sandboxResult && (
                    <div
                      role="status"
                      className="rounded-xl border border-aged-stone bg-white/85 p-4 space-y-2 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-stone tabular-nums">
                        <span className="font-medium text-olive-ink">
                          {sandboxResult.provider} / {sandboxResult.model}
                        </span>
                        <span>{sandboxResult.latency_ms} ms</span>
                      </div>
                      <p className="whitespace-pre-wrap text-iron-ink leading-relaxed">
                        {sandboxResult.reply_text}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Single Clean Card Footer Bar */}
        <div className="px-6 py-4 border-t border-aged-stone bg-parchment/40 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {saveError && (
              <span role="alert" className="text-sm font-medium text-crimson-ink">
                {saveError}
              </span>
            )}
            {saveNotice && (
              <span role="status" className="inline-flex items-center gap-1.5 text-sm font-medium text-olive-ink">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{saveNotice}</span>
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={updateMutation.isPending || configQuery.isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-5 py-2 text-sm font-medium text-sidebar-ink shadow-codex transition-colors cursor-pointer shrink-0 ml-auto"
          >
            {updateMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{updateMutation.isPending ? "Đang lưu..." : "Lưu cấu hình"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
