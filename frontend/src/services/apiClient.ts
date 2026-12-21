export const API_URL = import.meta.env.VITE_API_URL || "/api";

const TOKEN_KEY = "smartreco_token";

export function getAuthToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearAuthToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  const { auth = false, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);

  if (!mergedHeaders.has("Content-Type") && rest.body) {
    mergedHeaders.set("Content-Type", "application/json");
  }

  if (auth) {
    const token = getAuthToken();
    if (!token) {
      throw new ApiError("Please sign in to continue.", 401);
    }
    mergedHeaders.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...rest,
      headers: mergedHeaders,
    });
  } catch {
    throw new ApiError(
      "Cannot connect to the SmartReco AI backend server. Ensure FastAPI is running on port 8000.",
      0
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : null;

  if (!response.ok) {
    const fallbackMessage =
      response.status >= 502 && !contentType.includes("application/json")
        ? "Backend server is unreachable on http://127.0.0.1:8000. Start uvicorn on port 8000 and try again."
        : "Request failed. Please try again.";
    const detail =
      data && typeof data.detail === "string" ? data.detail : fallbackMessage;
    if (response.status === 401 && auth) {
      clearAuthToken();
    }
    throw new ApiError(detail, response.status);
  }

  return data as T;
}
