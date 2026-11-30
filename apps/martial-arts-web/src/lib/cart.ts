import { z } from 'zod';

const line = z.object({
  id: z.uuid(),
  label: z.string().max(5000),
  cents: z.number().int().nonnegative(),
  quantity: z.number().int().min(1).max(10000),
});
const schema = z.object({ key: z.uuidv4(), items: z.array(line).max(50) });
export type CartLine = z.infer<typeof line>;
const storageKey = 'martial-arts-store-cart';

export type CartMode = 'cart' | 'reservation' | 'inquiry';
const keyFor = (mode: CartMode) => mode === 'inquiry' ? storageKey + '-inquiry' : storageKey;
const storage = (mode: CartMode) => mode === 'cart' ? localStorage : sessionStorage;

export function readCart(mode: CartMode = 'cart'): z.infer<typeof schema> {
  try {
    return schema.parse(JSON.parse(storage(mode).getItem(keyFor(mode)) ?? 'null'));
  } catch {
    return { key: crypto.randomUUID(), items: [] };
  }
}

export function saveCart(items: CartLine[], mode: CartMode = 'cart') {
  const cart = { key: crypto.randomUUID(), items };
  storage(mode).setItem(keyFor(mode), JSON.stringify(cart));
  return cart;
}
