import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, tokenStore } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState({ user: null, organization: null, loading: Boolean(tokenStore.get()) });

  const logout = useCallback(() => {
    tokenStore.clear();
    queryClient.clear();
    setState({ user: null, organization: null, loading: false });
  }, [queryClient]);

  useEffect(() => {
    if (!tokenStore.get()) return;
    api
      .get('/auth/me')
      .then(({ data }) => setState({ user: data.user, organization: data.organization, loading: false }))
      .catch(() => logout());
  }, [logout]);

  useEffect(() => {
    window.addEventListener('claimlens:logout', logout);
    return () => window.removeEventListener('claimlens:logout', logout);
  }, [logout]);

  const applySession = useCallback((data) => {
    tokenStore.set(data.token);
    setState({ user: data.user, organization: data.organization, loading: false });
  }, []);

  const login = useCallback(
    async (email, password) => applySession((await api.post('/auth/login', { email, password })).data),
    [applySession],
  );

  const register = useCallback(async (payload) => applySession((await api.post('/auth/register', payload)).data), [applySession]);

  const setOrganization = useCallback((organization) => setState((s) => ({ ...s, organization })), []);

  const value = useMemo(() => {
    const role = state.user?.role;
    return {
      ...state,
      login,
      register,
      logout,
      setOrganization,
      isReviewer: role === 'manager' || role === 'admin',
      isAdmin: role === 'admin',
    };
  }, [state, login, register, logout, setOrganization]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
