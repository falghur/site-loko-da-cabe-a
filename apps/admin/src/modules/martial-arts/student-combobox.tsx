import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { adminRequest } from '../../lib/auth-api';

const student = z.object({ id: z.uuid(), fullName: z.string(), preferredName: z.string().nullable() });
type Student = z.infer<typeof student>;
const result = z.object({ items: z.array(student) });
const identifier = (item: Student) => [item.preferredName, 'Cadastro ' + item.id.slice(0, 8)].filter(Boolean).join(' · ');

export function StudentCombobox({ organizationId, userId, value, onChange }: {
  organizationId: string;
  userId: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Student | null>(null);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const selection = selected?.id === value ? selected : null;
  const query = useQuery({
    queryKey: ['school', userId, organizationId, 'student-combobox', search.trim()],
    enabled: open && !selection,
    queryFn: async ({ signal }) => result.parse(await (await adminRequest(
      `/admin/martial-arts/${organizationId}/students?` + new URLSearchParams({ search: search.trim() }), { signal },
    )).json()),
  });
  const options = query.data?.items ?? [];
  const expanded = open && !selection;
  const select = (item: Student) => {
    setSelected(item);
    setSearch('');
    setOpen(false);
    onChange(item.id);
  };

  return <div className="school-student-combobox">
    <label htmlFor={id}>Aluno</label>
    <input id={id} role="combobox" autoComplete="off" maxLength={100}
      aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? id + '-options' : undefined}
      aria-activedescendant={expanded && options[cursor] ? id + '-' + cursor : undefined}
      aria-required="true" required={!selection} placeholder="Busque pelo nome"
      value={selection ? selection.fullName + ' · ' + identifier(selection) : search}
      onFocus={event => { setOpen(true); if (selection) event.currentTarget.select(); }} onBlur={() => setOpen(false)}
      onChange={event => {
        if (selection) onChange('');
        setSearch(event.currentTarget.value);
        setCursor(-1);
        setOpen(true);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') { setOpen(false); return; }
        if (selection) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setOpen(true);
          if (options.length) setCursor(index => event.key === 'ArrowDown'
            ? (index + 1) % options.length : index <= 0 ? options.length - 1 : index - 1);
        }
        if (event.key === 'Enter' && expanded) {
          event.preventDefault();
          if (options[cursor]) select(options[cursor]);
        }
      }}/>
    {selection && <button className="button" type="button" onClick={() => {
      onChange('');
      setSearch('');
      setCursor(-1);
      document.getElementById(id)?.focus();
    }}>Limpar aluno</button>}
    {expanded && <div className="school-student-options">
      <ul id={id + '-options'} role="listbox" aria-label="Resultados de alunos">
        {options.map((item, index) => <li key={item.id} id={id + '-' + index}
          role="option" aria-selected={index === cursor}
          onMouseDown={event => event.preventDefault()} onClick={() => select(item)}>
          <strong>{item.fullName}</strong><small>{identifier(item)}</small>
        </li>)}
      </ul>
      <div role="status">
        {query.isPending ? 'Buscando alunos…' : query.isError ? 'Não foi possível buscar alunos.'
          : !options.length ? 'Nenhum aluno encontrado.' : query.data?.items.length === 20 ? 'Refine a busca para encontrar outros alunos.' : ''}
      </div>
    </div>}
  </div>;
}
