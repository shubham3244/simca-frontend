import { env } from "../config/env";
import type { ApiErrorResponse } from "../types/api.types";

const BASE_URL = env.API_BASE_URL;

// A 401 on these endpoints is a genuine auth failure (or would loop), so we
// never try to refresh-and-replay them. Everything else, a 401 means the
// 15-minute access token expired — refresh once and replay.
const NO_REFRESH = [
  '/auth/refresh',
  '/auth/login',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
];

// Single in-flight refresh shared across concurrent 401s, so a burst of
// requests triggers ONE POST /auth/refresh, not one per request.
let refreshPromise: Promise<boolean> | null = null;

function attemptRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true',
      },
      credentials: 'include',
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  allowRefresh = true,
): Promise<T> {
  const headers: HeadersInit = {
    'Content-Type': "application/json",
    // ngrok free tier shows an interstitial HTML warning page on first request
    // to a new subdomain. Browsers click through but fetch() can't — so the
    // FE sees the warning HTML instead of JSON and throws "Failed to fetch".
    // This header tells ngrok to skip the warning. No-op when not using ngrok.
    'ngrok-skip-browser-warning': 'true',
    ...options.headers,
  };
  const config: RequestInit = {
    ...options,
    headers,
    credentials: "include", // sends HttpOnly cookies automatically
  };
  const response = await fetch(`${BASE_URL}${endpoint}`, config);

  // Access token expired (15-min TTL): silently rotate it via the refresh
  // cookie and replay the request ONCE. The guard rejects pre-handler, so the
  // first attempt had no side effect — safe to replay POST/PATCH too. If the
  // refresh fails (refresh token also dead), fall through and throw the 401 so
  // the caller logs the user out.
  const path = endpoint.split('?')[0]; // exact-match the route, ignore querystring
  if (
    response.status === 401 &&
    allowRefresh &&
    !NO_REFRESH.includes(path)
  ) {
    const refreshed = await attemptRefresh();
    if (refreshed) {
      return request<T>(endpoint, options, false);
    }
  }

  if (!response.ok) {
    const error: ApiErrorResponse = await response.json().catch(() => ({
      statusCode: response.status,
      error:      response.statusText || "Unknown Error",
      message:    response.statusText || "Something went wrong",
    }));
    throw error;
  }
  // Handle 204 No Content
  if (response.status === 204) {
    return {} as T;
  }
  return response.json();
}
export const apiClient = {
  get<T>(endpoint: string, options?: RequestInit) {
    return request<T>(endpoint, { ...options, method: "GET" });
  },
  post<T>(endpoint: string, body?: unknown, options?: RequestInit) {
    return request<T>(endpoint, {
      ...options,
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    });
  },

  delete<T>(endpoint:string,options?:RequestInit){
    return request<T>(endpoint,{
        ...options,
        method:'DELETE',

    })
  },
  patch<T>(endpoint:string,body?:unknown ,options?:RequestInit){
return request<T>(endpoint,{
    ...options,
    method:'PATCH',
    body: body?JSON.stringify(body):undefined
})
  },
    put<T>(endpoint:string,body?:unknown ,options?:RequestInit){
return request<T>(endpoint,{
    ...options,
    method:'PUT',
    body: body?JSON.stringify(body):undefined
})
  }
};
