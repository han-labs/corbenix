import { useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, KeyRound, ShieldCheck, WifiOff } from "lucide-react";
import { LocaleToggle, useLocale } from "../i18n/LocaleContext";
import type { HealthResponse } from "../types/corbenix";

interface AuthGateProps {
  initialToken?: string;
  health?: HealthResponse;
  healthLoading: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmitToken: (token: string) => Promise<void>;
}

export function AuthGate({
  initialToken = "",
  health,
  healthLoading,
  isSubmitting,
  errorMessage,
  onSubmitToken,
}: AuthGateProps) {
  const { t } = useLocale();
  const [token, setToken] = useState(initialToken);
  const [showToken, setShowToken] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const combinedError = localError ?? errorMessage;
  const apiHealthy = health?.status === "ok";

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setLocalError(
        t(
          "Vui lòng nhập mã truy cập cục bộ để mở bàn làm việc.",
          "Please enter your local access token to unlock the workspace."
        )
      );
      return;
    }
    setLocalError(null);
    await onSubmitToken(trimmed);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden flex flex-col justify-between bg-vellum text-iron-ink px-4 sm:px-8 py-6 sm:py-8">
      <img
        src="/corbenic-login-bg.jpg"
        alt=""
        aria-hidden="true"
        className="fixed inset-0 w-full h-full object-cover object-left-bottom md:object-center pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none bg-[#EFE6D2]/[0.24]"
      />

      <div className="relative z-10 w-full flex justify-end">
        <LocaleToggle variant="light" />
      </div>

      <main className="relative z-10 w-full max-w-[430px] mx-auto my-auto codex-card bg-ivory/[0.94] backdrop-blur-[6px] border-[1.5px] border-aged-stone shadow-xl overflow-hidden">
        <div className="px-6 pt-5 pb-4 border-b border-aged-stone/75 bg-vellum/45 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/corbenix-castle-mark.png"
              alt={t("Biểu tượng lâu đài Corbenix", "Corbenix Castle emblem")}
              className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-forest-deep/25 shadow-sm object-cover"
            />
            <div className="min-w-0">
              <h1 className="font-serif text-[22px] leading-tight font-semibold tracking-tight text-iron-ink">
                Corbenix
              </h1>
              <p className="font-sans text-[12.5px] font-normal text-muted-stone whitespace-nowrap">
                Personal Work Sanctuary
              </p>
            </div>
          </div>

          {healthLoading ? (
            <span className="inline-flex items-center rounded-full border border-aged-stone bg-vellum px-2.5 py-1 text-[12px] font-medium text-muted-stone shrink-0">
              {t("Đang kiểm tra...", "Checking...")}
            </span>
          ) : apiHealthy ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-olive/35 bg-olive-tint/85 px-2.5 py-1 text-[12px] font-medium text-olive-ink shrink-0">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t("Sẵn sàng", "Ready")}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-wax-crimson/45 bg-crimson-tint px-2.5 py-1 text-[12px] font-medium text-crimson-ink shrink-0">
              <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t("Chưa kết nối", "Offline")}</span>
            </span>
          )}
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          <p className="font-sans text-[16px] leading-snug font-medium text-iron-ink">
            {t("Chào mừng bạn trở lại.", "Welcome back.")}
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="corbenix-token-input"
                className="block font-sans text-[12.5px] font-medium text-muted-stone mb-2"
              >
                {t("Mã truy cập", "Access token")}
              </label>
              <div className="relative flex items-center">
                <KeyRound
                  className="w-4 h-4 text-muted-stone absolute left-3.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="corbenix-token-input"
                  type={showToken ? "text" : "password"}
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value);
                    if (localError) setLocalError(null);
                  }}
                  placeholder={t("Nhập mã truy cập...", "Enter access token...")}
                  autoComplete="current-password"
                  className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/95 pl-10 pr-11 py-2.5 text-sm text-iron-ink placeholder:text-muted-stone/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label={
                    showToken
                      ? t("Ẩn mã truy cập", "Hide access token")
                      : t("Hiện mã truy cập", "Show access token")
                  }
                  className="absolute right-2.5 p-1.5 rounded-lg text-muted-stone hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                >
                  {showToken ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {combinedError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-wax-crimson/45 bg-crimson-tint px-3.5 py-2.5 text-sm text-crimson-ink"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{combinedError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-xl bg-forest-moss hover:bg-forest-deep disabled:opacity-60 text-sidebar-ink font-medium text-sm py-2.5 px-4 transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-forest-moss"
            >
              {isSubmitting
                ? t("Đang xác thực...", "Signing in...")
                : t("Đăng nhập", "Sign in")}
            </button>
          </form>
        </div>
      </main>

      <div className="relative z-10 w-full flex justify-center mt-6">
        <footer className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 rounded-full border border-aged-stone/70 bg-ivory/85 backdrop-blur-sm px-4 py-1.5 text-[13px] text-iron-ink/90 shadow-codex text-center">
          <span>
            <strong className="font-semibold text-iron-ink">Corbenix</strong> by Huynh Gia Han · © 2026 ·
          </span>
          <a
            href="https://han-labs.github.io"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-forest-ink underline decoration-forest-moss/45 underline-offset-2 hover:text-forest-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss rounded"
          >
            han-labs.github.io ↗
          </a>
        </footer>
      </div>
    </div>
  );
}
