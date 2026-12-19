import React, { createContext, useContext, useState, useEffect } from 'react';
import type { User } from '../types';
import { authService, getApiErrorMessage } from '../services/api';

interface AuthContextType {
  user: User | null;
  login: (token: string, user: User) => void;
  logout: () => void;
  isLoading: boolean;
  authError: string | null;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  login: () => {},
  logout: () => {},
  isLoading: true,
  authError: null,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const handleUnauthorized = () => {
      if (active) {
        setUser(null);
        setAuthError('Your session has expired. Please sign in again.');
      }
    };

    window.addEventListener('civic:unauthorized', handleUnauthorized);

    const restoreSession = async () => {
      const savedUser = localStorage.getItem('civic_user');
      const token = localStorage.getItem('civic_token');

      if (!token) {
        if (savedUser) localStorage.removeItem('civic_user');
        if (active) setIsLoading(false);
        return;
      }

      // Do not optimistically trust localStorage user role before server verification
      try {
        const verifiedUser = await authService.getMe();
        if (active) {
          localStorage.setItem('civic_user', JSON.stringify(verifiedUser));
          setUser(verifiedUser);
          setAuthError(null);
        }
      } catch (err: any) {
        if (err?.response?.status === 401) {
          authService.logout();
          if (active) {
            setUser(null);
            setAuthError(null);
          }
        } else if (active) {
          setAuthError(
            getApiErrorMessage(err, 'Unable to verify session right now. Please try again.')
          );
          // Fallback only if JSON is valid and outage is transient (non-401)
          if (savedUser) {
            try {
              const parsed = JSON.parse(savedUser);
              if (parsed && typeof parsed.email === 'string' && typeof parsed.role === 'string') {
                setUser(parsed);
              }
            } catch {
              localStorage.removeItem('civic_user');
            }
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    restoreSession();
    return () => {
      active = false;
      window.removeEventListener('civic:unauthorized', handleUnauthorized);
    };
  }, []);

  const login = (token: string, userData: User) => {
    localStorage.setItem('civic_token', token);
    localStorage.setItem('civic_user', JSON.stringify(userData));
    setUser(userData);
    setAuthError(null);
  };

  const logout = () => {
    authService.logout();
    setUser(null);
    setAuthError(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, isLoading, authError }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
