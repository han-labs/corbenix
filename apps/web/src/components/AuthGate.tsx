import { useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, KeyRound, ShieldCheck, WifiOff } from "lucide-react";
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
  const [token, setToken] = useState(initialToken);
  const [showToken, setShowToken] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const combinedError = localError ?? errorMessage;
  const apiHealthy = health?.status === "ok";

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setLocalError("Vui lòng nhập mã truy cập cục bộ để mở bàn làm việc.");
      return;
    }
    setLocalError(null);
    await onSubmitToken(trimmed);
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-vellum text-iron-ink px-4 py-10">
      <main className="max-w-lg w-full mx-auto my-auto ivory-card overflow-hidden shadow-manuscript">
        <div className="h-1.5 bg-castle-slate border-b border-antique-gold/60" />
        <div className="p-7 sm:p-9">
          <div className="flex items-center gap-4 mb-5">
            <img
              src="/logo-corbenix-official.jpg"
              alt="Biểu tượng lâu đài Corbenix"
              className="w-16 h-16 rounded-xl border-2 border-antique-gold/70 object-cover bg-castle-slate shrink-0"
            />
            <div>
              <h1 className="font-serif text-[28px] leading-tight font-semibold text-iron-ink tracking-tight">
                Corbenix
              </h1>
              <p className="mt-1 text-sm text-muted-stone">
                Trợ lý cá nhân trung thực — gom gọn đầu việc, chọn 3 việc quan trọng nhất hôm nay.
              </p>
            </div>
          </div>

          <div className="mb-6 flex items-center justify-between gap-3 rounded-lg bg-parchment/75 border border-aged-stone px-4 py-2.5 text-sm">
            <span className="font-medium text-muted-stone">Trạng thái hệ thống</span>
            {healthLoading ? (
              <span className="text-muted-stone">Đang kiểm tra...</span>
            ) : apiHealthy ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-verdigris">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Sẵn sàng hoạt động</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-medium text-wax-crimson">
                <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Chưa kết nối được máy chủ</span>
              </span>
            )}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="corbenix-token-input"
                className="block text-sm font-medium text-iron-ink mb-2"
              >
                Mã truy cập cục bộ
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
                  placeholder="Nhập mã truy cập..."
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-aged-stone bg-ivory pl-10 pr-11 py-2.5 text-base font-mono text-iron-ink placeholder:font-sans placeholder:text-muted-stone/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label={showToken ? "Ẩn mã truy cập" : "Hiện mã truy cập"}
                  className="absolute right-2.5 p-1.5 rounded text-muted-stone hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
                >
                  {showToken ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="mt-2 text-sm text-muted-stone">
                Chỉ lưu tạm trên trình duyệt của bạn để mở dữ liệu cục bộ.
              </p>
            </div>

            {combinedError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-wax-crimson/35 bg-crimson-tint px-3.5 py-2.5 text-sm text-wax-crimson"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{combinedError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-castle-slate hover:bg-castle-deep disabled:opacity-60 text-sidebar-ink border border-antique-gold/50 font-medium text-base py-2.5 px-4 transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-castle-slate"
            >
              {isSubmitting ? "Đang xác thực..." : "Mở bàn làm việc"}
            </button>
          </form>
        </div>
      </main>

      <footer className="text-center text-sm text-muted-stone mt-8">
        Corbenix · by Huynh Gia Han
      </footer>
    </div>
  );
}
