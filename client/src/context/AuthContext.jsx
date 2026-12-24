import { useCallback, createContext, useContext, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { toast } from 'react-toastify';
import api, { SESSION_EXPIRED_EVENT, TOKEN_KEY, USER_KEY } from '../services/api';

const AuthContext = createContext(null);

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY));
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(getStoredUser);

  // When the API rejects the stored token (expired, revoked, or account disabled),
  // drop the session so protected routes redirect to the login page.
  useEffect(() => {
    const handleExpired = (event) => {
      setUser((current) => {
        if (current) toast.info(event.detail || 'Your session has ended. Please sign in again.', { toastId: 'session-expired' });
        return null;
      });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpired);
  }, []);

  const saveSession = useCallback(({ token, user: authenticatedUser }) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(authenticatedUser));
    setUser(authenticatedUser);
  }, []);

  const updateUser = useCallback((updatedUser) => {
    setUser((currentUser) => {
      const nextUser = updatedUser ? { ...currentUser, ...updatedUser } : currentUser;
      localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
      return nextUser;
    });
  }, []);

  const login = useCallback(async (credentials) => {
    const { data } = await api.post('/auth/login', credentials);
    saveSession(data.data);
    return data;
  }, [saveSession]);

  // Registration does not sign the user in: the account must be verified by email first.
  const register = useCallback(async (details) => {
    const { data } = await api.post('/auth/register', details);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // local logout still succeeds
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  }, []);

  // Revokes every token issued to this account, including the one on this device.
  const logoutEverywhere = useCallback(async () => {
    await api.post('/auth/logout-all');
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, login, register, logout, logoutEverywhere, updateUser }), [user, login, register, logout, logoutEverywhere, updateUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

AuthProvider.propTypes = {
  children: PropTypes.node.isRequired
};

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs with its provider.
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
};
