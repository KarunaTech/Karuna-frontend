import type { EndpointDef } from './endpoints';

/** One call to an endpoint, as handed to a transport. */
export interface ApiRequest {
  endpoint: EndpointDef;
  /** Values for the `{placeholders}` of `endpoint.path`. */
  params: Record<string, string>;
  /** Query string values (GET/DELETE). */
  query?: Record<string, unknown>;
  /** JSON body (POST/PUT/PATCH). */
  body?: unknown;
  /** Bearer token at call time; the mock backend resolves the session from it. */
  token: string | null;
  /** Device id at call time. */
  deviceId: string;
}

export type Transport = (req: ApiRequest) => Promise<unknown>;
