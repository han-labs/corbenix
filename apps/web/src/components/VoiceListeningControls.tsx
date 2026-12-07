import { Mic, Square } from "lucide-react";
import { useLocale } from "../i18n/LocaleContext";

/** Animated 3-bar equalizer wave matching Retro-Parchment Codex typography scale. */
export function VoiceEqualizerBars({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center gap-[2.5px] h-4 ${className}`.trim()}
    >
      <span className="voice-wave-bar voice-wave-bar-1" />
      <span className="voice-wave-bar voice-wave-bar-2" />
      <span className="voice-wave-bar voice-wave-bar-3" />
    </span>
  );
}

interface VoiceListeningBannerProps {
  isListening: boolean;
  interimTranscript: string;
  onStop: () => void;
}

/** Smooth compact live listening bar displaying real-time interim dictation and a 1-click stop action. */
export function VoiceListeningBanner({
  isListening,
  interimTranscript,
  onStop,
}: VoiceListeningBannerProps) {
  const { t } = useLocale();
  if (!isListening) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-between gap-2 rounded-xl border border-wax-crimson/45 bg-crimson-tint/85 px-3 py-2 text-[13px] text-crimson-ink transition-opacity duration-200"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-wax-crimson opacity-75 animate-ping" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-wax-crimson" />
        </span>

        <VoiceEqualizerBars className="text-wax-crimson shrink-0" />

        <span className="font-medium shrink-0">{t("Đang lắng nghe...", "Listening...")}</span>

        {interimTranscript && (
          <span className="italic text-iron-ink/85 truncate">{interimTranscript}</span>
        )}
      </div>

      <button
        type="button"
        onClick={onStop}
        aria-label={t("Dừng thu âm", "Stop recording")}
        className="inline-flex items-center gap-1 rounded-lg border border-wax-crimson/45 bg-ivory hover:bg-white px-2 py-0.5 text-[12px] font-medium text-crimson-ink transition-colors cursor-pointer shrink-0"
      >
        <Square className="w-3 h-3 fill-current" aria-hidden="true" />
        <span>{t("Dừng", "Stop")}</span>
      </button>
    </div>
  );
}

interface VoiceMicButtonProps {
  isListening: boolean;
  onToggle: () => void;
  ariaLabel?: string;
  idleIconClassName?: string;
  compact?: boolean;
  className?: string;
}

/** Shared expressive voice trigger with outer ping halo + active 3-bar equalizer wave. */
export function VoiceMicButton({
  isListening,
  onToggle,
  ariaLabel,
  idleIconClassName = "text-forest-ink",
  compact = true,
  className = "",
}: VoiceMicButtonProps) {
  const { t } = useLocale();
  return (
    <span className="relative inline-flex shrink-0">
      {isListening && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 rounded-xl bg-wax-crimson/30 animate-ping"
        />
      )}
      <button
        type="button"
        aria-pressed={isListening}
        aria-label={ariaLabel}
        title={
          isListening
            ? t("Đang lắng nghe — bấm để dừng", "Listening — click to stop")
            : t("Nhập bằng giọng nói", "Voice input")
        }
        onClick={onToggle}
        className={`relative inline-flex items-center justify-center gap-1.5 rounded-xl border transition-colors cursor-pointer ${
          compact ? "p-2.5 min-w-[42px] h-[42px]" : "px-3.5 py-2.5 text-sm font-medium"
        } ${
          isListening
            ? "border-wax-crimson bg-crimson-tint text-crimson-ink shadow-sm"
            : "border-aged-stone bg-vellum hover:bg-parchment text-iron-ink"
        } ${className}`.trim()}
      >
        {isListening ? (
          <VoiceEqualizerBars className="text-wax-crimson" />
        ) : (
          <Mic className={`w-4 h-4 ${idleIconClassName}`} aria-hidden="true" />
        )}
        {!compact && (
          <span>{isListening ? t("Đang nghe...", "Listening...") : t("Giọng nói", "Voice")}</span>
        )}
      </button>
    </span>
  );
}
