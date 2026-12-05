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
      <main className="max-w-lg w-full mx-auto my-auto codex-card overflow-hidden">
        <div className="relative h-28 border-b border-aged-stone bg-vellum overflow-hidden">
          <img
            src="/corbenic-banner.jpg"
            alt="Minh họa màu nước lâu đài Corbenic bên hồ"
            className="absolute inset-0 w-full h-full object-cover object-right pointer-events-none"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, rgba(250,246,236,0.96) 0%, rgba(250,246,236,0.8) 42%, rgba(250,246,236,0.12) 100%)",
            }}
            aria-hidden="true"
          />
          <div className="relative h-full px-7 flex items-center gap-3.5">
            <img
              src="/logo-corbenix-official.jpg"
              alt="Biểu tượng lâu đài Corbenix"
              className="w-12 h-12 rounded-xl border-[1.5px] border-aged-stone object-cover bg-forest-moss shrink-0 shadow-codex"
            />
            <div>
              <h1 className="font-serif text-[24px] leading-tight font-semibold text-iron-ink tracking-tight">
                Corbenix
              </h1>
              <p className="text-[13px] text-muted-stone">
                Trợ lý cá nhân trung thực · Bảng việc &amp; Điều phối AI
              </p>
            </div>
          </div>
        </div>

        <div className="p-7 space-y-5">
          <p className="text-sm text-muted-stone leading-relaxed">
            Gom gọn mọi ý tưởng đang rối vào bảng việc trực quan, giữ nhịp mỗi ngày và kiểm soát hoàn toàn mọi thao tác của trợ lý AI.
          </p>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-vellum/75 border border-aged-stone px-4 py-2.5 text-sm">
            <span className="font-medium text-muted-stone">Trạng thái hệ thống</span>
            {healthLoading ? (
              <span className="text-muted-stone">Đang kiểm tra...</span>
            ) : apiHealthy ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-olive-ink">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Sẵn sàng hoạt động</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-medium text-crimson-ink">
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
                  className="w-full rounded-xl border-[1.5px] border-aged-stone bg-white/85 pl-10 pr-11 py-2.5 text-sm text-iron-ink placeholder:text-muted-stone/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label={showToken ? "Ẩn mã truy cập" : "Hiện mã truy cập"}
                  className="absolute right-2.5 p-1.5 rounded-lg text-muted-stone hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-moss"
                >
                  {showToken ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="mt-2 text-[13px] text-muted-stone">
                Chỉ lưu tạm trên trình duyệt của bạn để mở dữ liệu cục bộ.
              </p>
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
              {isSubmitting ? "Đang xác thực..." : "Mở bàn làm việc"}
            </button>
          </form>
        </div>
      </main>

      <footer className="text-center text-[13px] text-muted-stone mt-8">
        Corbenix · by Huynh Gia Han
      </footer>
    </div>
  );
}
