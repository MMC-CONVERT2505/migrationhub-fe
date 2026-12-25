import { apiClient } from './client';
import { setStepUp } from '@/store/stepUpStore';

export const stepUpService = {
  /** Confirms the password; on success the cleaners are unlocked for a few minutes. */
  verify: (password: string) =>
    apiClient
      .post<{ token: string; expiresAt: string }>('/auth/step-up', { password })
      .then((r) => {
        setStepUp(r.data.token, r.data.expiresAt);
        return r.data;
      }),
};
