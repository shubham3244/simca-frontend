import { env } from "../config/env";
import type { ApiErrorResponse } from "../types/api.types";

const BASE_URL = env.API_BASE_URL;

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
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

  if (!response.ok) {
    const error: ApiErrorResponse = await response.json().catch(() => ({
      statusCode: response.status,
      error:      response.statusText || "Unknown Error",
      message:    response.statusText || "Something went wrong",
    }));
    throw error;
  }
  // Handle 204 No Content
  if (response.status ===204) {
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
