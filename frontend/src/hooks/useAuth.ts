import { useEffect, useState } from "react";
import { clearAuthToken, getAuthToken } from "../services/apiClient";
import {
  fetchCurrentUser,
  login as loginApi,
  logoutApi,
  register as registerApi,
} from "../services/authService";
import type { UserData } from "../types";

const REMEMBER_EMAIL_KEY = "smartreco_remembered_email";

function loadRememberedEmail(): string {
  try {
    return localStorage.getItem(REMEMBER_EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

export function useAuth() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [user, setUser] = useState<UserData | null>(null);
  const [sessionChecking, setSessionChecking] = useState<boolean>(() =>
    Boolean(getAuthToken())
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState<string>(() => loadRememberedEmail());
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState<boolean>(() =>
    Boolean(loadRememberedEmail())
  );
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // Restore active session on refresh if JWT exists
  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      return;
    }

    let cancelled = false;
    fetchCurrentUser()
      .then((currentUser) => {
        if (!cancelled) setUser(currentUser);
      })
      .catch(() => {
        clearAuthToken();
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setSessionChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const authenticate = async (
    event: React.FormEvent,
    onSuccess?: () => void
  ) => {
    event.preventDefault();
    setMessage("");

    if (mode === "register" && fullName.trim().length < 2) {
      setMessage("Please enter your full name.");
      return;
    }

    if (password.length < 8) {
      setMessage("Password must contain at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "register") {
        await registerApi(fullName, email, password);
      }
      const loginData = await loginApi(email, password);
      try {
        if (rememberMe && email.trim()) {
          localStorage.setItem(
            REMEMBER_EMAIL_KEY,
            email.trim().toLowerCase()
          );
        } else {
          localStorage.removeItem(REMEMBER_EMAIL_KEY);
        }
      } catch {
        // Ignore storage quota / privacy errors
      }
      setUser(loginData.user);
      setPassword("");
      setMessage("");
      onSuccess?.();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to connect to the server."
      );
    } finally {
      setLoading(false);
    }
  };

  const logout = async (onAfterLogout?: () => void) => {
    await logoutApi();
    setUser(null);
    setEmail(rememberMe ? loadRememberedEmail() : "");
    setPassword("");
    setFullName("");
    setMode("login");
    setMessage("");
    onAfterLogout?.();
  };

  return {
    mode,
    setMode,
    user,
    setUser,
    sessionChecking,
    fullName,
    setFullName,
    email,
    setEmail,
    password,
    setPassword,
    rememberMe,
    setRememberMe,
    loading,
    message,
    setMessage,
    authenticate,
    logout,
  };
}
