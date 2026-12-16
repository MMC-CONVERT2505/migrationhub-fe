import { apiClient } from './client';

export const USE_CASE_STATUSES = ['NotSet', 'ToDo', 'InProgress', 'ReadyForUat', 'Done', 'Bug'] as const;
export type UseCaseStatus = (typeof USE_CASE_STATUSES)[number];

export interface UseCasePair {
  id: string;
  displayName: string;
  environment: string;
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
};
