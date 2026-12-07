import type { PageResponse } from '../dto';

/** Slices `items` into the requested page (query values may arrive as strings). Defaults: page 0, size 20, max 100. */
export function paginate<T>(items: T[], query?: { page?: unknown; size?: unknown }): PageResponse<T> {
  const page = Math.max(0, Math.floor(Number(query?.page ?? 0)) || 0);
  const size = Math.min(100, Math.max(1, Math.floor(Number(query?.size ?? 20)) || 20));
  return { items: items.slice(page * size, (page + 1) * size), page, size, total: items.length };
}
