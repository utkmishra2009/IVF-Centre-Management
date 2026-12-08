import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { RoleId, User } from '../types/entities';
import { DEMO_PASSWORD, USERS, demoUserForRole } from '../data/reference';
import { can as canDo, moduleAccess, type Action, type ModuleKey } from '../config/permissions';
import { loadPrefs, savePrefs, setActor, writeAudit, type Prefs } from '../services/repository';

const SESSION_KEY = 'sofscript-ivf-session';

interface SessionState {
  user: User | null;
  role: RoleId;
  prefs: Prefs;
  login: (username: string, password: string, remember: boolean) => { ok: true } | { ok: false; error: string };
  logout: () => void;
  switchRole: (role: RoleId) => void;
  setPrefs: (p: Partial<Prefs>) => void;
  can: (action: Action) => boolean;
  access: (module: ModuleKey) => 'full' | 'view' | null;
}

const SessionContext = createContext<SessionState | null>(null);

function readStoredSession(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function storeSession(userId: string | null, remember: boolean) {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    if (userId) (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, userId);
  } catch {
    /* storage unavailable — session lives in memory only */
  }
}

/**
 * Simulated authentication. Credentials are checked against the fictional
 * demo accounts in the browser — this is NOT production-grade security.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    const id = readStoredSession();
    return USERS.find((u) => u.id === id) ?? null;
  });
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);

  useEffect(() => {
    if (user) setActor({ userId: user.id, roleId: user.roleId });
  }, [user]);

  const login = useCallback<SessionState['login']>((username, password, remember) => {
    const found = USERS.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
    if (!found) return { ok: false, error: 'No demo account with this username.' };
    if (!found.active) return { ok: false, error: 'This account is deactivated.' };
    if (password !== DEMO_PASSWORD) return { ok: false, error: 'Incorrect password. Demo password is shown on the login screen.' };
    setUser(found);
    setActor({ userId: found.id, roleId: found.roleId });
    storeSession(found.id, remember);
    setPrefsState(savePrefs({ rememberedUsername: remember ? found.username : '' }));
    void writeAudit('Session', found.id, 'Signed in', `${found.name} signed in as ${found.roleId}`);
    return { ok: true };
  }, []);

  const logout = useCallback(() => {
    if (user) void writeAudit('Session', user.id, 'Signed out', `${user.name} signed out`);
    setUser(null);
    storeSession(null, false);
  }, [user]);

  const switchRole = useCallback(
    (role: RoleId) => {
      const next = demoUserForRole(role);
      const remember = (() => {
        try {
          return !!localStorage.getItem(SESSION_KEY);
        } catch {
          return false;
        }
      })();
      setUser(next);
      setActor({ userId: next.id, roleId: next.roleId });
      storeSession(next.id, remember);
      void writeAudit('Session', next.id, 'Role switched (demo)', `Demo role switched to ${role} (${next.name})`);
    },
    [],
  );

  const setPrefs = useCallback((p: Partial<Prefs>) => setPrefsState(savePrefs(p)), []);

  const value = useMemo<SessionState>(() => {
    const role = user?.roleId ?? 'receptionist';
    return {
      user,
      role,
      prefs,
      login,
      logout,
      switchRole,
      setPrefs,
      can: (a) => !!user && canDo(role, a),
      access: (m) => (user ? moduleAccess(role, m) : null),
    };
  }, [user, prefs, login, logout, switchRole, setPrefs]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
