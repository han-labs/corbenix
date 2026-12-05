import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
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
  useTestAgentConnectionMutation,
  useUpdateAgentConfigMutation,
} from "../api/hooks";
import type {
  AgentConfigResponse,
  AgentLanguage,
  AgentTestConnectionResponse,
  EmbeddingProviderType,
  PrimaryProviderType,
  ResponseStyle,
  SttProviderType,
} from "../types/corbenix";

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
      setSaveNotice("Đã lưu cấu hình trợ lý AI thành công.");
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
    <div className="space-y-6">
      <header className="codex-card px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink">
            Trợ lý AI
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Tùy chỉnh mô hình chính, chuỗi dự phòng khi hết hạn mức, giọng nói và phong cách đồng hành.
          </p>
        </div>

        <button
          type="submit"
          form="agent-config-form"
          disabled={updateMutation.isPending || configQuery.isLoading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 px-5 py-2.5 text-sm font-medium text-sidebar-ink shadow-codex transition-colors cursor-pointer shrink-0"
        >
          {updateMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{updateMutation.isPending ? "Đang lưu..." : "Lưu cấu hình"}</span>
        </button>
      </header>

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

      {saveError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-4 py-3 text-sm text-crimson-ink"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      )}

      {saveNotice && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-olive/50 bg-olive-tint px-4 py-3 text-sm font-medium text-olive-ink"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{saveNotice}</span>
        </div>
      )}

      {configQuery.isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-56 codex-card" />
          ))}
        </div>
      ) : (
        <form id="agent-config-form" onSubmit={(e) => void handleSave(e)} className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
            {/* Section 1: Primary LLM */}
            <section className="codex-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-plum-ink" aria-hidden="true" />
                  <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                    1. Mô hình chính
                  </h2>
                </div>
                {savedConfig?.has_primary_api_key && !clearPrimaryKey && (
                  <span className="rounded-full border border-olive/50 bg-olive-tint px-2.5 py-0.5 text-[13px] font-medium text-olive-ink">
                    Đã lưu khóa API
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
                    placeholder="VD: gemini-2.5-flash"
                    className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-2 text-sm text-iron-ink"
                  />
                </div>
              </div>

              {/* Quick Model Presets */}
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

              {(primaryProvider === "openai_compatible" || primaryBaseUrl.trim() !== "") && (
                <div>
                  <label htmlFor="primary-base-url" className="block text-sm font-medium text-iron-ink mb-1.5">
                    Base URL (cho OpenAI-Compatible)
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

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="primary-api-key" className="text-sm font-medium text-iron-ink">
                    API Key (được mã hóa khi lưu)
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

              <div className="flex items-center justify-between gap-3 pt-1">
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
                  className="inline-flex items-center gap-2 rounded-xl border-[1.5px] border-aged-stone bg-vellum hover:bg-parchment disabled:opacity-60 px-3.5 py-2 text-sm font-medium text-iron-ink cursor-pointer"
                >
                  <Zap className="w-4 h-4 text-ochre-ink" aria-hidden="true" />
                  <span>
                    {testingSlotKey === "primary" ? "Đang kiểm tra..." : "Kiểm tra kết nối"}
                  </span>
                </button>
              </div>
              {renderTestBadge("primary")}
            </section>

            {/* Section 2: Backup / Failover Providers */}
            <section className="codex-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                    2. Chuỗi dự phòng tự động
                  </h2>
                  <p className="text-[13px] text-muted-stone mt-0.5">
                    Tự động chuyển sang nguồn kế tiếp nếu mô hình chính lỗi hoặc hết hạn mức.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addBackupProvider}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3 py-1.5 text-sm font-medium text-iron-ink cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Thêm nguồn dự phòng</span>
                </button>
              </div>

              {backups.length === 0 ? (
                <p className="rounded-xl border border-dashed border-aged-stone bg-vellum/50 p-5 text-sm text-muted-stone text-center">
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
                          <div className="flex items-center gap-2">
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

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                            className="rounded-xl border border-aged-stone bg-ivory px-3 py-1.5 text-sm text-iron-ink cursor-pointer"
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
                            className="rounded-xl border border-aged-stone bg-ivory px-3 py-1.5 text-sm text-iron-ink"
                          />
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
                            className="w-full rounded-xl border border-aged-stone bg-ivory px-3 py-1.5 text-sm text-iron-ink"
                          />
                        )}

                        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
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
                            className="flex-1 rounded-xl border border-aged-stone bg-ivory px-3 py-1.5 text-sm text-iron-ink"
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
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-aged-stone bg-vellum hover:bg-parchment px-3 py-1.5 text-sm font-medium text-iron-ink cursor-pointer shrink-0"
                          >
                            <Zap className="w-3.5 h-3.5 text-ochre-ink" aria-hidden="true" />
                            <span>
                              {testingSlotKey === slotKey ? "Đang thử..." : "Kiểm tra"}
                            </span>
                          </button>
                        </div>

                        {renderTestBadge(slotKey)}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Section 3: Voice & Semantic Embedding */}
            <section className="codex-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Volume2 className="w-5 h-5 text-slate-ink" aria-hidden="true" />
                <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                  3. Giọng nói &amp; Tìm kiếm ngữ nghĩa
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="stt-api-key" className="text-sm font-medium text-iron-ink">
                    API Key Groq (cho Whisper)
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
                      {clearSttKey ? "Giữ lại khóa cũ" : "Xóa khóa STT"}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-aged-stone/70">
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
            </section>

            {/* Section 4: Behavior, Safety & Schedule */}
            <section className="codex-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-olive-ink" aria-hidden="true" />
                <h2 className="font-serif text-[18px] font-semibold text-iron-ink">
                  4. Hành vi, An toàn &amp; Nhịp làm việc
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                    className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-1.5 text-sm tabular-nums text-iron-ink"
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
                    className="w-full rounded-xl border border-aged-stone bg-white/85 px-3 py-1.5 text-sm tabular-nums text-iron-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
                    <option value="concise">Siêu gọn (đọc trong 3–5 giây)</option>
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

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-2.5 text-sm text-iron-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireHitlForMutations}
                    onChange={(e) => setRequireHitlForMutations(e.target.checked)}
                    className="rounded border-aged-stone text-forest-moss cursor-pointer"
                  />
                  <span>Hỏi duyệt trước khi AI sửa hoặc xóa việc cũ</span>
                </label>

                <label className="flex items-center gap-2.5 text-sm text-iron-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoExtractBrainDump}
                    onChange={(e) => setAutoExtractBrainDump(e.target.checked)}
                    className="rounded border-aged-stone text-forest-moss cursor-pointer"
                  />
                  <span>Tự động tách nhiều việc khi xả text vào bảng</span>
                </label>

                <label className="flex items-center gap-2.5 text-sm text-iron-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoGenerateFirstStep}
                    onChange={(e) => setAutoGenerateFirstStep(e.target.checked)}
                    className="rounded border-aged-stone text-forest-moss cursor-pointer"
                  />
                  <span>Tự gợi ý bước đầu 2–5 phút cho việc ưu tiên</span>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-aged-stone/70">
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
                    className="w-full rounded-xl border border-aged-stone bg-white/85 px-2.5 py-1.5 text-sm tabular-nums text-iron-ink"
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
                    className="w-full rounded-xl border border-aged-stone bg-white/85 px-2.5 py-1.5 text-sm tabular-nums text-iron-ink"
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
                    className="w-full rounded-xl border border-aged-stone bg-white/85 px-2.5 py-1.5 text-sm tabular-nums text-iron-ink"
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
                    className="w-full rounded-xl border border-aged-stone bg-white/85 px-2.5 py-1.5 text-sm tabular-nums text-iron-ink"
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
                    className="w-full rounded-xl border border-aged-stone bg-white/85 px-2.5 py-1.5 text-sm tabular-nums text-iron-ink"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* Custom Persona Instructions */}
          <section className="codex-card p-5 sm:p-6 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="custom-instructions" className="font-serif text-[18px] font-semibold text-iron-ink">
                Hướng dẫn cá nhân hóa cho trợ lý
              </label>
              <span className="text-[13px] text-muted-stone tabular-nums">
                {customInstructions.length} / 2000 ký tự
              </span>
            </div>
            <p className="text-[13px] text-muted-stone">
              Ghi chú cách xưng hô, ưu tiên cá nhân hoặc ngữ cảnh công việc dài hạn để trợ lý bám sát mỗi khi phản hồi.
            </p>
            <textarea
              id="custom-instructions"
              rows={3}
              maxLength={2000}
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="Ví dụ: Luôn xưng hô thân thiện gọn gàng; ưu tiên các đầu việc bảo mật hệ thống trước..."
              className="w-full rounded-xl border border-aged-stone bg-white/85 px-4 py-2.5 text-sm text-iron-ink"
            />
          </section>
        </form>
      )}
    </div>
  );
}
