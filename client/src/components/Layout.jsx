import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import clsx from 'clsx';
import { BarChart3, BookText, Cpu, FileStack, LayoutDashboard, LogOut, Menu, PlusCircle, ScanSearch, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../lib/format';

export function Logo({ className }) {
  return (
    <div className={clsx('flex items-center gap-2', className)}>
      <div className="rounded-lg bg-brand-900 p-1.5">
        <ScanSearch className="h-5 w-5 text-white" aria-hidden />
      </div>
      <span className="text-lg font-semibold tracking-tight">ClaimLens</span>
    </div>
  );
}

function navItems({ isReviewer, isAdmin }) {
  return [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/claims/new', label: 'New claim', icon: PlusCircle },
    { to: '/claims', label: 'My claims', icon: FileStack, end: true },
    isReviewer && { to: '/review', label: 'Review queue', icon: BarChart3 },
    { to: '/policies', label: 'Policies', icon: BookText },
    isAdmin && { to: '/team', label: 'Team & settings', icon: Users },
    isAdmin && { to: '/ai-usage', label: 'AI usage', icon: Cpu },
  ].filter(Boolean);
}

function Sidebar({ onNavigate }) {
  const auth = useAuth();
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5">
        <Logo />
        <p className="mt-1 truncate text-xs text-slate-500">{auth.organization?.name}</p>
      </div>
      <nav className="flex-1 space-y-1 px-3" aria-label="Main">
        {navItems(auth).map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              clsx(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
                isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )
            }
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-slate-200 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
            {auth.user?.name?.[0]?.toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{auth.user?.name}</p>
            <p className="truncate text-xs text-slate-500">{ROLE_LABELS[auth.user?.role]}</p>
          </div>
          <button onClick={auth.logout} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title="Sign out" aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-full">
      <aside className="fixed inset-y-0 hidden w-64 border-r border-slate-200 bg-white lg:block">
        <Sidebar />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white shadow-xl">
            <button className="absolute right-3 top-4 p-1 text-slate-500" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex-1 lg:pl-64">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} className="p-1 text-slate-600" aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <Logo />
        </header>
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
