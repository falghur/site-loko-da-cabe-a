import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Gallery, Vehicle } from "./api";
import { useInventory } from "./context";

type PendingPhoto = { id: number; file: File; progress: number; error?: string };
const message = (error: unknown) => error instanceof Error ? error.message : "Não foi possível alterar a galeria.";

export default function VehicleGallery({ vehicle, onRevision }: {
  vehicle: Vehicle;
  onRevision?: (previous: number, result: Gallery) => void;
}) {
  const { api, key, allowed, invalidate } = useInventory();
  const cache = useQueryClient();
  const queryKey = [...key, "gallery", vehicle.id];
  const query = useQuery({ queryKey, queryFn: ({ signal }) => api.gallery(vehicle.id, signal) });
  const [uploads, setUploads] = useState<PendingPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [removal, setRemoval] = useState<Gallery["items"][number]>();
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const sequence = useRef(0);
  const running = useRef(false);
  const dragged = useRef<string | null>(null);
  const writable = allowed("vehicles.update") && !vehicle.archivedAt;
  const data = query.data;

  function accept(previous: number, result: Gallery) {
    cache.setQueryData(queryKey, result);
    onRevision?.(previous, result);
    void invalidate();
  }

  async function send(files: PendingPhoto[]) {
    if (!data || !writable || running.current || !files.length) return;
    running.current = true;
    setBusy(true);
    setNotice("");
    let revision = data.revision;
    for (const item of files) {
      const patch = (changes: Partial<PendingPhoto>) => setUploads((current) =>
        current.map((entry) => entry.id === item.id ? { ...entry, ...changes } : entry));
      patch({ progress: 0, error: undefined });
      try {
        const result = await api.uploadPhoto(vehicle.id, revision, item.file, (progress) => patch({ progress }));
        accept(revision, result);
        revision = result.revision;
        setUploads((current) => current.filter((entry) => entry.id !== item.id));
        setNotice("Foto adicionada.");
      } catch (failure) {
        patch({ error: message(failure) });
        await query.refetch();
      }
    }
    running.current = false;
    setBusy(false);
  }

  function add(files: File[]) {
    if (!writable || !data || running.current) return;
    const queue = files.slice(0, 20).map((file) => ({ id: ++sequence.current, file, progress: 0 }));
    setUploads((current) => [...current.filter((item) => item.error), ...queue].slice(-40));
    void send(queue);
  }

  async function change(action: object) {
    if (!data || !writable || running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      accept(data.revision, await api.editGallery(vehicle.id, { ...action, revision: data.revision }));
      setNotice("Galeria atualizada.");
    } catch (failure) {
      setError(message(failure));
      await query.refetch();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function move(id: string, target: number) {
    const ids = data?.items.map((item) => item.id) ?? [];
    const index = ids.indexOf(id);
    if (index < 0 || target < 0 || target >= ids.length || index === target) return;
    ids.splice(index, 1);
    ids.splice(target, 0, id);
    void change({ operation: "reorder", ids });
  }

  return <section className="stock-section stock-gallery" aria-label="Fotos do veículo">
    <h2>Fotos do veículo</h2>
    {query.isError && <p role="alert">{message(query.error)} <button type="button" onClick={() => void query.refetch()}>Tentar novamente</button></p>}
    {query.isPending && <p role="status">Carregando fotos…</p>}
    {data && <p>{data.items.length} de 20 fotos{data.items.length === 0 && " · Nenhuma foto adicionada"}</p>}
    {writable && data && <div className="stock-photo-upload" onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => { event.preventDefault(); add(Array.from(event.dataTransfer.files)); }}>
      <strong>Arraste as fotos ou selecione arquivos</strong>
      <span>JPEG, PNG ou WebP · Até 12 MiB por foto. A primeira foto vira a capa.</span>
      <input ref={picker} hidden type="file" aria-label="Selecionar fotos do veículo" accept="image/jpeg,image/png,image/webp" multiple disabled={busy}
        onChange={(event) => { add(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} />
      <button type="button" className="button" disabled={busy} onClick={() => picker.current?.click()}>Selecionar fotos</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    <p role="status">{notice}</p>
    {uploads.length > 0 && <ul className="stock-photo-queue">{uploads.map((item) => <li key={item.id}>
      <span>{item.file.name}</span>
      {item.error ? <><span role="alert">{item.error}</span>
        <button type="button" disabled={busy} onClick={() => void send([item])}>Tentar novamente</button></> :
        <progress value={item.progress} max={100} aria-label={`Envio de ${item.file.name}`} />}
    </li>)}</ul>}
    {data && <ol className="stock-photo-grid">{data.items.map((item, index) => <li key={item.id}
      onDragOver={(event) => { if (dragged.current) event.preventDefault(); }}
      onDrop={(event) => { event.preventDefault(); if (dragged.current) move(dragged.current, index); dragged.current = null; }}>
      <img src={api.photoUrl(vehicle.id, item.id)} alt={item.alt} loading="lazy"
        draggable={writable && !busy}
        onDragStart={(event) => { dragged.current = item.id; event.dataTransfer.setData("text/plain", item.id); }}
        onDragEnd={() => { dragged.current = null; }} />
      <p>{item.cover ? "Capa" : `Foto ${index + 1}`}</p>
      {writable && <div className="stock-photo-controls">
        <label>Texto alternativo da foto {index + 1}<input key={item.alt} defaultValue={item.alt} maxLength={240}
          disabled={busy} onBlur={(event) => {
            const alt = event.currentTarget.value.trim();
            if (alt && alt !== item.alt) void change({ operation: "alt", photo: item.id, alt });
            else event.currentTarget.value = item.alt;
          }} /></label>
        <div className="stock-actions">
          <button type="button" className="button" disabled={busy || index === 0} onClick={() => move(item.id, index - 1)}>Subir</button>
          <button type="button" className="button" disabled={busy || index === data.items.length - 1} onClick={() => move(item.id, index + 1)}>Descer</button>
          {!item.cover && <button type="button" className="button" disabled={busy}
            onClick={() => void change({ operation: "cover", photo: item.id })}>Definir capa</button>}
          <button type="button" className="button" disabled={busy} onClick={() => { setRemoval(item); dialog.current?.showModal(); }}>Remover</button>
        </div>
      </div>}
    </li>)}</ol>}
    <dialog ref={dialog} aria-labelledby="stock-photo-remove-title" className="stock-dialog">
      <h3 id="stock-photo-remove-title">Remover foto?</h3>
      <p>{removal?.alt}</p>
      {removal?.cover && vehicle.publication === "published" && <p>Defina outra foto como capa antes de remover esta.</p>}
      <div className="stock-actions">
        <button type="button" className="button" onClick={() => dialog.current?.close()}>Cancelar</button>
        <button type="button" className="button" disabled={!removal || (removal.cover && vehicle.publication === "published")}
          onClick={() => { dialog.current?.close(); if (removal) void change({ operation: "remove", photo: removal.id }); }}>Confirmar remoção</button>
      </div>
    </dialog>
  </section>;
}
