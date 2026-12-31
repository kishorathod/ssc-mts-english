import { NavLink, Outlet } from 'react-router-dom';
import type { ThemeMode } from '../lib/theme';
import { UpdateBanner } from './UpdateBanner';

interface LayoutProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const navItems = [
  { to: '/', label: 'Home', end: true },
  { to: '/practice', label: 'Practice', end: false },
  { to: '/review', label: 'Review', end: false },
  { to: '/mock', label: 'Mock', end: false },
  { to: '/more', label: 'More', end: false },
];

export function Layout({ theme, onToggleTheme }: LayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <span className="text-base font-semibold tracking-tight text-teal-700 dark:text-teal-400">
            SSC MTS English
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-300 bg-slate-100 px-3 text-sm font-medium text-slate-800 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      <UpdateBanner />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-24 pt-5">
        <Outlet />
      </main>

      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 inset-x-0 z-10 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-5">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-[56px] items-center justify-center px-1 text-xs font-medium transition ${
                  isActive
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
