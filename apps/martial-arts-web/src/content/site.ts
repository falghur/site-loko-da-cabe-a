export interface Modality { slug: string; name: string; summary: string; description: string }
export interface Instructor { name: string; biography: string }
export interface ClassSchedule { modality: string; day: string; time: string }
export interface GalleryImage { src: string; alt: string; width: number; height: number }
export interface SchoolContent {
  identity: { name: string; provisional: boolean };
  institutional: { introduction: string; philosophy: string; values: string[] };
  modalities: Modality[];
  instructors: Instructor[];
  schedules: ClassSchedule[];
  gallery: GalleryImage[];
  contact: { telephone?: string; email?: string; address?: string };
  experimentalClass: { available: boolean; information?: string };
}
export const school: SchoolContent = {
  identity: { name: 'Escola / Artes Marciais', provisional: true },
  institutional: { introduction: 'Informações sobre a escola serão apresentadas após confirmação.', philosophy: 'A filosofia e a forma de ensino serão apresentadas após confirmação.', values: [] },
  modalities: [], instructors: [], schedules: [], gallery: [], contact: {}, experimentalClass: { available: false },
};
