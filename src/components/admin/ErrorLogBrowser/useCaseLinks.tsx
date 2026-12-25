import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { libraryService, type ClassificationInput, type ErrorLink, type FromErrorsResult } from '@/api/useCaseLibrary';
import { usePermissions } from '@/hooks/usePermissions';

/** What the panel collects: scope, type, direction, field, wording and the solution. */
export type AddOptions = ClassificationInput & { title?: string; solution: string };

export interface CaseRef { id: string; title: string }
export interface LinkMessage { kind: 'error' | 'info'; text: string; useCase?: CaseRef }

export interface UseCaseLinks {
  /** Adding is in progress for this key (an error id or `fn:<functionId>`). */
  busy: (key: string) => boolean;
  /** The last failure or outcome for this key, shown next to its button. */
  message: (key: string) => LinkMessage | undefined;
  /** The live use case this error is already in, if any. */
  linkOf: (errorLogId: string) => ErrorLink | undefined;
  /** Can restore a deleted use case (use-case.delete). */
  canRestore: boolean;
  addErrors: (errorLogId: string, opts: AddOptions) => Promise<void>;
  /** Attach this error to a use case the accountant picked, instead of creating one. */
  linkError: (errorLogId: string, useCaseId: string, title: string) => Promise<void>;
  addFunction: (functionId: string, opts: AddOptions) => Promise<void>;
  /** Brings back a deleted use case, then adds the error(s) to it. */
  restoreAndAdd: (target: { errorLogId?: string; functionId?: string }, useCaseIds: string[], opts: AddOptions) => Promise<void>;
  /** What adding would do, without doing it. */
  preview: (target: { errorLogId?: string; functionId?: string }, opts: AddOptions) => Promise<FromErrorsResult>;
}

const Ctx = createContext<UseCaseLinks | null>(null);

/** Null when the list has no use-case actions (no permission, or not scoped to one migration). */
export const useUseCaseLinks = (): UseCaseLinks | null => useContext(Ctx);

export const functionKey = (functionId: string) => `fn:${functionId}`;

export const useCaseHref = (id: string) => `/admin/use-cases?open=${encodeURIComponent(id)}`;

/** The outcome next to an add button, with a link to the use case it went to. */
export const LinkMessageText: React.FC<{ msg: LinkMessage; className?: string }> = ({ msg, className = 'max-w-[16rem]' }) => (
  <span role={msg.kind === 'error' ? 'alert' : 'status'} className={`text-[11px] ${className} ${msg.kind === 'error' ? 'text-red-600' : 'text-text-secondary'}`}>
    {msg.text}
    {msg.useCase && (
      <>
        {' '}
        <Link to={useCaseHref(msg.useCase.id)} className="text-blue-600 hover:underline" title={msg.useCase.title}>
          View “{msg.useCase.title.length > 40 ? `${msg.useCase.title.slice(0, 39)}…` : msg.useCase.title}”
        </Link>
      </>
    )}
  </span>
);

const failure = (err: unknown): string => {
  if (err instanceof ApiError) {
    if (err.statusCode === 403) return 'You do not have permission to do this.';
    return err.message;
  }
  return 'Could not add to use cases. Try again.';
};

const outcome = (r: FromErrorsResult): Omit<LinkMessage, 'kind'> => {
  const parts = [
    r.created && `${r.created} added to the global list`,
    r.linked && `${r.linked} linked to an existing use case`,
    r.ignored && `${r.ignored} skipped: it matches a deleted use case`,
  ].filter(Boolean);
  const cases = new Map(r.items.filter((i) => i.result !== 'ignored').map((i) => [i.useCaseId, i.title]));
  const only = cases.size === 1 ? [...cases][0] : null;
  return { text: `${parts.join(', ') || 'Nothing to add'}.`, useCase: only ? { id: only[0], title: only[1] } : undefined };
};

/** Use-case actions for the errors of ONE migration. Clicks are serialised per button, so a double click never sends a request twice. */
export const UseCaseLinksProvider: React.FC<{ migrationId?: string; children: React.ReactNode }> = ({ migrationId, children }) => {
  const { can } = usePermissions();
  const enabled = !!migrationId && can('use-case.write') && can('migration.read') && can('use-case.read');
  const canRestore = can('use-case.delete');
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());
  const [messages, setMessages] = useState<Map<string, LinkMessage>>(new Map());
  const [links, setLinks] = useState<Map<string, ErrorLink>>(new Map());
  const inFlight = useRef<Set<string>>(new Set());
  const linksReq = useRef<AbortController | null>(null);

  const reloadLinks = useCallback(async () => {
    if (!enabled || !migrationId) return;
    linksReq.current?.abort();
    const ctl = new AbortController();
    linksReq.current = ctl;
    try {
      const rows = await libraryService.errorLinks(migrationId, ctl.signal);
      if (!ctl.signal.aborted) setLinks(new Map(rows.map((r) => [r.errorLogId, r])));
    } catch { /* the badge is a hint; the add buttons still work */ }
  }, [enabled, migrationId]);

  useEffect(() => {
    setMessages(new Map());
    setLinks(new Map());
    void reloadLinks();
    return () => linksReq.current?.abort();
  }, [reloadLinks]);

  const run = useCallback(
    async (key: string, call: () => Promise<Omit<LinkMessage, 'kind'>>) => {
      if (!migrationId || inFlight.current.has(key)) return;
      inFlight.current.add(key);
      setBusyKeys(new Set(inFlight.current));
      setMessages((m) => { const n = new Map(m); n.delete(key); return n; });
      try {
        const res = await call();
        setMessages((m) => new Map(m).set(key, { kind: 'info', ...res }));
      } catch (err) {
        setMessages((m) => new Map(m).set(key, { kind: 'error', text: failure(err) }));
      } finally {
        inFlight.current.delete(key);
        setBusyKeys(new Set(inFlight.current));
        void reloadLinks();
      }
    },
    [migrationId, reloadLinks],
  );

  const value = useMemo<UseCaseLinks | null>(() => {
    if (!enabled) return null;
    const mid = migrationId as string;
    const from = (t: { errorLogId?: string; functionId?: string }) => (t.errorLogId ? { errorLogIds: [t.errorLogId] } : { functionId: t.functionId });
    return {
      busy: (key) => busyKeys.has(key),
      message: (key) => messages.get(key),
      linkOf: (id) => links.get(id),
      canRestore,
      addErrors: (id, opts) => run(id, async () => outcome(await libraryService.fromErrors({ migrationId: mid, errorLogIds: [id], ...opts }))),
      addFunction: (fn, opts) => run(functionKey(fn), async () => outcome(await libraryService.fromErrors({ migrationId: mid, functionId: fn, ...opts }))),
      linkError: (id, useCaseId, title) =>
        run(id, async () => {
          await libraryService.linkErrors(useCaseId, mid, [id]);
          return { text: 'Linked to an existing use case.', useCase: { id: useCaseId, title } };
        }),
      restoreAndAdd: (t, useCaseIds, opts) =>
        run(t.errorLogId ?? functionKey(t.functionId as string), async () => {
          for (const id of useCaseIds) await libraryService.restore(id);
          const res = outcome(await libraryService.fromErrors({ migrationId: mid, ...from(t), ...opts }));
          return { ...res, text: `Restored ${useCaseIds.length === 1 ? 'the deleted use case' : `${useCaseIds.length} deleted use cases`}. ${res.text}` };
        }),
      preview: (t, opts) => libraryService.fromErrors({ migrationId: mid, ...from(t), ...opts, dryRun: true }),
    };
  }, [enabled, busyKeys, messages, links, canRestore, run, migrationId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};
