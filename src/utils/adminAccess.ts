/** Roles that may enter the admin panel besides an admin-type token. What each can do is set by its permissions. */
const PANEL_ROLES = ['admin', 'developer', 'op_team'];

export const hasPanelRole = (roles?: string[]): boolean =>
  Array.isArray(roles) && roles.some((r) => PANEL_ROLES.includes(String(r).toLowerCase()));

/** Marks a section only a super admin may open, whatever a role's permissions say. */
export const SUPER_ADMIN_ONLY = 'super-admin-only';

/** Permission each admin section needs. Admins pass every check, so only restricted roles (e.g. Developer) see less. */
const PATH_PERMISSION: Record<string, string> = {
  '/admin': 'migration.read',
  '/admin/users': 'users.read',
  '/admin/users/create': 'users.write',
  '/admin/roles': 'roles.read',
  '/admin/permissions': 'permissions.read',
  '/admin/migrations': 'migration.read',
  '/admin/migration-pairs': 'migration-pair.read',
  '/admin/migration-reviews': 'migration-review.read',
  '/admin/error-logs': 'migration.read',
  '/admin/reports': 'migration.read',
  '/admin/tool-logos': 'banners.read',
  '/admin/plans': 'migration-pair.read',
  '/admin/audit': 'admin.read',
  '/admin/contacts': 'admin.read',
  '/admin/inquiries': 'admin.read',
  '/admin/faqs': 'faq.read',
  '/admin/use-cases': 'use-case.read',
  // The cleaners delete data for good: super admins only (the API refuses everyone else too).
  '/admin/settings': SUPER_ADMIN_ONLY,
  '/admin/faqs/new': 'faq.write',
};

/** Whether `can` satisfies a permissionForPath result ("a|b" means either); SUPER_ADMIN_ONLY needs a super admin. */
export const isAllowed = (needed: string | null, can: (permission: string) => boolean, isSuperAdmin = false): boolean =>
  !needed || (needed === SUPER_ADMIN_ONLY ? isSuperAdmin : needed.split('|').some(can));

/** The permission a page needs: the most specific matching section, or null for an unlisted path. */
export const permissionForPath = (pathname: string): string | null => {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (PATH_PERMISSION[path]) return PATH_PERMISSION[path];
  let best: string | null = null;
  for (const key of Object.keys(PATH_PERMISSION)) {
    if (key !== '/admin' && path.startsWith(key + '/') && (!best || key.length > best.length)) best = key;
  }
  return best ? PATH_PERMISSION[best] : null;
};

/** The only sections someone limited to their own migrations may open. */
const OWN_ONLY_SECTIONS = ['/admin/migrations', '/admin/use-cases'];

export const isOwnOnlyPath = (pathname: string): boolean => {
  const path = pathname.replace(/\/+$/, '') || '/';
  return OWN_ONLY_SECTIONS.some((s) => path === s || path.startsWith(s + '/'));
};
