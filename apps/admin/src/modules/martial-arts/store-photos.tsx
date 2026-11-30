import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';

const photosSchema = z.array(z.object({
  id: z.uuid(), sellableId: z.uuid().nullable(), alt: z.string(), displayOrder: z.number(),
  cover: z.boolean(), revision: z.number(), width: z.number().int().positive(), height: z.number().int().positive(),
}));
type PendingPhoto = { file: File; alt: string; preview: string; progress: number };

function uploadPhoto(root: string, user: Identity, item: PendingPhoto, sellableId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const query = new URLSearchParams({ alt: item.alt.trim() });
    if (sellableId) query.set('sellableId', sellableId);
    request.open('POST', root + '?' + query);
    request.withCredentials = true;
    request.setRequestHeader('X-CSRF-Token', user.csrf);
    request.upload.onprogress = event => {
      if (event.lengthComputable) window.dispatchEvent(new CustomEvent('store-photo-progress', { detail: event.loaded / event.total * 100 }));
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else {
        let parsed: unknown = {};
        try { parsed = JSON.parse(request.responseText || '{}'); } catch { /* resposta sem JSON */ }
        const body = z.object({ erro: z.string().optional() }).safeParse(parsed);
        reject(new Error(body.success ? body.data.erro ?? 'Falha ao enviar a imagem.' : 'Falha ao enviar a imagem.'));
      }
    };
    request.onerror = () => reject(new Error('Falha de conexão durante o envio.'));
    const body = new FormData(); body.set('photo', item.file);
    request.send(body);
  });
}

