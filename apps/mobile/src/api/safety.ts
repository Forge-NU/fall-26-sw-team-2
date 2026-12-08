// Report and block (#176 SAFE-1)
import type { BlockStatus, BlockedUsersResponse, CreateReportRequest } from 'shared-types';

import { apiGet, apiRequest } from '@/api/client';
import { mockDelay, withMock } from '@/api/mock';

const userPath = (id: string) => `/api/users/${encodeURIComponent(id)}`;

export const reportContent = withMock<[body: CreateReportRequest], void>({
  live: true,
  real: (body) => apiRequest('POST', '/api/reports', body),
  mock: () => mockDelay(),
});

export const blockUser = withMock<[userId: string], void>({
  live: true,
  real: (userId) => apiRequest('POST', `${userPath(userId)}/block`),
  mock: () => mockDelay(),
});

export const unblockUser = withMock<[userId: string], void>({
  live: true,
  real: (userId) => apiRequest('DELETE', `${userPath(userId)}/block`),
  mock: () => mockDelay(),
});

export const getBlockStatus = withMock<[userId: string, signal?: AbortSignal], BlockStatus>({
  live: true,
  real: (userId, signal) => apiGet(`${userPath(userId)}/block-status`, undefined, { signal }),
  mock: async () => {
    await mockDelay();
    return { isBlocked: false };
  },
});

export const listBlockedUsers = withMock<[signal?: AbortSignal], BlockedUsersResponse>({
  live: true,
  real: (signal) => apiGet('/api/me/blocks', undefined, { signal }),
  mock: async () => {
    await mockDelay();
    return { items: [] };
  },
});
