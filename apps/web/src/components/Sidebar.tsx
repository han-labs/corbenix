import { useState } from "react";
import {
  BarChart3,
  Bot,
  CalendarCheck2,
  ListTodo,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import type { AppView } from "../types/corbenix";

interface SidebarProps {
  activeView: AppView;
  pendingApprovalsCount: number;
  activeAgentSessionsCount: number;
  onSelectView: (view: AppView) => void;
  onLockSession: () => void;
}

interface NavItemConfig {
  id: AppView;
  label: string;
  icon: typeof CalendarCheck2;
}

const NAV_ITEMS: readonly NavItemConfig[] = [
  { id: "today", label: "Hôm nay", icon: CalendarCheck2 },
  { id: "all_tasks", label: "Tất cả việc", icon: ListTodo },
  { id: "approvals", label: "Chờ duyệt", icon: ShieldCheck },
  { id: "agents", label: "Trạm tác tử", icon: Bot },
  { id: "stats", label: "Thống kê", icon: BarChart3 },
] as const;

export function Sidebar({
  activeView,
  pendingApprovalsCount,
  activeAgentSessionsCount,
  onSelectView,
  onLockSession,
}: SidebarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavigate = (view: AppView) => {
    onSelectView(view);
    setMobileOpen(false);
  };

  const navBody = (
    <div className="flex flex-col h-full bg-castle-slate text-sidebar-ink border-r border-antique-gold/30">
      <div className="px-5 py-6 border-b border-white/10">
        <div className="flex items-center gap-3">
          <img
            src="/logo-corbenix-official.jpg"
            alt="Biểu tượng lâu đài Corbenix"
            className="w-11 h-11 rounded-lg border border-antique-gold/70 object-cover bg-castle-deep shrink-0"
          />
          <div className="min-w-0">
            <div className="font-serif text-xl font-semibold tracking-tight text-sidebar-ink">
              Corbenix
            </div>
            <div className="text-sm text-sidebar-muted truncate">
              Bàn làm việc cá nhân
            </div>
          </div>
        </div>
      </div>

      <nav aria-label="Điều hướng chính" className="flex-1 py-4 px-3 space-y-1.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`w-full flex items-center justify-between gap-2.5 rounded-r-lg rounded-l-sm px-3.5 py-2.5 text-[15px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-gold ${
                isActive
                  ? "bg-castle-deep text-sidebar-gold border-l-4 border-antique-gold font-semibold"
                  : "text-sidebar-ink hover:bg-castle-deep/65 border-l-4 border-transparent font-medium"
              }`}
            >
              <span className="inline-flex items-center gap-3">
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isActive ? "text-sidebar-gold" : "text-sidebar-muted"
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>

              {item.id === "approvals" && pendingApprovalsCount > 0 && (
                <span className="inline-flex items-center justify-center rounded-full border border-antique-gold bg-antique-gold/20 px-2 py-0.5 text-xs font-mono font-semibold text-sidebar-gold tabular-nums">
                  {pendingApprovalsCount}
                </span>
              )}

              {item.id === "agents" && activeAgentSessionsCount > 0 && (
                <span className="inline-flex items-center justify-center rounded-full border border-verdigris bg-verdigris/25 px-2 py-0.5 text-xs font-mono font-semibold text-sidebar-ink tabular-nums">
                  {activeAgentSessionsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3 bg-castle-deep/50">
        <button
          type="button"
          onClick={onLockSession}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-castle-slate hover:bg-castle-deep px-3 py-2 text-sm font-medium text-sidebar-ink transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-gold"
        >
          <LogOut className="w-4 h-4 text-sidebar-muted" aria-hidden="true" />
          <span>Khóa phiên</span>
        </button>

        <p className="text-center text-sm text-sidebar-muted">
          Corbenix · by Huynh Gia Han
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile / tablet compact top bar */}
      <div className="lg:hidden sticky top-0 z-30 bg-castle-slate text-sidebar-ink border-b border-antique-gold/30 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/logo-corbenix-official.jpg"
            alt="Biểu tượng lâu đài Corbenix"
            className="w-9 h-9 rounded-lg border border-antique-gold/60 object-cover bg-castle-deep shrink-0"
          />
          <span className="font-serif text-lg font-semibold truncate">Corbenix</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Đóng danh mục" : "Mở danh mục"}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-sm font-medium text-sidebar-ink hover:bg-castle-deep cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-gold"
        >
          {mobileOpen ? (
            <X className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Menu className="w-4 h-4" aria-hidden="true" />
          )}
          <span>Menu</span>
        </button>
      </div>

      {/* Mobile slide-over */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-iron-ink/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[260px] max-w-[85vw] h-full">
            {navBody}
          </aside>
        </div>
      )}

      {/* Desktop persistent Castle-Slate sidebar (240px) */}
      <aside className="hidden lg:block w-[240px] shrink-0 sticky top-0 h-screen">
        {navBody}
      </aside>
    </>
  );
}
