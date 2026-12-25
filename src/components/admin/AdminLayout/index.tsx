import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { isActivePath, navConfigProblems, visibleNav, type NavGroup, type NavItem } from './nav';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { Navbar } from '@/components/layout/Navbar';
import { cn } from '@/utils/format';
import { usePermissions } from '@/hooks/usePermissions';
import { isAllowed, isOwnOnlyPath, permissionForPath } from '@/utils/adminAccess';
import { NAV_TEXT } from '@/constants/navStyles';

if (import.meta.env.DEV) {
  const p = navConfigProblems();
  if (p.missing.length || p.unknown.length || p.twice.length) console.error('Admin sidebar config:', p);
}

const OPEN_KEY = 'admin-nav-open';
const readOpen = (): Record<string, boolean> => {
  try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}') as Record<string, boolean>; } catch { return {}; }
};

const linkClass = (nested: boolean) => ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center gap-2.5 rounded-lg text-sm font-medium transition-colors',
    nested ? 'pl-9 pr-3 py-2' : 'px-3 py-2.5',
    isActive ? 'bg-blue-50 text-blue-700' : `hover:bg-bg-light ${NAV_TEXT}`,
  );

/** A parent section: opens on click, and on its own when one of its pages becomes the current one. */
const SidebarGroup: React.FC<{ group: NavGroup; items: NavItem[]; pathname: string; open: boolean; onToggle: () => void }> = ({ group: g, items, pathname, open, onToggle }) => {
  const containsActive = items.some((i) => isActivePath(i, pathname));
  const expanded = open;
  const panelId = `admin-nav-${g.id}`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className={cn(
          'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left',
          containsActive && !expanded ? 'bg-blue-50 text-blue-700' : containsActive ? 'text-blue-700 hover:bg-bg-light' : `hover:bg-bg-light ${NAV_TEXT}`,
        )}
      >
        {g.icon}
        <span className="flex-1">{g.label}</span>
        <svg className={cn('w-3.5 h-3.5 transition-transform', expanded && 'rotate-90')} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
        </svg>
      </button>
      <div id={panelId} hidden={!expanded} className="mt-0.5 space-y-0.5">
        {items.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.end} className={linkClass(true)}>
            {i.label}
          </NavLink>
        ))}
      </div>
    </div>
  );
};

export const AdminLayout: React.FC = () => {
  const { can, ownOnly, isSuperAdmin } = usePermissions();
  const { pathname } = useLocation();

  const allowed = (i: NavItem) => isAllowed(permissionForPath(i.to), can, isSuperAdmin) && (!ownOnly || isOwnOnlyPath(i.to));
  // Sections keep only the pages this user may open; a section with none is not shown at all.
  const entries = useMemo(
    () => visibleNav(allowed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [can, ownOnly, isSuperAdmin],
  );
  // The bottom bar on phones has no room for sections: it lists the same pages flat, in sidebar order.
  const visibleItems = entries.flatMap((e) => (e.kind === 'item' ? [e.item] : e.items));

  // Arriving on a page (link, deep link, back button) opens its section; the user may still collapse it afterwards.
  const withActiveOpen = (o: Record<string, boolean>, path: string) => {
    const g = entries.find((e) => e.kind === 'group' && e.items.some((i) => isActivePath(i, path)));
    return g && g.kind === 'group' && !o[g.group.id] ? { ...o, [g.group.id]: true } : o;
  };
  const [open, setOpen] = useState<Record<string, boolean>>(() => withActiveOpen(readOpen(), pathname));
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpen((o) => withActiveOpen(o, pathname));
  }

  useEffect(() => {
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(open)); } catch { /* private window */ }
  }, [open]);
  const toggle = (g: NavGroup) =>
    setOpen((o) => ({ ...o, [g.id]: !o[g.id] }));
  // Hiding a nav item is not enough: a typed or bookmarked URL must be refused too.
  const allowedHere = isAllowed(permissionForPath(pathname), can, isSuperAdmin) && (!ownOnly || isOwnOnlyPath(pathname));
  // The dashboard totals cover every migration, so their landing page is the list of their own.
  if (ownOnly && !isOwnOnlyPath(pathname)) return <Navigate to="/admin/migrations" replace />;

  return (
  <div className="min-h-screen bg-bg">
    <Navbar variant="admin" />
    <div className="flex">
      {/* Sidebar */}
      <aside aria-label="Admin" className="hidden md:flex flex-col w-56 h-[calc(100vh-64px)] bg-white border-r border-border flex-shrink-0 sticky top-16 self-start">
        {/* Scrolls on its own, so every module stays reachable on short screens */}
        <nav className="admin-scroll admin-scroll-y p-3 space-y-0.5 flex-1 min-h-0">
          {entries.map((e) =>
            e.kind === 'item' ? (
              <NavLink key={e.item.to} to={e.item.to} end={e.item.end} className={linkClass(false)}>
                {e.item.icon}
                {e.item.label}
              </NavLink>
            ) : (
              <SidebarGroup key={e.group.id} group={e.group} items={e.items} pathname={pathname} open={!!open[e.group.id]} onToggle={() => toggle(e.group)} />
            ),
          )}
        </nav>
      </aside>

      {/* Mobile top nav */}
      <nav aria-label="Admin sections" className="md:hidden w-full fixed bottom-0 z-40 bg-white border-t border-border flex overflow-x-auto">
        {visibleItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex-shrink-0 min-w-[76px] px-2 flex flex-col items-center gap-1 py-2 text-xs font-medium transition-colors',
                isActive ? 'text-blue-700' : NAV_TEXT
              )
            }
          >
            {item.icon}
            <span className="truncate">{item.short ?? item.label.split(' ')[0]}</span>
          </NavLink>
        ))}
      </nav>

      {/* Page content */}
      <main className="flex-1 p-6 pb-20 md:pb-6 min-w-0">
        <ErrorBoundary resetKey={pathname}>
          {allowedHere ? (
            <Outlet />
          ) : (
            <div role="alert" className="max-w-md mx-auto mt-16 text-center">
              <h1 className="text-xl font-bold text-text-primary mb-2">Access denied</h1>
              <p className="text-sm text-text-secondary">
                Your role doesn&apos;t include permission to view this section. Contact your administrator if you need it.
              </p>
            </div>
          )}
        </ErrorBoundary>
      </main>
    </div>
  </div>
  );
};
