import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { authApi } from "../lib/api";
import { clearSessionToken, getSessionToken, saveSessionToken } from "../lib/session";
import type { AuthUser, LoginRequest, RegisterRequest } from "../types/api";

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (payload: LoginRequest) => Promise<void>;
  register: (payload: RegisterRequest) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const token = getSessionToken();
    if (!token) {
      setIsLoading(false);
    } else {
      authApi
        .me()
        .then((currentUser) => {
          if (active) setUser(currentUser);
        })
        .catch(() => {
          clearSessionToken();
          if (active) setUser(null);
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    }

    const onExpired = () => {
      setUser(null);
      setIsLoading(false);
    };
    window.addEventListener("walle:session-expired", onExpired);
    return () => {
      active = false;
      window.removeEventListener("walle:session-expired", onExpired);
    };
  }, []);

  const login = useCallback(async (payload: LoginRequest) => {
    const result = await authApi.login(payload);
    saveSessionToken(result.access_token);
    setUser(result.user);
  }, []);

  const register = useCallback(async (payload: RegisterRequest) => {
    const result = await authApi.register(payload);
    saveSessionToken(result.access_token);
    setUser(result.user);
  }, []);

  const logout = useCallback(() => {
    clearSessionToken();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, isLoading, login, register, logout }),
    [user, isLoading, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
