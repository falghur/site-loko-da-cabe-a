import { z } from 'zod';
import { organization } from './live';

const cents = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(z.number().int().nonnegative());
const product = z.object({
  name: z.string(),
  slug: z.string(),
  summary: z.string(),
  description: z.string(),
  priceCents: cents,
  category: z.string(),
  disciplines: z.array(z.object({ id: z.uuid(), name: z.string() })),
  publicOrderable: z.boolean(),
  photos: z.array(z.object({
    id: z.uuid(), alt: z.string(), width: z.number().int().positive(), height: z.number().int().positive(),
    sellableId: z.uuid().nullable(),
  })),
  variations: z.array(z.object({
    id: z.uuid(),
    attributes: z.record(z.string(), z.string()),
    priceCents: cents,
    status: z.enum(['out', 'low', 'available']),
  })),
});
const listing = z.object({ items: z.array(product), hasNext: z.boolean() });

export const brl = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value / 100);

async function readStore<T>(schema: z.ZodType<T>, path: string, params = new URLSearchParams()) {
  const org = organization();
  if (!org) return null;
  const url = new URL('/public/martial-arts/store/' + path, process.env.MARTIAL_ARTS_PUBLIC_API_ORIGIN ?? 'http://api:3000');
  url.search = params.toString();
  url.searchParams.set('organization', org);
  const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3500) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Loja indisponível.');
  return schema.parse(await response.json());
}

export const loadProducts = (search: string, page: number, category: string, discipline = '') => {
  const params = new URLSearchParams({ search, page: String(page) });
  const selected = z.uuid().safeParse(category);
  if (selected.success) params.set('category', selected.data);
  const selectedDiscipline = z.uuid().safeParse(discipline);
  if (selectedDiscipline.success) params.set('discipline', selectedDiscipline.data);
  return readStore(listing, 'products', params);
};
export const loadCategories = () => readStore(z.array(z.object({ id: z.uuid(), name: z.string() })), 'categories');
export const loadDisciplines = () => readStore(z.array(z.object({ id: z.uuid(), name: z.string() })), 'disciplines');
export const loadProduct = (slug: string) => readStore(product, 'products/' + encodeURIComponent(slug));
