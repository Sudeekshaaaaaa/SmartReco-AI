import type { AuthResponse, UserData, UserProfileUpdateInput } from "../types";
import { apiRequest, clearAuthToken, setAuthToken } from "./apiClient";

export async function login(
  email: string,
  password: string
): Promise<AuthResponse> {
  const data = await apiRequest<AuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
    }),
  });
  setAuthToken(data.access_token);
  return data;
}

export async function register(
  fullName: string,
  email: string,
  password: string
): Promise<UserData> {
  return apiRequest<UserData>("/auth/register", {
    method: "POST",
    body: JSON.stringify({
      full_name: fullName.trim(),
      email: email.trim().toLowerCase(),
      password,
    }),
  });
}

export async function fetchCurrentUser(): Promise<UserData> {
  return apiRequest<UserData>("/auth/me", {
    method: "GET",
    auth: true,
  });
}

export async function updateProfile(
  payload: UserProfileUpdateInput
): Promise<UserData> {
  return apiRequest<UserData>("/auth/me", {
    method: "PUT",
    auth: true,
    body: JSON.stringify(payload),
  });
}

export async function logoutApi(): Promise<void> {
  try {
    await apiRequest<{ message: string }>("/auth/logout", {
      method: "POST",
      auth: true,
    });
  } catch {
    // Always clear client session even if token already expired
  } finally {
    clearAuthToken();
  }
}
