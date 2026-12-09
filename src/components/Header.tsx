import { Menu } from 'lucide-react';

interface HeaderProps {
  onOpenMenu: () => void;
  alertCount: number;
}

export function Header({ onOpenMenu, alertCount }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-[52px] w-full bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shrink-0">
      <div className="mx-auto flex h-full max-w-5xl items-center justify-start px-3 sm:px-6">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={
            alertCount > 0
              ? `Open menu (${alertCount} active alerts)`
              : 'Open menu'
          }
          className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
          {alertCount > 0 && (
            <span
              className="text-xs font-semibold tabular-nums pr-1"
              style={{ color: 'var(--accent-soft-text)' }}
            >
              {alertCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
