"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import { useRouter } from "next/navigation";
import {
  login as loginAPI,
  register as registerAPI,
  getCurrentUser,
  refreshAccessToken,
} from "@/lib/api";
import logger from "@/lib/logger";

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  // Wrap a promise with a timeout so the app never hangs on a sleeping backend
  const withTimeout = (promise, ms = 10000) =>
    Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Request timed out")), ms),
      ),
    ]);

  // Check and load user on mount
  const initializeAuth = useCallback(async () => {
    setLoading(true);
    const accessToken = localStorage.getItem("accessToken");

    if (!accessToken) {
      setLoading(false);
      return;
    }

    // Immediately show cached user so the app isn't stuck on a spinner
    const cachedUser = localStorage.getItem("user");
    if (cachedUser) {
      try {
        setUser(JSON.parse(cachedUser));
      } catch (_) {
        /* corrupt cache - ignore */
      }
    }

    try {
      const userData = await withTimeout(getCurrentUser(accessToken));
      const quotaInfo = await withTimeout(fetchQuotaInfo(accessToken));
      const fullUser = { ...userData, ...quotaInfo };
      setUser(fullUser);
      localStorage.setItem("user", JSON.stringify(fullUser));
    } catch (error) {
      // If we already set a cached user above, don't blow it away -
      // just try a token refresh in case the access token expired.
      const refreshToken = localStorage.getItem("refreshToken");
      if (refreshToken) {
        try {
          const { access } = await withTimeout(
            refreshAccessToken(refreshToken),
          );
          localStorage.setItem("accessToken", access);
          const refreshedUser = await withTimeout(getCurrentUser(access));
          const quotaInfo = await withTimeout(fetchQuotaInfo(access));
          const fullUser = { ...refreshedUser, ...quotaInfo };
          setUser(fullUser);
          localStorage.setItem("user", JSON.stringify(fullUser));
        } catch (refreshError) {
          logger.error("Token refresh failed:", refreshError);
          // Only log out if we have NO cached user to fall back on
          if (!cachedUser) logout();
        }
      } else if (!cachedUser) {
        logout();
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  // Warm the backend so kids don't hit a 30s cold-start on their first tap.
  // Fires on load (overlaps the splash) and keeps it warm while the app is open.
  useEffect(() => {
    const API_URL =
      process.env.NEXT_PUBLIC_API_URL ||
      "https://cbc-backend-production-c82c8087.up.railway.app/api";
    const ping = () =>
      fetch(`${API_URL}/health/`, { cache: "no-store" }).catch(() => {});
    ping();
    const id = setInterval(ping, 4 * 60 * 1000); // every 4 minutes
    return () => clearInterval(id);
  }, []);

  // Fetch user quota info
  const fetchQuotaInfo = async (token) => {
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/credits/status/`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (response.ok) {
        const quotaData = await response.json();
        return quotaData;
      }
    } catch (error) {
      logger.error("Failed to fetch quota:", error);
    }
    return null;
  };
  // Redirect based on role after login/register
  const redirectByRole = (userData) => {
    if (!userData) return "/login";

    const isStaff = userData.is_superuser || userData.is_staff ||
      ["admin", "superadmin", "super_admin"].includes(userData.role);
    if (!isStaff && userData.status && userData.status !== "active") {
      return "/account-status";
    }

    if (userData.role === "teacher") {
      return "/facilitator";
    }

    if (
      userData.is_superuser ||
      userData.is_staff ||
      userData.role === "admin" ||
      userData.role === "super_admin" ||
      userData.role === "superadmin" ||
      userData.role === "school_admin"
    ) {
      return "/admin";
    } else {
      return "/dashboard";
    }
  };

  const login = async (credentials) => {
    try {
      const data = await loginAPI(credentials);

      localStorage.setItem("accessToken", data.tokens.access);
      localStorage.setItem("refreshToken", data.tokens.refresh);

      // Fetch full user data
      // Fetch full user data
      const userData = await getCurrentUser(data.tokens.access);
      const quotaInfo = await fetchQuotaInfo(data.tokens.access);

      const fullUser = { ...userData, ...quotaInfo };
      setUser(fullUser);
      localStorage.setItem("user", JSON.stringify(fullUser)); // SAVE TO LOCALSTORAGE

      // Route based on role - replace so back button doesn't return to login
      const redirectPath = redirectByRole(fullUser);
      router.replace(redirectPath);

      return { success: true };
    } catch (error) {
      logger.error("Login error:", error);
      return { success: false, error: error.message || "Login failed" };
    }
  };

  // Finish any sign-in that ended with StadiSpace tokens (Google, Microsoft).
  const completeSignIn = async ({ access, refresh }) => {
    localStorage.setItem("accessToken", access);
    localStorage.setItem("refreshToken", refresh);
    const userData = await getCurrentUser(access);
    const quotaInfo = await fetchQuotaInfo(access);
    const fullUser = { ...userData, ...quotaInfo };
    setUser(fullUser);
    localStorage.setItem("user", JSON.stringify(fullUser));
    // A new learner from Google/Microsoft has no grade yet - /welcome asks.
    const path = redirectByRole(fullUser);
    router.replace(path === "/dashboard" && !fullUser.grade ? "/welcome" : path);
    return fullUser;
  };

  const register = async (userData) => {
    try {
      const data = await registerAPI(userData);

      localStorage.setItem("accessToken", data.tokens.access);
      localStorage.setItem("refreshToken", data.tokens.refresh);

      const fullUser = await getCurrentUser(data.tokens.access);
      setUser(fullUser);

      localStorage.setItem("user", JSON.stringify(fullUser));
      // New email accounts must verify first; everyone else to their home.
      if (fullUser.status && fullUser.status !== "active") {
        router.replace("/account-status");
      } else if (!fullUser.role || fullUser.role === "student") {
        router.replace("/welcome");
      } else {
        router.replace(redirectByRole(fullUser));
      }

      return { success: true };
    } catch (error) {
      logger.error("Register error:", error);
      return { success: false, error: error.message || "Registration failed" };
    }
  };

  const logout = () => {
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
    localStorage.removeItem("user");
    localStorage.removeItem("ss-student-view");
    setUser(null);
    window.location.href = "/login"; // hard redirect - bypasses competing router calls
  };

  const value = {
    user,
    loading,
    login,
    completeSignIn,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
