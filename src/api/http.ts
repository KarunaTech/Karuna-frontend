import type { ApiErrorDto } from '../dto/common';
import { ApiError } from './errors';
import type { ApiRequest, Transport } from './transport';

export const API_BASE_PATH = '/api/v1';

function buildUrl(baseUrl: string, req: ApiRequest): string {
  const path = req.endpoint.path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = req.params[name];
    if (value === undefined) throw new Error(`Missing path parameter "${name}" for ${req.endpoint.id}`);
    return encodeURIComponent(value);
  });
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query ?? {})) {
    if (value === undefined || value === null) continue;
    for (const v of Array.isArray(value) ? value : [value]) search.append(key, String(v));
  }
  const qs = search.toString();
  return `${baseUrl.replace(/\/+$/, '')}${API_BASE_PATH}${path}${qs ? `?${qs}` : ''}`;
}

async function toApiError(res: Response): Promise<ApiError> {
  const text = await res.text().catch(() => '');
  try {
    const dto = JSON.parse(text) as Partial<ApiErrorDto>;
    if (dto && typeof dto.code === 'string') {
      return new ApiError(dto.status ?? res.status, dto.code as ApiError['code'], dto.message, dto.fieldErrors);
    }
  } catch {
    // not JSON
  }
  return new ApiError(res.status, 'INTERNAL', text || res.statusText || `HTTP ${res.status}`);
}

export function httpTransport(
  baseUrl: string,
  getToken: () => string | null,
  getDeviceId: () => string,
): Transport {
  return async (req) => {
    const headers = new Headers({ Accept: 'application/json', 'X-Device-Id': getDeviceId() });
    const token = getToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const init: RequestInit = { method: req.endpoint.method, headers };
    if (req.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      init.body = JSON.stringify(req.body);
    }
    let res: Response;
    try {
      res = await fetch(buildUrl(baseUrl, req), init);
    } catch (e) {
      throw new ApiError(0, 'NETWORK', e instanceof Error ? e.message : 'Network error');
    }
    if (!res.ok) throw await toApiError(res);
    const text = await res.text();
    return text ? (JSON.parse(text) as unknown) : undefined;
  };
}
