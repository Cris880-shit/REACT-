import { message } from 'antd';

const API_BASE_URL = 'http://localhost:3001';

export type ApiClientOptions = Omit<RequestInit, 'body'> & {
  silent?: boolean;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type JsonBody = any;

function buildHeaders(body: BodyInit | undefined, options: ApiClientOptions): HeadersInit {
  const token = localStorage.getItem('token');
  return {
    ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
}

function serializeBody(body: BodyInit | JsonBody | undefined): BodyInit | undefined {
  if (body === undefined) return undefined;
  if (body instanceof FormData || typeof body === 'string') return body;
  return JSON.stringify(body);
}

async function request<T>(path: string, options: ApiClientOptions & { body?: BodyInit | JsonBody } = {}): Promise<T | null> {
  const { silent, body, ...fetchOptions } = options;
  const serializedBody = serializeBody(body);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...fetchOptions,
    body: serializedBody,
    headers: buildHeaders(serializedBody, options),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorMessage = data?.error || data?.message || `请求失败 (${response.status})`;
    if (!silent) message.error(errorMessage);
    if (response.status === 401 || response.status === 403) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.dispatchEvent(new Event('auth-expired'));
      return null;
    }
    throw new Error(errorMessage);
  }

  return data as T;
}

async function requestBlob(path: string, options: ApiClientOptions = {}): Promise<Blob> {
  const { silent, ...fetchOptions } = options;
  const token = localStorage.getItem('token');

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...fetchOptions,
    method: 'GET',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(fetchOptions.headers || {}),
    },
  });

  if (!response.ok) {
    const errorMessage = `请求失败 (${response.status})`;
    if (!silent) message.error(errorMessage);
    throw new Error(errorMessage);
  }

  return response.blob();
}

export const apiClient = {
  get: <T>(path: string, options?: ApiClientOptions) => request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: BodyInit | JsonBody, options?: ApiClientOptions) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: BodyInit | JsonBody, options?: ApiClientOptions) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  delete: <T>(path: string, options?: ApiClientOptions) => request<T>(path, { ...options, method: 'DELETE' }),
  getBlob: (path: string, options?: ApiClientOptions) => requestBlob(path, options),
};

/** @deprecated 请使用 apiClient */
export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T | null> {
  return apiClient.get<T>(path, options);
}

/** @deprecated 请使用 apiClient */
export async function apiRequestWithAuthGuard<T>(path: string, options: RequestInit = {}): Promise<T | null> {
  try {
    const method = (options.method || 'GET').toUpperCase();
    const body = options.body as JsonBody | undefined;
    if (method === 'GET') return apiClient.get<T>(path, options);
    if (method === 'POST') return apiClient.post<T>(path, body, options);
    if (method === 'PUT') return apiClient.put<T>(path, body, options);
    if (method === 'DELETE') return apiClient.delete<T>(path, options);
    return request<T>(path, options);
  } catch {
    return null;
  }
}
