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
      setLocalError("Please enter your local CORBENIX_API_TOKEN to unlock the ledger.");
      return;
    }
    setLocalError(null);
    await onSubmitToken(trimmed);
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-vellum text-iron-ink px-4 py-8">
      <main className="max-w-md w-full mx-auto my-auto bg-ivory border border-aged-stone rounded-xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-4 mb-6">
          <img
            src="/logo-corbenix-official.jpg"
            alt="Corbenix official castle crest logo"
            className="w-16 h-16 rounded-lg border border-aged-stone object-cover bg-castle-slate shrink-0"
          />
          <div>
            <h1 className="font-serif text-2xl font-semibold text-iron-ink tracking-tight">
              Corbenix
            </h1>
            <p className="text-xs text-muted-stone">
              Honest Chief of Staff · Local Control Tower
            </p>
          </div>
        </div>

        <div className="mb-5 flex items-center justify-between gap-2 rounded-lg bg-parchment border border-aged-stone px-3 py-2 text-xs">
          <span className="font-medium text-muted-stone">API Health</span>
          {healthLoading ? (
            <span className="font-mono text-muted-stone">Checking...</span>
          ) : apiHealthy ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-verdigris">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>
                Online (v{health.version}, pgvector {health.pgvector ? "ready" : "missing"})
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-medium text-wax-crimson">
              <WifiOff className="w-4 h-4" aria-hidden="true" />
              <span>API unreachable or degraded</span>
            </span>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="corbenix-token-input"
              className="block text-sm font-medium text-iron-ink mb-1.5"
            >
              Bearer API Token
            </label>
            <div className="relative flex items-center">
              <KeyRound
                className="w-4 h-4 text-muted-stone absolute left-3 pointer-events-none"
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
                placeholder="Enter CORBENIX_API_TOKEN"
                autoComplete="current-password"
                className="w-full rounded-lg border border-aged-stone bg-ivory pl-9 pr-10 py-2.5 text-sm font-mono text-iron-ink placeholder:text-muted-stone/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                aria-label={showToken ? "Hide API token" : "Show API token"}
                className="absolute right-2.5 p-1 rounded text-muted-stone hover:text-iron-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate"
              >
                {showToken ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-muted-stone">
              Validated locally against <code className="font-mono">/api/v1/dashboard</code>.
            </p>
          </div>

          {combinedError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-wax-crimson/40 bg-crimson-tint px-3 py-2.5 text-xs text-wax-crimson"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="break-words">{combinedError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-castle-slate px-4 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-heraldic-teal disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-castle-slate focus-visible:ring-offset-2 focus-visible:ring-offset-ivory"
          >
            {isSubmitting ? "Verifying token..." : "Unlock Illuminated Ledger"}
          </button>
        </form>
      </main>

      <footer className="max-w-md w-full mx-auto pt-6 text-center text-xs text-muted-stone font-mono">
        Corbenix · by Huynh Gia Han
      </footer>
    </div>
  );
}
