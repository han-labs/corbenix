import { useState } from "react";
import {
  BarChart3,
  Bot,
  Kanban,
  LogOut,
  Menu,
  Newspaper,
  Radio,
  X,
} from "lucide-react";
import { LocaleToggle, useLocale } from "../i18n/LocaleContext";
import type { AppView } from "../types/corbenix";

interface SidebarProps {
  activeView: AppView;
  pendingApprovalsCount: number;
  onSelectView: (view: AppView) => void;
  onLockSession: () => void;
}

interface NavItemConfig {
  id: AppView;
  viLabel: string;
  enLabel: string;
  icon: typeof Kanban;
}

const NAV_ITEMS: readonly NavItemConfig[] = [
  { id: "board", viLabel: "Bảng việc", enLabel: "Board", icon: Kanban },
  { id: "agent_config", viLabel: "AI Agent", enLabel: "AI Agent", icon: Bot },
  { id: "digest", viLabel: "Bảng tin", enLabel: "Digest", icon: Newspaper },
  { id: "agent_station", viLabel: "Trạm Agent", enLabel: "Agent Station", icon: Radio },
  { id: "monitor", viLabel: "Giám sát", enLabel: "Monitor", icon: BarChart3 },
] as const;

export function Sidebar({
  activeView,
  pendingApprovalsCount,
  onSelectView,
  onLockSession,
}: SidebarProps) {
  const { locale, t } = useLocale();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavigate = (view: AppView) => {
    onSelectView(view);
    setMobileOpen(false);
  };

  const navBody = (
    <div className="flex flex-col h-full bg-forest-moss text-sidebar-ink border-r border-aged-stone/40">
      {/* Top Corbenic Castle Crest Plaque */}
      <div className="px-3.5 pt-5 pb-4">
        <div className="rounded-[14px] border-[1.5px] border-aged-stone bg-ivory px-2.5 py-2.5 flex items-center gap-2.5 shadow-codex">
          <img
            src="/corbenix-castle-mark.png"
            alt={t("Huy hiệu lâu đài Corbenix", "Corbenix Castle emblem")}
            className="w-9 h-9 rounded-lg overflow-hidden shrink-0 object-cover"
          />
          <div className="min-w-0 flex-1 flex flex-col justify-center">
            <div className="font-serif text-[20px] leading-none font-semibold text-forest-ink tracking-tight">
              Corbenix
            </div>
            <div className="mt-1 text-[10.5px] leading-none whitespace-nowrap tracking-[-0.015em] text-muted-stone">
              Personal Work Sanctuary
            </div>
          </div>
        </div>
      </div>

      {/* Exact 5 Navigation Tabs in PO Order */}
      <nav
        aria-label={t("Điều hướng chính", "Main navigation")}
        className="flex-1 px-3 py-2 space-y-1.5 overflow-y-auto"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          const label = locale === "en" ? item.enLabel : item.viLabel;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ivory ${
                isActive
                  ? "bg-ivory text-forest-ink font-semibold border border-aged-stone shadow-codex"
                  : "text-sidebar-ink hover:bg-forest-deep/75 font-medium border border-transparent"
              }`}
            >
              <span className="inline-flex items-center gap-3">
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isActive ? "text-forest-ink" : "text-sidebar-muted"
                  }`}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </span>

              {item.id === "board" && pendingApprovalsCount > 0 && (
                <span
                  aria-label={t(
                    `${pendingApprovalsCount} đề xuất đang chờ duyệt`,
                    `${pendingApprovalsCount} pending approvals`
                  )}
                  className="inline-flex items-center justify-center rounded-full border border-ochre/65 bg-ochre-tint px-2 py-0.5 text-[13px] font-semibold text-ochre-ink tabular-nums"
                >
                  {pendingApprovalsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Crisp Minimal Footer (segmented VI/EN toggle + Sign out + minimal copyright) */}
      <div className="p-4 space-y-2.5 border-t border-white/15 bg-forest-deep/35">
        <LocaleToggle variant="sidebar" />

        <button
          type="button"
          onClick={onLockSession}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-forest-deep/80 hover:bg-forest-deep px-3 py-2 text-sm font-medium text-sidebar-ink transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ivory"
        >
          <LogOut className="w-4 h-4 text-sidebar-muted" aria-hidden="true" />
          <span>{t("Đăng xuất", "Sign out")}</span>
        </button>

        <p className="text-center text-[12px] text-sidebar-muted">
          © 2026 Corbenix · Huynh Gia Han
        </p>
      </div>
    </div>
  );

  return (
    <>
      <div className="lg:hidden sticky top-0 z-30 bg-forest-moss text-sidebar-ink border-b border-aged-stone/40 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/corbenix-castle-mark.png"
            alt={t("Huy hiệu lâu đài Corbenix", "Corbenix Castle emblem")}
            className="w-8 h-8 rounded-lg overflow-hidden shrink-0 object-cover"
          />
          <span className="font-serif text-lg font-semibold truncate">Corbenix</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={
            mobileOpen
              ? t("Đóng danh mục", "Close menu")
              : t("Mở danh mục", "Open menu")
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 px-3 py-1.5 text-sm font-medium text-sidebar-ink hover:bg-forest-deep cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ivory"
        >
          {mobileOpen ? (
            <X className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Menu className="w-4 h-4" aria-hidden="true" />
          )}
          <span>Menu</span>
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-iron-ink/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[248px] max-w-[85vw] h-full">
            {navBody}
          </aside>
        </div>
      )}

      <aside className="hidden lg:block w-[236px] shrink-0 sticky top-0 h-screen">
        {navBody}
      </aside>
    </>
  );
}
