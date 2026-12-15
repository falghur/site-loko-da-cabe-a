import { z } from 'zod';
import { organization, type Content } from './live';
import shield from '../components/bukan/shield.webp';

export const modalities = [
  { path:'kung-fu', slug:'shen-zhen-tao', name:'Kung Fu Shen Zhen Tao', logo:'/branding/shen-zhen-tao-symbol-dark.webp' },
  { path:'krav-maga', slug:'krav-maga-bukan', name:'Krav Maga Bukan', logo:shield.src },
] as const;
export type Modality = typeof modalities[number];

const publishedEvent = z.object({
  id:z.uuid(), name:z.string(), description:z.string(), eventType:z.string(),
  startsAt:z.iso.datetime({offset:true}), endsAt:z.iso.datetime({offset:true}),
  timezone:z.string(), location:z.string(), paid:z.boolean(), priceCents:z.number().int(),
  audience:z.enum(['adult','child','all']), discipline:z.enum(['shen-zhen-tao','krav-maga-bukan']).nullable(),
  status:z.enum(['upcoming','ongoing','past']), canRegister:z.boolean(), participationNotes:z.string(),
  photoIds:z.array(z.uuid()), videoIds:z.array(z.uuid()),
});
export type SchoolEvent = z.infer<typeof publishedEvent>;
export async function loadEvents(): Promise<SchoolEvent[] | null> {
  const org = organization();
  if (!org) return [];
  try {
    const url = new URL(`/public/martial-arts/${org}/events`, process.env.MARTIAL_ARTS_PUBLIC_API_ORIGIN ?? 'http://api:3000');
    const response = await fetch(url, {cache:'no-store', redirect:'error', signal:AbortSignal.timeout(3500)});
    if (!response.ok) return null;
    const result = z.object({items:z.array(publishedEvent)}).safeParse(await response.json());
    return result.success ? result.data.items : null;
  } catch { return null; }
}

export function byModality(items: SchoolEvent[], modality: Modality) {
  const matching = items.filter(item => !item.discipline || item.discipline === modality.slug);
  const byStart = (a: SchoolEvent,b: SchoolEvent) => Date.parse(a.startsAt) - Date.parse(b.startsAt);
  return {
    upcoming:matching.filter(item => item.status !== 'past').sort(byStart),
    past:matching.filter(item => item.status === 'past').sort((a,b)=>-byStart(a,b)),
  };
}
export const statusLabel = { upcoming:'Programado', ongoing:'Em andamento', past:'Realizado' };
export function eventDate(item: SchoolEvent) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone:item.timezone || 'America/Sao_Paulo', dateStyle:'medium', timeStyle:'short',
  }).formatRange(new Date(item.startsAt), new Date(item.endsAt));
}
export function eventPhotos(item: SchoolEvent, gallery: Content['gallery']) {
  return item.photoIds.flatMap(id => gallery.filter(photo => photo.id === id));
}
