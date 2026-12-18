import { apiClient } from './client';

export const USE_CASE_STATUSES = ['NotSet', 'ToDo', 'InProgress', 'ReadyForUat', 'Done', 'Bug'] as const;
export type UseCaseStatus = (typeof USE_CASE_STATUSES)[number];

export interface UseCasePair {
  id: string;
  displayName: string;
  environment: string;
  isActive?: boolean;
  isMaintenance?: boolean;
  moduleCount: number;
}

export interface UseCaseModule {
  id: string;
  migrationPairId: string;
  name: string;
  devStatus: UseCaseStatus;
  uatStatus: UseCaseStatus;
  notes: string | null;
  updatedAt: string;
}

export interface UseCaseModuleSummary extends UseCaseModule {
  total: number;
  done: number;
  bugs: number;
  openCritical: number;
}

export type UseCaseErrorType = 'Data' | 'Tech';

export interface UseCase {
  id: string;
  reference: string | null;
  section: string | null;
  scenario: string;
  exampleRef: string | null;
  solution: string | null;
  comments: string | null;
  status: UseCaseStatus;
  isCritical: boolean;
  errorType?: UseCaseErrorType | null;
  functionId?: string | null;
  fieldPath?: string | null;
  errorCode?: string | null;
  isUniversal?: boolean;
  deletedAt: string | null;
  updatedAt: string;
  /** How often migration tools have reported this case, with the latest few reports. */
  _count?: { reports: number };
  reports?: { id: string; migrationId: string | null; isError: boolean; errorMessage: string | null; createdAt: string }[];
}

export type UseCaseModuleDetail = UseCaseModule & { useCases: UseCase[] };

export type ModuleInput = Partial<Pick<UseCaseModule, 'name' | 'devStatus' | 'uatStatus'>> & { notes?: string };

export type UseCaseInput = {
  scenario?: string;
  reference?: string;
  section?: string;
  exampleRef?: string;
  solution?: string;
  comments?: string;
  status?: UseCaseStatus;
  isCritical?: boolean;
};

export const useCasesService = {
  pairs: () => apiClient.get<UseCasePair[]>('/use-cases/pairs').then((r) => r.data),

  modules: (migrationPairId: string) =>
    apiClient
      .get<UseCaseModuleSummary[]>('/use-cases/modules', { params: { migrationPairId } })
      .then((r) => r.data),

  module: (id: string, includeDeleted: boolean) =>
    apiClient
      .get<UseCaseModuleDetail>(`/use-cases/modules/${id}`, { params: { includeDeleted } })
      .then((r) => r.data),

  createModule: (data: ModuleInput & { migrationPairId: string; name: string }) =>
    apiClient.post<UseCaseModule>('/use-cases/modules', data).then((r) => r.data),

  /** `expectedUpdatedAt` makes the server refuse to overwrite someone else's newer edit (409). */
  updateModule: (id: string, data: ModuleInput & { expectedUpdatedAt: string }) =>
    apiClient.patch<UseCaseModule>(`/use-cases/modules/${id}`, data).then((r) => r.data),

  deleteModule: (id: string) => apiClient.delete<void>(`/use-cases/modules/${id}`).then((r) => r.data),

  createCase: (moduleId: string, data: UseCaseInput & { scenario: string }) =>
    apiClient.post<UseCase>(`/use-cases/modules/${moduleId}/cases`, data).then((r) => r.data),

  updateCase: (id: string, data: UseCaseInput & { expectedUpdatedAt: string }) =>
    apiClient.patch<UseCase>(`/use-cases/cases/${id}`, data).then((r) => r.data),

  deleteCase: (id: string) => apiClient.delete<void>(`/use-cases/cases/${id}`).then((r) => r.data),

  restoreCase: (id: string) => apiClient.post<UseCase>(`/use-cases/cases/${id}/restore`).then((r) => r.data),

  /** Which of a migration's errors were already added, and where each case stands. */
  errorLinks: (migrationId: string, signal?: AbortSignal) =>
    apiClient.get<ErrorLink[]>('/use-cases/error-links', { params: { migrationId }, signal }).then((r) => r.data),

  /** Add logged errors (chosen ones, or every error of a function) to the pair's use cases. */
  addFromErrors: (body: AddFromErrorsBody) =>
    apiClient.post<AddFromErrorsResult>('/use-cases/from-errors', body).then((r) => r.data),

  /** The pairs a universal case lives in, each with its own status. */
  universalRows: (id: string) =>
    apiClient
      .get<{ id: string; status: UseCaseStatus; module: string; pairId: string; pair: string }[]>(`/use-cases/cases/${id}/universal`)
      .then((r) => r.data),

  /** Gives another pair its own row of a universal case. */
  adopt: (id: string, migrationPairId: string) =>
    apiClient
      .post<{ result: 'created' | 'existing' | 'ignored'; use_case_id: string; module: string }>(`/use-cases/cases/${id}/adopt`, { migrationPairId })
      .then((r) => r.data),
};

export interface AddFromErrorsBody {
  migrationId: string;
  errorLogIds?: string[];
  functionId?: string;
  errorType?: UseCaseErrorType;
  fieldPath?: string;
  universal?: boolean;
  /** Preview only: the server works it out and stores nothing. */
  dryRun?: boolean;
}

export interface ErrorLink {
  errorLogId: string;
  useCaseId: string;
  status: UseCaseStatus;
  module: string;
}

export interface AddFromErrorsResult {
  items: { errorLogId: string; result: 'created' | 'matched' | 'reopened' | 'ignored' | 'duplicate'; useCaseId: string; module: string; scenario?: string; status?: UseCaseStatus }[];
  created: number;
  existing: number;
  reopened: number;
  ignored: number;
}
