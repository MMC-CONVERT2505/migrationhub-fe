import { describe, expect, it } from 'vitest';
import { hasPanelRole, isAllowed, isOwnOnlyPath, permissionForPath } from '../adminAccess';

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
  const only = (granted: string) => (p: string) => p === granted;
  const open = (path: string, granted: string) => isAllowed(permissionForPath(path), only(granted));
  it('opens Settings for either cleaner, and each tool only with its own permission', () => {
    for (const p of ['migration-cleaner.read', 'help-request-cleaner.read']) expect(open('/admin/settings', p)).toBe(true);
    expect(open('/admin/settings', 'migration.read')).toBe(false);
    expect(open('/admin/settings/help-request-cleaner', 'help-request-cleaner.read')).toBe(true);
    expect(open('/admin/settings/help-request-cleaner', 'migration-cleaner.read')).toBe(false);
    expect(open('/admin/settings/migration-cleaner', 'help-request-cleaner.read')).toBe(false);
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
