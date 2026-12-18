import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { libraryService, type ClassificationInput, type FromErrorsResult } from '@/api/useCaseLibrary';
import { usePermissions } from '@/hooks/usePermissions';

/** What the panel collects: scope, type, direction, field, wording and the solution. */
export type AddOptions = ClassificationInput & { title?: string; solution: string };

export interface UseCaseLinks {
  /** Adding is in progress for this key (an error id or `fn:<functionId>`). */
  busy: (key: string) => boolean;
  /** The last failure or outcome for this key, shown next to its button. */
  message: (key: string) => { kind: 'error' | 'info'; text: string } | undefined;
  addErrors: (errorLogId: string, opts: AddOptions) => Promise<void>;
  /** Attach this error to a use case the accountant picked, instead of creating one. */
  linkError: (errorLogId: string, useCaseId: string) => Promise<void>;
  addFunction: (functionId: string, opts: AddOptions) => Promise<void>;
  /** What adding would do, without doing it. */
  preview: (target: { errorLogId?: string; functionId?: string }, opts: AddOptions) => Promise<FromErrorsResult>;
}

const Ctx = createContext<UseCaseLinks | null>(null);

/** Null when the list has no use-case actions (no permission, or not scoped to one migration). */
export const useUseCaseLinks = (): UseCaseLinks | null => useContext(Ctx);

export const functionKey = (functionId: string) => `fn:${functionId}`;

const failure = (err: unknown): string => {
  if (err instanceof ApiError) {
    if (err.statusCode === 403) return 'You do not have permission to add use cases.';
    return err.message;
  }
  return 'Could not add to use cases. Try again.';
};

const outcome = (r: FromErrorsResult): string => {
  const parts = [
    r.created && `${r.created} added`,
    r.linked && `${r.linked} linked to an existing use case`,
    r.keptNotApplicable && `${r.keptNotApplicable} marked Not applicable for this pair (unchanged)`,
    r.ignored && `${r.ignored} skipped (deleted use case)`,
  ].filter(Boolean);
  return parts.join(', ') || 'Nothing to add';
};

/** Use-case actions for the errors of ONE migration. Clicks are serialised per button, so a double click never sends a request twice. */
export const UseCaseLinksProvider: React.FC<{ migrationId?: string; children: React.ReactNode }> = ({ migrationId, children }) => {
  const { can } = usePermissions();
  const enabled = !!migrationId && can('use-case.write') && can('migration.read') && can('use-case.read');
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());
  const [messages, setMessages] = useState<Map<string, { kind: 'error' | 'info'; text: string }>>(new Map());
  const inFlight = useRef<Set<string>>(new Set());

  useEffect(() => { setMessages(new Map()); }, [migrationId]);

  const run = useCallback(
    async (key: string, call: () => Promise<string>) => {
      if (!migrationId || inFlight.current.has(key)) return;
      inFlight.current.add(key);
      setBusyKeys(new Set(inFlight.current));
      setMessages((m) => { const n = new Map(m); n.delete(key); return n; });
      try {
        const text = await call();
        setMessages((m) => new Map(m).set(key, { kind: 'info', text }));
      } catch (err) {
        setMessages((m) => new Map(m).set(key, { kind: 'error', text: failure(err) }));
      } finally {
        inFlight.current.delete(key);
        setBusyKeys(new Set(inFlight.current));
      }
    },
    [migrationId],
  );

  const value = useMemo<UseCaseLinks | null>(
    () =>
      enabled
        ? {
            busy: (key) => busyKeys.has(key),
            message: (key) => messages.get(key),
            addErrors: (id, opts) => run(id, async () => outcome(await libraryService.fromErrors({ migrationId: migrationId as string, errorLogIds: [id], ...opts }))),
            addFunction: (fn, opts) => run(functionKey(fn), async () => outcome(await libraryService.fromErrors({ migrationId: migrationId as string, functionId: fn, ...opts }))),
            linkError: (id, useCaseId) =>
              run(id, async () => {
                await libraryService.linkErrors(useCaseId, migrationId as string, [id]);
                return 'Linked to the existing use case';
              }),
            preview: (t, opts) =>
              libraryService.fromErrors({
                migrationId: migrationId as string,
                ...(t.errorLogId ? { errorLogIds: [t.errorLogId] } : { functionId: t.functionId }),
                ...opts,
                dryRun: true,
              }),
          }
        : null,
    [enabled, busyKeys, messages, run, migrationId],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};
