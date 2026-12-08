import React from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard,
  Sunrise,
  Sunset,
  History,
  LogOut,
  HardHat,
  Route,
  Calendar,
} from 'lucide-react';

export type PortalView = 'dashboard' | 'morning' | 'evening' | 'history';

interface AppShellProps {
  activeView: PortalView;
  onNavigate: (view: PortalView) => void;
  businessDate: string;
  projectSection?: string;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeView,
  onNavigate,
  businessDate,
  projectSection = 'Baharampore–Farakka Section – NH-12',
  children,
}) => {
  const { user, logout } = useAuth();

  const navItems: { id: PortalView; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Home',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: 'morning',
      label: 'Morning Plan',
      shortLabel: 'Morning',
      icon: <Sunrise className="w-4 h-4" />,
    },
    {
      id: 'evening',
      label: 'Evening Actual',
      shortLabel: 'Evening',
      icon: <Sunset className="w-4 h-4" />,
    },
    {
      id: 'history',
      label: 'Submissions',
      shortLabel: 'History',
      icon: <History className="w-4 h-4" />,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col pb-20 md:pb-6">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 bg-slate-900 text-white border-b border-slate-800 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Route className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  BFHL Field Portal
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-[11px] font-mono text-slate-300">
                  <Calendar className="w-3 h-3 text-emerald-400" />
                  {businessDate}
                </span>
              </div>
              <p className="text-sm sm:text-base font-bold text-white truncate">
                {projectSection}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs">
              <HardHat className="w-4 h-4 text-emerald-400" />
              <div className="text-left">
                <div className="font-semibold text-white leading-none">{user?.fullName}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">@{user?.username}</div>
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-xs font-semibold transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Desktop Sub-Navigation */}
        <nav className="hidden md:block bg-slate-950/60 border-t border-slate-800">
          <div className="max-w-6xl mx-auto px-6 flex items-center gap-1.5 py-2">
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 shadow-lg">
        <div className="grid grid-cols-4 h-16">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active ? 'text-emerald-700 bg-emerald-50/70' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span className={active ? 'text-emerald-600' : 'text-slate-400'}>{item.icon}</span>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
