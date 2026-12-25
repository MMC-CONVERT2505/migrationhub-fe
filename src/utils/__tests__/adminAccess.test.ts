import { describe, expect, it } from 'vitest';
import { SUPER_ADMIN_ONLY, hasPanelRole, isAllowed, isOwnOnlyPath, permissionForPath } from '../adminAccess';

describe('hasPanelRole', () => {
  it('lets admin and developer roles in, ignoring case', () => {
    expect(hasPanelRole(['admin'])).toBe(true);
    expect(hasPanelRole(['DEVELOPER'])).toBe(true);
    expect(hasPanelRole(['USER', 'OP_TEAM'])).toBe(true);
    expect(hasPanelRole(['USER', 'Developer'])).toBe(true);
  });
  it('keeps everyone else out, including missing roles', () => {
    expect(hasPanelRole([])).toBe(false);
    expect(hasPanelRole(['USER'])).toBe(false);
    expect(hasPanelRole(undefined)).toBe(false);
  });
});

describe('permissionForPath', () => {
  it('maps sections and their sub-pages to the permission they need', () => {
    expect(permissionForPath('/admin')).toBe('migration.read');
    expect(permissionForPath('/admin/migrations')).toBe('migration.read');
    expect(permissionForPath('/admin/migrations/abc123')).toBe('migration.read');
    expect(permissionForPath('/admin/migrations/')).toBe('migration.read');
    expect(permissionForPath('/admin/users')).toBe('users.read');
    expect(permissionForPath('/admin/faqs/7')).toBe('faq.read');
  });
  it('asks for write on pages that create things', () => {
    expect(permissionForPath('/admin/users/create')).toBe('users.write');
    expect(permissionForPath('/admin/faqs/new')).toBe('faq.write');
  });
  it('does not guess for paths it does not know', () => {
    expect(permissionForPath('/admin/nothing-here')).toBeNull();
    expect(permissionForPath('/somewhere/else')).toBeNull();
  });
});

describe('settings access', () => {
  const all = () => true;
  const paths = ['/admin/settings', '/admin/settings/migration-cleaner', '/admin/settings/help-request-cleaner'];
  it('is for super admins only', () => {
    for (const p of paths) {
      expect(permissionForPath(p)).toBe(SUPER_ADMIN_ONLY);
      expect(isAllowed(permissionForPath(p), all, true)).toBe(true);
    }
  });
  it('refuses a role however many permissions it has, the cleaner ones included', () => {
    for (const p of paths) expect(isAllowed(permissionForPath(p), all, false)).toBe(false);
  });
  it('leaves other sections to permissions', () => {
    expect(isAllowed(permissionForPath('/admin/users'), (p) => p === 'users.read')).toBe(true);
    expect(isAllowed(permissionForPath('/admin/users'), () => false, true)).toBe(false);
  });
});

describe('isOwnOnlyPath', () => {
  it('opens only Migrations and Use Cases (and their sub-pages)', () => {
    for (const p of ['/admin/migrations', '/admin/migrations/123', '/admin/migrations/', '/admin/use-cases']) expect(isOwnOnlyPath(p)).toBe(true);
  });
  it('refuses every other section, including look-alikes', () => {
    for (const p of ['/admin', '/admin/users', '/admin/error-logs', '/admin/reports', '/admin/migrations-evil', '/admin/migration-pairs', '/admin/settings/migration-cleaner']) expect(isOwnOnlyPath(p)).toBe(false);
  });
});
