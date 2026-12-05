import { ShieldCheck } from "lucide-react";

export function App() {
  return (
    <div className="min-h-screen flex flex-col justify-between bg-vellum text-iron-ink px-4 py-8">
      <main className="max-w-3xl w-full mx-auto bg-ivory border border-aged-stone rounded-xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <img
            src="/logo-corbenix-official.jpg"
            alt="Corbenix official castle crest logo"
            className="w-24 h-24 rounded-lg border border-aged-stone object-cover bg-castle-slate shrink-0"
          />
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-verdigris-tint text-verdigris text-xs font-medium border border-aged-stone">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Phase 1 Foundation Ready</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-iron-ink">
              Corbenix Control Tower
            </h1>
            <p className="text-sm text-muted-stone leading-relaxed">
              Illuminated Ledger PWA bootstrap shell. Full 4-zone workspace and Telemetry dashboard
              arrive in Wave 1 (T-005).
            </p>
          </div>
        </div>
      </main>

      <footer className="max-w-3xl w-full mx-auto pt-6 text-center text-xs text-muted-stone font-mono">
        Corbenix · by Huynh Gia Han
      </footer>
    </div>
  );
}

export default App;
