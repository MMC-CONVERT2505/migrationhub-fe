import { getSession } from './authStore';

/**
 * The cleaners' "confirm your password" unlock. Memory only (a reload asks again), and tied to the admin login
 * it was given under, so signing out or switching account never carries it over.
 */
export const STEP_UP_HEADER = 'X-Step-Up-Token';
export const STEP_UP_REQUIRED = 'STEP_UP_REQUIRED';
/** API paths that need the unlock (the server enforces it; this only decides where to send the header). */
const STEP_UP_PATHS = ['/admin/migration-cleaner', '/admin/help-request-cleaner'];

interface Unlock {
  token: string;
  expiresAt: number;
  accessToken: string;
}

let unlock: Unlock | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export const subscribeStepUp = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The token, if it is still valid for the current admin login. */
export const getStepUpToken = (now = Date.now()): string | null =>
  unlock && unlock.expiresAt > now && unlock.accessToken === getSession('admin').accessToken ? unlock.token : null;

export const clearStepUp = () => {
  clearTimeout(timer);
  if (!unlock) return;
  unlock = null;
  notify();
};

export const setStepUp = (token: string, expiresAt: string | number, now = Date.now()) => {
  const at = typeof expiresAt === 'number' ? expiresAt : Date.parse(expiresAt);
  const accessToken = getSession('admin').accessToken;
  if (!accessToken || !(at > now)) return clearStepUp();
  clearTimeout(timer);
  unlock = { token, expiresAt: at, accessToken };
  // Lock again the moment it expires, so the listing hides instead of failing on the next click.
  timer = setTimeout(clearStepUp, at - now);
  notify();
};

export const needsStepUp = (url: string | undefined) =>
  !!url && STEP_UP_PATHS.some((p) => url === p || url.startsWith(p + '/') || url.startsWith(p + '?'));
