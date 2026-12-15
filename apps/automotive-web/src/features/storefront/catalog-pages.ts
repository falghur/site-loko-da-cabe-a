import { liveInventory } from "../catalog/live";

// The public API exposes hasMore, but no total. Locate the last non-empty
// page with exponential then binary search, keeping the active filters.
export async function catalogPages(filters: Record<string, string>, page: number, hasMore: boolean) {
  if (!hasMore) return page;
  const limit = 10_000;
  let low = page + 1;
  let high = limit;
  let probe = Math.min(limit, Math.max(4, page * 2));
  while (low < high) {
    const result = await liveInventory.list({ ...filters, page: String(probe) });
    if (result.state !== "ready") return undefined;
    if (!result.data.items.length) high = probe - 1;
    else if (!result.data.hasMore) return probe;
    else low = probe + 1;
    probe = high === limit ? Math.min(limit, probe * 2) : Math.floor((low + high) / 2);
  }
  return Math.min(low, limit);
}
