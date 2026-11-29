import { school } from './site';
/** Public routes eligible for a future sitemap after real content and indexing are approved. */
export const sitemapPaths = ['/', '/sobre/', '/modalidades/', '/professores/', '/horarios/', '/galeria/', '/contato/', ...school.modalities.map(item => `/modalidades/${item.slug}/`)];
export function publicOrigin(value: string | undefined): URL | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) return undefined;
    return url;
  } catch { return undefined; }
}
