import { apiClient } from './client';
import type {
  ActivityItem,
  AdminProfile,
  AnalyticsOutcomes,
  AnalyticsPair,
  ApiResponse,
  AuditLogItem,
  AuthenticateAdminRequest,
  ChangeAdminPasswordRequest,
  GetActivitiesQuery,
  PaginatedResponse,
  UpdateAdminProfileRequest,
  UpdateProfileImageRequest,
} from '@/types/api';
import type { DashboardQuery } from '@/utils/dashboardFilter';

export const adminService = {
  /** Get the admin's own profile. */
  getProfile: () =>
    apiClient
      .get<ApiResponse<AdminProfile>>('/admin')
      .then((r) => r.data),

  /** Update the admin's own profile. */
  updateProfile: (data: UpdateAdminProfileRequest) =>
    apiClient
      .patch<ApiResponse<AdminProfile>>('/admin', data)
      .then((r) => r.data),

  /** Replace the admin's profile image URL. */
  updateProfileImage: (data: UpdateProfileImageRequest) =>
    apiClient
      .post<ApiResponse<AdminProfile>>('/admin/profile-image', data)
      .then((r) => r.data),

  /** Change the admin's password. */
  changePassword: (data: ChangeAdminPasswordRequest) =>
    apiClient
      .post<ApiResponse>('/admin/change-password', data)
      .then((r) => r.data),

  /** Re-confirm identity before sensitive actions. */
  authenticate: (data: AuthenticateAdminRequest) =>
    apiClient
      .post<ApiResponse>('/admin/authenticate', data)
      .then((r) => r.data),
};

/** A partial or unexpected response is a failed load (each page shows its empty state), never a render crash. */
function expectShape<T>(data: T, ok: (d: any) => boolean, what: string): T {
  if (!ok(data)) throw new Error(`Unexpected analytics ${what} response`);
  return data;
}

export const analyticsService = {
  /** Pair-by-pair breakdown table. Cache: 30 s. */
  getPairs: (params?: DashboardQuery) =>
    apiClient
      .get<{ pairs: AnalyticsPair[] }>('/admin/analytics/pairs', { params })
      .then((r) => expectShape(r.data, (d) => Array.isArray(d?.pairs), 'pairs')),

  /** Live activity feed. Cache: 10 s. */
  getActivity: (limit = 20) =>
    apiClient
      .get<{ items: ActivityItem[] }>('/admin/analytics/activity', { params: { limit } })
      .then((r) => expectShape(r.data, (d) => Array.isArray(d?.items), 'activity')),

  /** Bar chart data. Cache: 30 s. */
  getOutcomes: () =>
    apiClient
      .get<AnalyticsOutcomes>('/admin/analytics/outcomes')
      .then((r) => expectShape(r.data, (d) => typeof d?.total === 'number' && typeof d?.successRate === 'number', 'outcomes')),
};

export const activitiesService = {
  /** Paginated audit log. Supports level, from/to, type, userId, adminId filters. */
  list: (params?: GetActivitiesQuery) =>
    apiClient
      .get<PaginatedResponse<AuditLogItem>>('/activities', { params })
      .then((r) => r.data),
};
