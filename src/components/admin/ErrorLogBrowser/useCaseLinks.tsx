import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { useCasesService, type AddFromErrorsBody, type AddFromErrorsResult, type ErrorLink } from '@/api/useCases';
import { usePermissions } from '@/hooks/usePermissions';

export type AddOptions = Pick<AddFromErrorsBody, 'errorType' | 'fieldPath' | 'universal'>;

export interface UseCaseLinks {
  /** Where an error already went, if anywhere. */
  linkFor: (errorLogId: string) => ErrorLink | undefined;
  /** Adding is in progress for this key (an error id or `fn:<functionId>`). */
  busy: (key: string) => boolean;
  /** The last failure or outcome for this key, shown next to its button. */
  message: (key: string) => { kind: 'error' | 'info'; text: string } | undefined;
  addErrors: (errorLogId: string, opts?: AddOptions) => Promise<void>;
  addFunction: (functionId: string, opts?: AddOptions) => Promise<void>;
  /** What adding would do, without doing it. */
  preview: (target: { errorLogId?: string; functionId?: string }, opts: AddOptions) => Promise<AddFromErrorsResult>;
}

const Ctx = createContext<UseCaseLinks | null>(null);

/** Null when the list has no use-case actions (no permission, or not scoped to one migration). */
export const useUseCaseLinks = (): UseCaseLinks | null => useContext(Ctx);

export const functionKey = (functionId: string) => `fn:${functionId}`;

const failure = (err: unknown): string => {
  if (err instanceof ApiError) {
    if (err.statusCode === 403) return 'You do not have permission to add use cases.';
    if (err.statusCode === 429) return err.message;
    return err.message;
  }
  return 'Could not add to use cases. Try again.';
};

const outcome = (r: AddFromErrorsResult): string => {
  const parts = [
    r.created && `${r.created} added`,
    r.reopened && `${r.reopened} reopened`,
    r.existing && `${r.existing} already in use cases`,
    r.ignored && `${r.ignored} skipped (deleted use case)`,
  ].filter(Boolean);
  return parts.join(', ') || 'Nothing to add';
};

/**
 * Use-case actions for the errors of ONE migration. Loads which errors were added already and
 * serialises clicks per button, so a double click can never send the same request twice.
 */
export const UseCaseLinksProvider: React.FC<{ migrationId?: string; children: React.ReactNode }> = ({ migrationId, children }) => {
  const { can } = usePermissions();
  const enabled = !!migrationId && can('use-case.write') && can('migration.read') && can('use-case.read');
  const [links, setLinks] = useState<Map<string, ErrorLink>>(new Map());
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());
  const [messages, setMessages] = useState<Map<string, { kind: 'error' | 'info'; text: string }>>(new Map());
  const inFlight = useRef<Set<string>>(new Set());

  const loadLinks = useCallback(
    async (signal?: AbortSignal) => {
      if (!enabled || !migrationId) return;
      try {
        const rows = await useCasesService.errorLinks(migrationId, signal);
        if (signal?.aborted) return;
        setLinks(new Map(rows.map((l) => [l.errorLogId, l])));
      } catch {
        /* the buttons still work; the server tells a repeat apart */
      }
    },
    [enabled, migrationId],
  );

  useEffect(() => {
    setLinks(new Map());
    setMessages(new Map());
    const ctrl = new AbortController();
    loadLinks(ctrl.signal);
    return () => ctrl.abort();
  }, [loadLinks]);

  const run = useCallback(
    async (key: string, body: Omit<AddFromErrorsBody, 'migrationId'>) => {
      if (!migrationId || inFlight.current.has(key)) return;
      inFlight.current.add(key);
      setBusyKeys(new Set(inFlight.current));
      setMessages((m) => { const n = new Map(m); n.delete(key); return n; });
      try {
        const res = await useCasesService.addFromErrors({ migrationId, ...body });
        await loadLinks();
        setMessages((m) => new Map(m).set(key, { kind: 'info', text: outcome(res) }));
      } catch (err) {
        setMessages((m) => new Map(m).set(key, { kind: 'error', text: failure(err) }));
      } finally {
        inFlight.current.delete(key);
        setBusyKeys(new Set(inFlight.current));
      }
    },
    [migrationId, loadLinks],
  );

  const value = useMemo<UseCaseLinks | null>(
    () =>
      enabled
        ? {
            linkFor: (id) => links.get(id),
            busy: (key) => busyKeys.has(key),
            message: (key) => messages.get(key),
            addErrors: (id, opts) => run(id, { errorLogIds: [id], ...opts }),
            addFunction: (fn, opts) => run(functionKey(fn), { functionId: fn, ...opts }),
            preview: (t, opts) =>
              useCasesService.addFromErrors({
                migrationId: migrationId as string,
                ...(t.errorLogId ? { errorLogIds: [t.errorLogId] } : { functionId: t.functionId }),
                ...opts,
                dryRun: true,
              }),
          }
        : null,
    [enabled, links, busyKeys, messages, run, migrationId],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};
