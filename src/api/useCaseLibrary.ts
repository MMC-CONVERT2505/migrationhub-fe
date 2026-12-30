import { apiClient } from './client';

export type LibraryScope = 'Universal' | 'Transaction' | 'Field';
export type LibraryFunction = 'Push' | 'Pull' | 'Both';
export type LibraryDecision = 'NotApplicable' | 'ToBeHandled';
export type LibraryTech = 'Implemented' | 'NotImplemented';

export const SCOPE_LABEL: Record<LibraryScope, string> = { Universal: 'Universal', Transaction: 'Transaction type', Field: 'Field' };
export const SCOPE_HINT: Record<LibraryScope, string> = {
  Universal: 'Any transaction type',
  Transaction: 'One transaction type, any field',
  Field: 'One specific field',
};
export const FUNCTION_LABEL: Record<LibraryFunction, string> = { Push: 'Push', Pull: 'Pull', Both: 'Both' };
export const DECISION_LABEL: Record<LibraryDecision, string> = { NotApplicable: 'Not applicable', ToBeHandled: 'To be handled' };
export const TECH_LABEL: Record<LibraryTech, string> = { NotImplemented: 'Not implemented', Implemented: 'Implemented' };

export interface PairStatus {
  id: string;
  pairId: string;
  decision: LibraryDecision;
  techStatus: LibraryTech | null;
  /** This pair's own solution; null = the library solution applies. */
  solution: string | null;
  decidedAt: string;
  updatedAt: string;
}

export type PairStatusWithPair = PairStatus & { pair: { id: string; displayName: string } };

export type OriginKind = 'MigrationError' | 'Seed' | 'Manual';
export const ORIGIN_LABEL: Record<OriginKind, string> = { MigrationError: 'Migration error', Seed: 'Excel tracker', Manual: 'Added manually' };
export interface Origin {
  kind: OriginKind;
  /** The tool the error or tracker came from. */
  pair: { id: string; displayName: string } | null;
  /** Every tool whose migration errors were added to it from the admin panel, first added first. */
  errorPairs: { id: string; displayName: string }[];
}

export interface LibraryUseCase {
  id: string;
  title: string;
  scope: LibraryScope;
  transactionType: string | null;
  function: LibraryFunction | null;
  fieldName: string | null;
  solution: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sourceCount: number;
  origin: Origin;
  /** Pair view only: this pair's row. */
  pairStatus: PairStatusWithPair | null;
  /** Global view only: every pair it was added to. */
  pairs: PairStatusWithPair[];
}

export interface LibraryDetail extends Omit<LibraryUseCase, 'pairStatus' | 'pairs' | 'sourceCount'> {
  pairStatuses: PairStatusWithPair[];
  _count: { sources: number };
}

export interface PairCoverage {
  total: number;
  notApplicable: number;
  toBeHandled: number;
  notImplemented: number;
  implemented: number;
}
export interface GlobalCoverage {
  total: number;
  attached: number;
  unattached: number;
}

export interface LibraryList {
  items: LibraryUseCase[];
  total: number;
  page: number;
  pageSize: number;
  coverage: PairCoverage | GlobalCoverage;
}

export interface LibraryMeta {
  transactionTypes: { key: string; label: string }[];
  fields: Record<string, string[]>;
}

