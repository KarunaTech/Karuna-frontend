// In-browser mock backend entry point. Handlers are registered per endpoint id (Task 4+).
// Pages never import this module; they use src/api only.
import { ApiError } from '../api/errors';
import type { ApiRequest, Transport } from '../api/transport';

/** Task 4 wraps this to build its context from `req.token` and `req.deviceId`. Handlers throw `ApiError`. */
export type Handler = (req: ApiRequest) => unknown | Promise<unknown>;

const handlers = new Map<string, Handler>();
let latencyMs = 150;

export function registerHandlers(map: Partial<Record<string, Handler>>): void {
  for (const [id, handler] of Object.entries(map)) if (handler) handlers.set(id, handler);
}

/** Removes every registered handler (tests). */
export function resetHandlers(): void {
  handlers.clear();
}

/** Simulated network latency of the mock transport; tests set 0. */
export function setMockLatency(ms: number): void {
  latencyMs = ms;
}

export const mockTransport: Transport = async (req) => {
  if (latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, latencyMs));
  const handler = handlers.get(req.endpoint.id);
  if (!handler) throw new ApiError(501, 'NOT_IMPLEMENTED', `No mock handler for ${req.endpoint.id}`);
  try {
    const result = await handler(req);
    return result === undefined ? undefined : structuredClone(result);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(500, 'INTERNAL', e instanceof Error ? e.message : String(e));
  }
};
