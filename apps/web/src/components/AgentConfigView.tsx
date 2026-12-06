import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  Zap,
} from "lucide-react";
import {
  useAgentConfigQuery,
  useSandboxTestAgentMutation,
  useTestAgentConnectionMutation,
  useUpdateAgentConfigMutation,
} from "../api/hooks";
import type {
  AgentConfigResponse,
  AgentLanguage,
  AgentSandboxTestResponse,
  AgentTestConnectionResponse,
  EmbeddingProviderType,
  PrimaryProviderType,
  ResponseStyle,
  SttProviderType,
} from "../types/corbenix";

type ConfigSubTab = "primary" | "backup" | "behavior" | "quick_test";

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
  { id: "primary", label: "Mô hình chính" },
  { id: "backup", label: "Dự phòng" },
  { id: "behavior", label: "Hành vi & Lịch" },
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
  gemini: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
  groq: ["llama-3.3-70b-versatile", "qwen/qwen3-32b"],
  openrouter: ["google/gemini-2.0-flash-001", "anthropic/claude-3.5-sonnet"],
  openai_compatible: ["gpt-4o-mini", "deepseek-chat"],
  stub: ["stub-rules-v1"],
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
  };
}

export function AgentConfigView() {
  const configQuery = useAgentConfigQuery(true);
  const updateMutation = useUpdateAgentConfigMutation();
  const testMutation = useTestAgentConnectionMutation();
  const sandboxMutation = useSandboxTestAgentMutation();

  const [activeSubTab, setActiveSubTab] = useState<ConfigSubTab>("primary");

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
          (embeddingProvider === "gemini" ? "text-embedding-004" : "stub-hash-768"),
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
          {res.message} ({res.latency_ms} ms)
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

      {/* ONE Single Cohesive Cream-Vellum Card with Internal Sub-Tabs */}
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
              Thiết lập mô hình, nguồn dự phòng, hành vi an toàn và chạy thử trợ lý ngay tại đây.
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
            {/* Sub-Tab 1: Mô hình chính + STT & Embedding */}
            {activeSubTab === "primary" && (
              <div className="space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-plum-ink" aria-hidden="true" />
                    <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                      Mô hình ngôn ngữ chính
                    </h2>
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
                </div>

                {/* STT & Semantic Embedding inside Sub-Tab 1 */}
                <div className="pt-5 border-t border-aged-stone space-y-4">
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-5 h-5 text-slate-ink" aria-hidden="true" />
                    <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                      Giọng nói &amp; Tìm kiếm ngữ nghĩa
                    </h2>
                  </div>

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
                          setEmbeddingModel(v === "gemini" ? "text-embedding-004" : "stub-hash-768");
                        }}
                        className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink cursor-pointer"
                      >
                        <option value="gemini">Gemini text-embedding-004</option>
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
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Sub-Tab 2: Dự phòng (Ordered Failover Chain) */}
            {activeSubTab === "backup" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                      Chuỗi nguồn dự phòng tự động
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
                  <p className="rounded-xl border border-dashed border-aged-stone bg-vellum/50 p-6 text-sm text-muted-stone text-center">
                    Chưa có nguồn dự phòng. Bấm &ldquo;Thêm nguồn dự phòng&rdquo; để thiết lập dự phòng tự động.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {backups.map((b, idx) => {
                      const slotKey = `backup-${b.clientKey}`;
                      return (
                        <li
                          key={b.clientKey}
                          className="rounded-xl border border-aged-stone bg-white/80 p-4 space-y-3"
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

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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
            )}

            {/* Sub-Tab 3: Hành vi & Lịch */}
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

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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

                  <label className="flex items-center gap-2.5 text-sm text-iron-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoGenerateFirstStep}
                      onChange={(e) => setAutoGenerateFirstStep(e.target.checked)}
                      className="rounded border-aged-stone text-forest-moss cursor-pointer"
                    />
                    <span>Tự gợi ý bước khởi động 2–5 phút</span>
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
