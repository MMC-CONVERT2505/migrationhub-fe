import { describe, expect, it } from 'vitest';
import { isAllowed, isOwnOnlyPath, permissionForPath } from '@/utils/adminAccess';
import { NAV_ITEMS, isActivePath, navConfigProblems, visibleNav, type NavItem, type VisibleEntry } from '../nav';

const as = (perms: string[], ownOnly = false) =>
  visibleNav((i: NavItem) => isAllowed(permissionForPath(i.to), (p) => perms.includes(p)) && (!ownOnly || isOwnOnlyPath(i.to)));
const shape = (entries: VisibleEntry[]) =>
  entries.map((e) => (e.kind === 'item' ? e.item.label : { [e.group.label]: e.items.map((i) => i.label) }));
const byPath = (to: string) => NAV_ITEMS.find((i) => i.to === to) as NavItem;

describe('admin sidebar', () => {
  it('lists every module exactly once', () => {
    expect(navConfigProblems()).toEqual({ missing: [], unknown: [], twice: [] });
  });

  it('groups modules under the three parent sections for a full admin', () => {
    expect(shape(visibleNav(() => true))).toEqual([
      'Dashboard',
      { 'User Management': ['Users', 'Roles', 'Permissions'] },
      'Migrations',
      { 'Migration Management': ['Migration Pairs', 'Tool Logos', 'Plans', 'FAQs'] },
      'Migration Help Requests',
      'Use Cases',
      { 'Logs & Analytics': ['Error Logs', 'Audit & Logs'] },
      'Reports',
      { 'Customer Inquiries': ['Contact Us', 'Inquiry Orders'] },
      'Settings',
    ]);
  });

  it('a restricted role sees only the pages it may open; sections with none are hidden', () => {
    expect(shape(as(['migration.read', 'users.read', 'faq.read']))).toEqual([
      'Dashboard',
      { 'User Management': ['Users'] },
      'Migrations',
      { 'Migration Management': ['FAQs'] },
      { 'Logs & Analytics': ['Error Logs'] },
      'Reports',
    ]);
    expect(shape(as(['use-case.read']))).toEqual(['Use Cases']);
    expect(shape(as(['admin.read']))).toContainEqual({ 'Customer Inquiries': ['Contact Us', 'Inquiry Orders'] });
    expect(as([])).toEqual([]);
  });

  it('an own-only user keeps only own-only pages, never an empty section', () => {
    const entries = as(['migration.read', 'users.read', 'admin.read'], true);
    expect(entries.every((e) => e.kind === 'item' || e.items.length > 0)).toBe(true);
    for (const e of entries) for (const i of e.kind === 'item' ? [e.item] : e.items) expect(isOwnOnlyPath(i.to)).toBe(true);
  });

  it('marks a section active on deep links, and Dashboard only on /admin', () => {
    expect(isActivePath(byPath('/admin/migration-pairs'), '/admin/migration-pairs/abc/edit')).toBe(true);
    expect(isActivePath(byPath('/admin/users'), '/admin/users/create')).toBe(true);
    expect(isActivePath(byPath('/admin'), '/admin/users')).toBe(false);
    expect(isActivePath(byPath('/admin'), '/admin')).toBe(true);
    expect(isActivePath(byPath('/admin/migrations'), '/admin/migration-pairs')).toBe(false);
  });
});
