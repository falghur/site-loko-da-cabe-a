import type { Content } from './live';

export function isPublicClassName(name: string) {
  return !/^demo(?:\b|[_-])/i.test(name.trim());
}

export function publicClasses(schedule: Content['schedule']) {
  const classes = new Map<string, Content['schedule']>();
  for (const slot of schedule) {
    if (!isPublicClassName(slot.class)) continue;
    const current = classes.get(slot.classId);
    if (current) current.push(slot);
    else classes.set(slot.classId, [slot]);
  }
  return [...classes.values()].map(slots => ({
    classId: slots[0].classId,
    name: slots[0].class,
    discipline: slots[0].discipline,
    slots: slots.sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.startsAt.localeCompare(b.startsAt)),
  }));
}

export const days = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
