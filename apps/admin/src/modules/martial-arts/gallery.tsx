import { Modal } from "../../components/modal";
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Feedback, Loading, PageHeading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { SchoolStatus } from './school-ui';

const schema = z.array(z.object({
  id: z.uuid(), album:z.string(), modality:z.string(), alt: z.string(), displayOrder: z.number(), published: z.boolean(),
  revision: z.number(), width: z.number(), height: z.number(),
}));
type Photo = z.infer<typeof schema>[number];

function PhotoEdit({ photo, org, user, refresh }: {
  photo: Photo; org: Organization; user: Identity; refresh: () => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState('');
  const { register, reset, handleSubmit, formState: { isSubmitting } } = useForm<{
    album:string; modality:string; alt: string; displayOrder: number; published: boolean;
  }>({ defaultValues: { album:photo.album, modality:photo.modality, alt: photo.alt, displayOrder: photo.displayOrder, published: photo.published } });
  const root = `/admin/martial-arts/${org.id}/media`;
  const manage = org.permissions.includes('martial_arts.content.manage');

  async function change(value: { album:string; modality:string; alt: string; displayOrder: number; published: boolean }, remove: boolean) {
    try {
      await adminRequest(`${root}/${photo.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
        body: JSON.stringify({ ...value, revision: photo.revision, remove }),
      });
      setEditing(false); await refresh();
      setMessage(remove ? 'Imagem removida da galeria.' : 'Imagem atualizada.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível salvar.');
    }
  }

  return <article className="school-panel school-gallery-card">
    <img src={`${root}/${photo.id}/thumb`} alt={photo.alt} width={photo.width} height={photo.height}/>
    <div className="school-gallery-card-heading">
      <strong>Imagem {photo.displayOrder + 1}</strong>
      <SchoolStatus tone={photo.published ? 'positive' : 'neutral'}>{photo.published ? 'Publicada' : 'Rascunho'}</SchoolStatus>
    </div>
    <button type="button" className="button" onClick={() => {
      reset({ album:photo.album, modality:photo.modality, alt: photo.alt, displayOrder: photo.displayOrder, published: photo.published });
      setMessage(""); setEditing(true);
    }}>{manage ? "Editar imagem" : "Ver imagem"}</button>
    {editing && <Modal drawer title={manage ? "Editar imagem" : "Ver imagem"} busy={isSubmitting} close={() => setEditing(false)}>
    <form className="stock-form" onSubmit={handleSubmit(value => change(value, false))}>
      <label>Texto alternativo<input required maxLength={240} {...register('alt')}/></label>
      <label>Álbum<input maxLength={100} placeholder="Use o mesmo nome para agrupar fotos" {...register('album')}/></label>
      <label>Modalidade<select {...register('modality')}><option value="">Sem vínculo</option><option value="shen-zhen-tao">Kung Fu Shen Zhen Tao</option><option value="krav-maga-bukan">Krav Maga Bukan</option></select></label>
      <p>Antes de publicar, confira a autorização das pessoas retratadas e dos responsáveis por menores.</p>
      <label>Ordem<input type="number" min="0" {...register('displayOrder', { valueAsNumber: true })}/></label>
      <label><input type="checkbox" {...register('published')}/> Publicar imagem autorizada</label>
      {message && <p role="status">{message}</p>}
      {manage && <div className="stock-actions">
        <button className="button" disabled={isSubmitting}>Salvar</button>
        <button type="button" disabled={isSubmitting} onClick={handleSubmit(value => {
          if (window.confirm('Remover esta imagem da galeria?')) return change(value, true);
        })}>Remover</button>
      </div>}
    </form></Modal>}
    {!editing && message && <p role="status">{message}</p>}
  </article>;
}

export function GalleryPage({ org, user }: { org: Organization; user: Identity }) {
  const cache = useQueryClient();
  const key = ['school', user.id, org.id, 'media'];
  const root = `/admin/martial-arts/${org.id}/media`;
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => schema.parse(await (await adminRequest(root, { signal })).json()),
  });
  const refresh = () => cache.invalidateQueries({ queryKey: key });

  if (query.isPending) return <Loading>Carregando galeria…</Loading>;
  if (query.isError) return <Feedback title="Galeria indisponível" error/>;

  return <div className="school-page stock-page school-gallery-page">
    <PageHeading title="Galeria da escola" description="Gerencie imagens e sua publicação no site institucional." />
    <p className="school-inline-note">Publique somente imagens cujo uso público esteja autorizado, especialmente quando houver menores.</p>
    {org.permissions.includes('martial_arts.content.manage') && <div>
      <button className="button primary" onClick={() => { setMessage(""); setUploading(true); }}>Adicionar imagem</button>
      {!uploading && message && <p role="status">{message}</p>}
      {uploading && <Modal drawer title="Adicionar imagem" busy={busy} close={() => {
        setFile(null); setAuthorized(false); setAlt(""); setMessage(""); setUploading(false);
      }}>
      <form className="stock-form" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        if (!file || !authorized || busy) return;
        setBusy(true); setMessage('Enviando imagem…');
        try {
          const body = new FormData();
          body.append('photo', file);
          await adminRequest(`${root}?${new URLSearchParams({ alt })}`, {
            method: 'POST', headers: { 'X-CSRF-Token': user.csrf }, body,
          });
          setFile(null); setAlt(''); setAuthorized(false); form.reset(); await refresh();
          setUploading(false); setMessage('Imagem enviada como não publicada.');
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Não foi possível enviar.');
        } finally { setBusy(false); }
      }}>
        <label>Imagem JPEG, PNG ou WebP<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setFile(event.target.files?.[0] ?? null)}/></label>
        <label>Texto alternativo<input required maxLength={240} value={alt} onChange={event => setAlt(event.target.value)}/></label>
        <label className="school-check-label"><input type="checkbox" required checked={authorized} onChange={event => setAuthorized(event.target.checked)}/> Confirmei autorização para uso público desta imagem.</label>
        <button className="button primary" disabled={busy}>{busy ? 'Enviando…' : 'Enviar imagem'}</button>
        {message && <p role="status">{message}</p>}
      </form></Modal>}
    </div>}
    {query.data.length ? <div className="school-gallery-grid">{query.data.map(photo =>
      <PhotoEdit key={photo.id} photo={photo} org={org} user={user} refresh={refresh}/>)}
    </div> : <p className="school-empty-state">Nenhuma imagem cadastrada.</p>}
  </div>;
}
