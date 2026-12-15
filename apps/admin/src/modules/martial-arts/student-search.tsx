import { useState } from "react";

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();
}

export function useStudentSearch() {
  const [text, setText] = useState("");
  const term = normalize(text);
  return {
    text: text.trim(),
    matches: (name: string) => !term || normalize(name).includes(term),
    field: (onSearch?: () => void) => (
      <label className="student-search">Buscar aluno
        <input type="search" maxLength={100} placeholder="Digite o nome do aluno" value={text}
          onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
          onChange={event => { setText(event.target.value); onSearch?.(); }} />
      </label>
    ),
    merge: (selected: string[], select: HTMLSelectElement) => {
      const visible = new Set(Array.from(select.options, option => option.value));
      return [...selected.filter(id => !visible.has(id)), ...Array.from(select.selectedOptions, option => option.value)];
    },
    reset: () => setText(""),
  };
}
