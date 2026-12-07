import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Locale = "vi" | "en";

export const CORBENIX_LOCALE_KEY = "corbenix_locale";

interface LocaleContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: (viText: string, enText: string) => string;
}

const DEFAULT_LOCALE_CONTEXT: LocaleContextValue = {
  locale: "vi",
  setLocale: () => {},
  toggleLocale: () => {},
  t: (viText: string) => viText,
};

const LocaleContext = createContext<LocaleContextValue>(DEFAULT_LOCALE_CONTEXT);

export function readStoredLocale(): Locale {
  if (typeof window === "undefined") return "vi";
  try {
    return window.localStorage.getItem(CORBENIX_LOCALE_KEY) === "en" ? "en" : "vi";
  } catch {
    return "vi";
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale);

  useEffect(() => {
    try {
      window.localStorage.setItem(CORBENIX_LOCALE_KEY, locale);
    } catch {
      // Ignore storage failures in restricted contexts
    }
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((curr) => (curr === "vi" ? "en" : "vi"));
  }, []);

  const t = useCallback(
    (viText: string, enText: string) => (locale === "en" ? enText : viText),
    [locale]
  );

  const value = useMemo(
    () => ({ locale, setLocale, toggleLocale, t }),
    [locale, setLocale, toggleLocale, t]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

interface LocaleToggleProps {
  variant?: "light" | "sidebar";
  className?: string;
}

/** Compact VI | EN segmented switcher matching Retro-Parchment Codex palette. */
export function LocaleToggle({
  variant = "light",
  className = "",
}: LocaleToggleProps) {
  const { locale, setLocale, t } = useLocale();
  const isSidebar = variant === "sidebar";

  return (
    <div
      role="group"
      aria-label={t("Ngôn ngữ giao diện", "Interface language")}
      className={`inline-flex items-center rounded-full p-0.5 border text-[12px] font-medium ${
        isSidebar
          ? "w-full justify-between border-white/20 bg-forest-deep/65 text-sidebar-ink"
          : "border-aged-stone/75 bg-ivory/85 backdrop-blur-sm text-iron-ink shadow-codex"
      } ${className}`.trim()}
    >
      {(["vi", "en"] as const).map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            aria-pressed={active}
            onClick={() => setLocale(code)}
            className={`${isSidebar ? "flex-1 py-1" : "px-2.5 py-0.5"} rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
              isSidebar ? "focus-visible:ring-ivory" : "focus-visible:ring-forest-moss"
            } ${
              active
                ? isSidebar
                  ? "bg-ivory text-forest-ink font-semibold shadow-sm"
                  : "bg-forest-moss text-sidebar-ink font-semibold"
                : isSidebar
                  ? "text-sidebar-muted hover:text-sidebar-ink"
                  : "text-muted-stone hover:text-iron-ink"
            }`}
          >
            {code.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
