'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  apiRequest,
  clearClientAuthState,
  dropClientAuthState,
  ensureCsrf,
  subscribeAuthEvents,
} from '../api/client';
import { resetAnalyticsAfterLogout, syncAuthenticatedAnalyticsPreference } from '@/features/analytics/consent';
import type { LoginResult, PublicUser, SessionRow } from '../api/types';
import { isApiError } from '../api/errors';
import type { AuthState, AuthStatus } from './types';

type AuthContextValue = AuthState & {
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  setChallenge: (challengeId: string) => void;
  clearChallenge: () => void;
  listSessions: () => Promise<{ sessions: SessionRow[] }>;
  revokeSession: (id: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const initial: AuthState = {
  status: 'loading',
  user: null,
  challengeId: null,
  errorCode: null,
};

function statusFromUser(user: PublicUser): AuthStatus {
  if (user.roles.some((role) => role !== 'MEMBER' && role !== 'AUTHOR')) {
    if (!user.mfaEnrolled) {
      return 'mfa_enrollment_required';
    }
    if (!user.mfaVerified) {
      return 'mfa_required';
    }
  }
  return 'authenticated';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(initial);
  const loading = useRef<Promise<void> | null>(null);

  const load = useCallback(async () => {
    try {
      const user = await apiRequest<PublicUser>('/auth/me');
      setState({
        status: statusFromUser(user),
        user,
        challengeId: null,
        errorCode: null,
      });
    } catch (error) {
      if (isApiError(error) && (error.status === 401 || error.code === 'UNAUTHORIZED')) {
        setState({
          status: 'anonymous',
          user: null,
          challengeId: null,
          errorCode: null,
        });
        return;
      }
      setState((current) => ({
        ...current,
        status: current.user ? 'expired' : 'anonymous',
        errorCode: isApiError(error) ? error.code : 'NETWORK',
      }));
    }
  }, []);

  /** Overlapping callers (mount effects, cross-tab refresh events) share one session check. */
  const refresh = useCallback(() => {
    loading.current ??= load().finally(() => {
      loading.current = null;
    });
    return loading.current;
  }, [load]);

  useEffect(() => {
    if (state.status === 'authenticated' && state.user?.id) {
      void syncAuthenticatedAnalyticsPreference().catch(() => undefined);
    }
  }, [state.status, state.user?.id]);

  useEffect(() => {
    void refresh();
    return subscribeAuthEvents((event) => {
      if (event.type === 'session-cleared') {
        dropClientAuthState();
        void resetAnalyticsAfterLogout();
        setState({
          status: 'anonymous',
          user: null,
          challengeId: null,
          errorCode: 'REFRESH_REPLAYED',
        });
      }
      if (event.type === 'session-refreshed') {
        void refresh();
      }
    });
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await apiRequest<LoginResult>('/auth/login', {
      method: 'POST',
      body: { email, password },
      csrf: false,
      retry: false,
    });
    if (result.status === 'mfa_required') {
      setState({
        status: 'mfa_required',
        user: null,
        challengeId: result.challengeId,
        errorCode: null,
      });
      return result;
    }
    setState({
      status: statusFromUser(result.user),
      user: result.user,
      challengeId: null,
      errorCode: null,
    });
    await ensureCsrf().catch(() => undefined);
    return result;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', body: {}, csrf: true });
    } finally {
      clearClientAuthState();
      void resetAnalyticsAfterLogout();
      setState({
        status: 'anonymous',
        user: null,
        challengeId: null,
        errorCode: null,
      });
    }
  }, []);

  const logoutAll = useCallback(async () => {
    await apiRequest('/auth/logout-all', { method: 'POST', body: {}, csrf: true });
    clearClientAuthState();
    void resetAnalyticsAfterLogout();
    setState({
      status: 'anonymous',
      user: null,
      challengeId: null,
      errorCode: null,
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      refresh,
      login,
      logout,
      logoutAll,
      setChallenge: (challengeId: string) =>
        setState((current) => ({ ...current, challengeId, status: 'mfa_required' })),
      clearChallenge: () =>
        setState((current) => ({ ...current, challengeId: null })),
      listSessions: () => apiRequest<{ sessions: SessionRow[] }>('/auth/sessions'),
      revokeSession: (id: string) =>
        apiRequest(`/auth/sessions/${id}`, { method: 'DELETE', csrf: true }),
    }),
    [state, refresh, login, logout, logoutAll],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return value;
}
