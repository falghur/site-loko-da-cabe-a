import { loadProducts } from './store';

// Public API pages always contain at most 20 products. Reuse the same
// response for the two halves and for the last-page calculation.
export async function storePages(search:string, category:string, discipline:string, page:number, size:number) {
  const requests = new Map<number, ReturnType<typeof loadProducts>>();
  const read = (number:number) => {
    const pending = requests.get(number) ?? loadProducts(search, number, category, discipline);
    requests.set(number, pending);
    return pending;
  };
  const offset = (page - 1) * size;
  const first = Math.floor(offset / 20) + 1;
  const result = await read(first);
  if (!result) return null;
  const next = size === 40 && result.hasNext ? await read(first + 1) : null;
  const items = [...result.items, ...(next?.items ?? [])].slice(offset % 20, offset % 20 + size);
  const hasNext = next?.hasNext ?? (result.hasNext || result.items.length > offset % 20 + size);
  if (!items.length) return {items, hasNext, total:undefined};
  let low = first;
  let high = 10000;
  try {
    let probe = first;
    while (low < high) {
      const data = await read(probe);
      if (!data) return {items, hasNext, total:undefined};
      if (!data.items.length) high = probe - 1;
      else if (data.hasNext) low = probe + 1;
      else { low = probe; break; }
      probe = high === 10000 ? Math.min(high, probe * 2) : Math.floor((low + high) / 2);
    }
    const last = await read(low);
    return {items, hasNext, total:last ? Math.ceil(((low - 1) * 20 + last.items.length) / size) : undefined};
  } catch {
    // Keep the current results and previous/next links if a count probe fails.
    return {items, hasNext, total:undefined};
  }
}