export function StorePhotos({ org, user, productId, variants }: {
  org: Organization; user: Identity; productId: string; variants: { id: string; sku: string }[];
}) {
  const store = `/admin/martial-arts/${org.id}/store`;
  const root = `${store}/products/${productId}/photos`;
  const key = ['store-photos', user.id, org.id, productId];
  const cache = useQueryClient();
  const [selected, setSelected] = useState<PendingPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadMessage, setUploadMessage] = useState('');
  const [dragging, setDragging] = useState(false);
  const previews = useRef(new Set<string>());
  const photos = useQuery({ queryKey: key,
    queryFn: async ({ signal }) => photosSchema.parse(await (await adminRequest(root, { signal })).json()),
  });
  const change = useMutation({
    mutationFn: ({ path, init }: { path: string; init: RequestInit }) => adminRequest(root + path, init),
    onSettled: () => cache.invalidateQueries({ queryKey: key }),
  });
  useEffect(() => () => previews.current.forEach(url => URL.revokeObjectURL(url)), []);
  useEffect(() => {
    const update = (event: Event) => {
      const progress = (event as CustomEvent<number>).detail;
      setSelected(current => current.map((photo, index) => index === 0 ? { ...photo, progress } : photo));
    };
    window.addEventListener('store-photo-progress', update);
    return () => window.removeEventListener('store-photo-progress', update);
  }, []);

  function addFiles(files: FileList | File[]) {
    setUploadError(''); setUploadMessage('');
    const accepted = Array.from(files).filter(file => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 12 * 1024 * 1024);
    if (accepted.length !== files.length) setUploadError('Use imagens JPEG, PNG ou WebP de até 12 MiB cada.');
    const remaining = Math.max(0, 30 - (photos.data?.length ?? 0) - selected.length);
    if (accepted.length > remaining) setUploadError('O limite é de 30 fotos por produto.');
    setSelected(current => [...current, ...accepted.slice(0, remaining).map(file => {
      const preview = URL.createObjectURL(file); previews.current.add(preview);
      return { file, alt: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), preview, progress: 0 };
    })]);
  }
  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files);
  }

  async function uploadAll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected.length || selected.some(item => !item.alt.trim())) return;
    setUploading(true); setUploadError(''); setUploadMessage('');
    const destination = new FormData(event.currentTarget).get('sellableId');
    const sellableId = typeof destination === 'string' ? destination : '';
    let sent = 0;
    try {
      for (const item of selected) {
        await uploadPhoto(root, user, item, sellableId);
        sent++;
        setSelected(current => current.slice(1));
        await cache.invalidateQueries({ queryKey: key });
      }
      setUploadMessage(`${sent} ${sent === 1 ? 'foto enviada' : 'fotos enviadas'} com sucesso.`);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Não foi possível enviar as fotos.');
    } finally { setUploading(false); }
  }

  return <section className="store-photo-manager" aria-label="Fotos do produto">
    <h2>Fotos do produto</h2>
    <p>Adicione várias fotos. A primeira foto geral marcada como capa será exibida no catálogo. Fotos de variação aparecem apenas no detalhe.</p>
    <form className="stock-form" onSubmit={uploadAll}>
      <fieldset disabled={uploading}>
        <legend>Adicionar fotos ao rascunho</legend>
        <label className={`store-photo-drop${dragging ? ' is-dragging' : ''}`} onDragOver={event => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)} onDrop={drop}>
          <span>{dragging ? 'Solte as imagens aqui' : 'Arraste imagens até aqui ou escolha arquivos'}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={event => {
            if (event.currentTarget.files) addFiles(event.currentTarget.files);
            event.currentTarget.value = '';
          }}/>
          <small>JPEG, PNG ou WebP · até 12 MiB por arquivo · máximo 30 fotos</small>
        </label>
        <label>Exibir imagens em<select name="sellableId">
          <option value="">Produto</option>{variants.map(variant => <option key={variant.id} value={variant.id}>{variant.sku}</option>)}
        </select></label>
        {selected.map((item, index) => <article className="store-photo-pending" key={item.preview}>
          <img src={item.preview} alt="Prévia da imagem selecionada" width="160" height="120"/>
          <label>Texto alternativo<input required maxLength={240} value={item.alt} onChange={event => setSelected(current => current.map((photo, position) => position === index ? { ...photo, alt: event.target.value } : photo))}/></label>
          {uploading && <progress max="100" value={item.progress}>{Math.round(item.progress)}%</progress>}
          <button type="button" onClick={() => setSelected(current => {
            const removed = current[index]; if (removed) { URL.revokeObjectURL(removed.preview); previews.current.delete(removed.preview); }
            return current.filter((_, position) => position !== index);
          })} disabled={uploading}>Remover da seleção</button>
        </article>)}
        <label><input type="checkbox" required/> Tenho autorização para publicar estas fotos.</label>
        <button disabled={!selected.length || uploading}>{uploading ? 'Enviando fotos…' : `Enviar ${selected.length || ''} foto${selected.length === 1 ? '' : 's'}`}</button>
      </fieldset>
    </form>
    {uploadError && <p role="alert">{uploadError}</p>}{uploadMessage && <p role="status">{uploadMessage}</p>}
    {photos.isPending && <p role="status">Carregando fotos…</p>}
    {photos.isError && <p role="alert">Não foi possível carregar as fotos. Tente novamente.</p>}
    {photos.data?.length === 0 && <p>Nenhuma foto cadastrada.</p>}
    {!!photos.data?.length && <div className="store-photo-grid">{photos.data.map(photo => <form className="stock-form store-photo-card" key={photo.id + ':' + photo.revision} onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const remove = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'remove';
      if (remove && !window.confirm('Retirar esta foto de exibição?')) return;
      change.mutate({ path: '/' + photo.id, init: {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
        body: JSON.stringify({ alt: data.get('alt'), displayOrder: Number(data.get('order')), cover: data.has('cover'), remove, revision: photo.revision }),
      } });
    }}>
      <img src={`${store}/photos/${photo.id}/thumb`} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy"/>
      <label>Texto alternativo<input name="alt" required maxLength={240} defaultValue={photo.alt}/></label>
      <label>Ordem<input name="order" type="number" min="0" max="1000000" step="1" required defaultValue={photo.displayOrder}/></label>
      {!photo.sellableId && <label><input type="checkbox" name="cover" defaultChecked={photo.cover}/> Usar como capa</label>}
      <button>Salvar texto, capa e ordem</button><button value="remove">Retirar foto</button>
    </form>)}</div>}
    {change.isSuccess && <p role="status">Fotos atualizadas.</p>}
    {change.isError && <p role="alert">{change.error.message}</p>}
  </section>;
}