export interface LibraryQuery {
  /** Omit for the global list. */
  pairId?: string;
  /** Global list only. */
  attached?: 'yes' | 'no';
  scope?: LibraryScope;
  transactionType?: string;
  function?: LibraryFunction;
  /** Needs pairId. Of the use cases to be handled: yes = implemented, no = still open. */
  handled?: 'yes' | 'no';
  techStatus?: LibraryTech;
  q?: string;
  includeDeleted?: boolean;
  sort?: 'title' | 'scope' | 'transactionType' | 'function' | 'createdAt';
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface ClassificationInput {
  scope: LibraryScope;
  transactionType?: string;
  function?: LibraryFunction;
  fieldName?: string;
}

export interface FromErrorsBody extends ClassificationInput {
  migrationId: string;
  errorLogIds?: string[];
  functionId?: string;
  title?: string;
  solution: string;
  dryRun?: boolean;
}

export interface FromErrorsResult {
  items: { errorLogId: string; result: 'created' | 'linked' | 'ignored'; useCaseId: string; title: string; pairDecision: LibraryDecision | null }[];
  created: number;
  linked: number;
  ignored: number;
}

export interface AttachResult {
  items: { id: string; result: 'attached' | 'unchanged' | 'skipped'; attached: number; reason?: string }[];
  attached: number;
}

export interface ErrorLink {
  errorLogId: string;
  useCaseId: string;
  title: string;
  decision: LibraryDecision | null;
  techStatus: LibraryTech | null;
}

export interface BulkResult {
  items: { id: string; result: 'updated' | 'unchanged' | 'cleared' | 'skipped'; reason?: string }[];
}

export interface MatchResult {
  exact: MatchItem[];
  similar: (MatchItem & { similarity: number })[];
}
export interface MatchItem {
  id: string;
  title: string;
  scope: LibraryScope;
  transactionType: string | null;
  function: LibraryFunction | null;
  fieldName: string | null;
}

export interface LibraryUpdate {
  scope?: LibraryScope;
  transactionType?: string | null;
  function?: LibraryFunction | null;
  fieldName?: string | null;
  title?: string;
  solution?: string;
  expectedUpdatedAt: string;
}

const base = '/use-cases/library';

export const libraryService = {
  meta: () => apiClient.get<LibraryMeta>(`${base}/meta`).then((r) => r.data),

  list: (params: LibraryQuery, signal?: AbortSignal) =>
    apiClient.get<LibraryList>(base, { params, signal }).then((r) => r.data),

  create: (data: ClassificationInput & { title: string; solution: string; pairId?: string }) =>
    apiClient.post<LibraryUseCase>(base, data).then((r) => r.data),

  /** `expectedUpdatedAt` makes the server refuse to overwrite someone else's newer edit (409). */
  update: (id: string, data: LibraryUpdate) =>
    apiClient.patch<LibraryUseCase>(`${base}/${id}`, data).then((r) => r.data),

  get: (id: string) => apiClient.get<LibraryDetail>(`${base}/${id}`).then((r) => r.data),

  /** "Link to existing": attaches errors to a chosen use case instead of creating a new one. */
  linkErrors: (id: string, migrationId: string, errorLogIds: string[]) =>
    apiClient.post<{ linked: number; pairDecision: LibraryDecision | null }>(`${base}/${id}/link-errors`, { migrationId, errorLogIds }).then((r) => r.data),

  remove: (id: string) => apiClient.delete<void>(`${base}/${id}`).then((r) => r.data),
  /** Permanent: also removes every pair's decision and solution and the links to logged errors. */
  purge: (id: string) =>
    apiClient
      .delete<{ id: string; title: string; wasDeleted: boolean; pairs: number; errors: number }>(`${base}/${id}/permanent`)
      .then((r) => r.data),
  restore: (id: string) => apiClient.post<LibraryUseCase>(`${base}/${id}/restore`).then((r) => r.data),

  setDecision: (id: string, pairId: string, decision: LibraryDecision | null, expectedUpdatedAt?: string) =>
    apiClient.put<{ status: PairStatus | null }>(`${base}/${id}/pairs/${pairId}/decision`, { decision, expectedUpdatedAt }).then((r) => r.data),

  setTech: (id: string, pairId: string, techStatus: LibraryTech, expectedUpdatedAt?: string) =>
    apiClient.put(`${base}/${id}/pairs/${pairId}/tech`, { techStatus, expectedUpdatedAt }).then((r) => r.data),

  /** Adds use cases to pairs; pairs that already had one keep their decision and solution. */
  attach: (ids: string[], pairIds: string[], decision: LibraryDecision = 'ToBeHandled') =>
    apiClient.post<AttachResult>(`${base}/attach`, { ids, pairIds, decision }).then((r) => r.data),

  /** This pair's own solution; null or '' goes back to the library solution. */
  setPairSolution: (id: string, pairId: string, solution: string | null, expectedUpdatedAt?: string) =>
    apiClient.put(`${base}/${id}/pairs/${pairId}/solution`, { solution, expectedUpdatedAt }).then((r) => r.data),

  bulk: (field: 'decision' | 'tech', pairId: string, ids: string[], value: string | null) =>
    apiClient.post<BulkResult>(`${base}/bulk`, { field, pairId, ids, value }).then((r) => r.data),

  match: (message: string, transactionType?: string) =>
    apiClient.get<MatchResult>(`${base}/match`, { params: { message, transactionType } }).then((r) => r.data),

  errorLinks: (migrationId: string, signal?: AbortSignal) =>
    apiClient.get<ErrorLink[]>(`${base}/error-links`, { params: { migrationId }, signal }).then((r) => r.data),

  fromErrors: (body: FromErrorsBody) => apiClient.post<FromErrorsResult>(`${base}/from-errors`, body).then((r) => r.data),
};
