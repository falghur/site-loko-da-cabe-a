import { useStudentSearch } from "./student-search";
import { useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { PageHeading } from '../../components/ui';
import { adminRequest, type Identity, type Organization } from '../../lib/auth-api';
import { SchoolBack } from './school-ui';
import { formatStoreMoneyInput, parseStoreMoney } from './store-money';

const item = z.object({
  id: z.uuid(), name: z.string(), sku: z.string(), active: z.boolean(), available: z.number(), priceCents: z.string().regex(/^\d+$/),
});
type Item = z.infer<typeof item>;
const stock = z.object({ items: z.array(item), hasNext: z.boolean() });
const methods = [['pix', 'PIX'], ['cash', 'Dinheiro'], ['debit_card', 'Cartão de débito'], ['credit_card', 'Cartão de crédito'], ['bank_transfer', 'Transferência'], ['other', 'Outro']];

function money(cents: bigint) {
  return `R$ ${(cents / 100n).toLocaleString('pt-BR')},${(cents % 100n).toString().padStart(2, '0')}`;
}

export function StoreCounter({ org, user }: { org: Organization; user: Identity }) {
  const [studentId, setStudentId] = useState('');
  const [guardianId, setGuardianId] = useState('');
  const canSelectGuardian = org.permissions.includes('martial_arts.guardians.read');
  const guardians = useQuery({
    queryKey: ['store-counter-guardians', user.id, org.id, studentId],
    enabled: !!studentId && canSelectGuardian,
    queryFn: async ({ signal }) => z.object({
      guardians: z.array(z.object({ id: z.uuid(), name: z.string(), relationship: z.string() })),
    }).parse(await (await adminRequest(
      `/admin/martial-arts/${org.id}/students/${studentId}`, { signal },
    )).json()).guardians,
  });
  const studentSearch = useStudentSearch();
  const [studentPage, setStudentPage] = useState(1);
  const canSelectStudent = ['students.read', 'charges.manage'].every(permission =>
    org.permissions.includes('martial_arts.' + permission));
  const students = useQuery({
    queryKey: ['store-counter-students', user.id, org.id, studentPage, studentSearch.text],
    enabled: canSelectStudent,
    queryFn: async ({ signal }) => z.object({
      items: z.array(z.object({ id: z.uuid(), fullName: z.string() })), hasNext: z.boolean(),
    }).parse(await (await adminRequest(
      `/admin/martial-arts/${org.id}/students?page=${studentPage}&search=${encodeURIComponent(studentSearch.text)}`, { signal },
    )).json()),
  });
  const canDiscount = org.permissions.includes('martial_arts.store.discounts.apply');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [lines, setLines] = useState<(Item & { quantity: number; discountInput: string })[]>([]);
  const discountCents = (line: typeof lines[number]) => {
    try { return parseStoreMoney(line.discountInput || '0'); } catch { return null; }
  };
  const subtotal = (line: typeof lines[number]) =>
    BigInt(line.priceCents) * BigInt(Number.isInteger(line.quantity) && line.quantity > 0 ? line.quantity : 0);
  const hasDiscount = lines.some(line => (discountCents(line) ?? 0) > 0);
  const invalidDiscount = lines.some(line => discountCents(line) === null || BigInt(discountCents(line) ?? 0) > subtotal(line));
  const total = lines.reduce((sum, line) => sum + subtotal(line) - BigInt(discountCents(line) ?? 0), 0n);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const root = `/admin/martial-arts/${org.id}/store`;
  const result = useQuery({
    queryKey: ['store-counter-stock', user.id, org.id, search, page],
    queryFn: async ({ signal }) => stock.parse(await (await adminRequest(
      `${root}/inventory?${new URLSearchParams({ search, page: String(page) })}`, { signal },
    )).json()),
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !lines.length || invalidDiscount) return;
    const fields = new FormData(event.currentTarget);
    let paidCents: number | undefined;
    try {
      const rawPaid = String(fields.get('paid') ?? '').trim();
      paidCents = studentId && rawPaid ? parseStoreMoney(rawPaid) : undefined;
      if (paidCents !== undefined && BigInt(paidCents) > total) throw new Error('O valor recebido não pode exceder o total da venda.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Valor recebido inválido.');
      return;
    }
    const sale = {
      items: lines.map(line => ({ id: line.id, quantity: line.quantity, discountCents: discountCents(line) ?? 0 })),
      discountReason: hasDiscount ? String(fields.get('discountReason') ?? '').trim() : undefined,
      paymentMethod: fields.get('method'),
      studentId: studentId || undefined,
      guardianId: canSelectGuardian && studentId && guardianId ? guardianId : undefined,
      paidCents,
    };
    const body = JSON.stringify(sale);
    if (attempt.current?.body !== body) attempt.current = { body, key: crypto.randomUUID() };
    setPending(true);
    setError('');
    try {
      const response = await adminRequest(root + '/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
        body: JSON.stringify({ ...sale, key: attempt.current.key }),
      });
      const { id } = z.object({ id: z.uuid() }).parse(await response.json());
      void cache.invalidateQueries({ queryKey: ['store-sales', user.id, org.id] });
      void cache.invalidateQueries({ queryKey: ['store-counter-stock', user.id, org.id] });
      navigate('/martial-arts/store/sales/' + id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível registrar a venda.');
    } finally {
      setPending(false);
    }
  }

  return <section className="school-page stock-page school-store-page">
    <PageHeading title="Nova venda presencial" description="Registre a venda com os itens disponíveis no estoque da organização." />
    <SchoolBack to="/martial-arts/store/sales">Voltar às vendas</SchoolBack>
    <label className="field school-search">Buscar por produto ou SKU
      <input value={search} maxLength={160} onChange={event => { setSearch(event.target.value); setPage(1); }}/>
    </label>
    {result.isPending ? <p role="status">Carregando estoque…</p> : result.isError ? <p role="alert">Estoque indisponível.</p> :
      <ul className="stock-catalog">{result.data.items.filter(row => row.active && row.available > 0).map(row => <li key={row.id}>
        <button type="button" disabled={pending || lines.length >= 50 || lines.some(line => line.id === row.id)}
          onClick={() => setLines(current => [...current, { ...row, quantity: 1, discountInput: '' }])}>
          Adicionar {row.name} · {row.sku} · {money(BigInt(row.priceCents))}
        </button>
      </li>)}</ul>}
    <div className="stock-actions">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <button disabled={!result.data?.hasNext} onClick={() => setPage(page + 1)}>Próxima</button>
    </div>
    <form className="stock-form school-panel" onSubmit={submit}>
      <fieldset disabled={pending}>
        <legend>Itens e pagamento</legend>
        {!lines.length && <p>Selecione um item do estoque.</p>}
        {lines.map(line => <div key={line.id} className="stock-actions">
          <label>Quantidade de {line.name} · {line.sku}
            <input type="number" required min="1" max={Math.min(10000, line.available)} value={Number.isNaN(line.quantity) ? '' : line.quantity}
              onChange={event => {
                const quantity = event.currentTarget.valueAsNumber;
                setLines(current => current.map(row => row.id === line.id ? { ...row, quantity } : row));
              }}/>
          </label>
          {canDiscount && <label>Desconto (R$) para {line.sku}
            <input type="text" inputMode="decimal" placeholder="0,00" value={line.discountInput}
              onBlur={() => {
                const cents = discountCents(line);
                if (cents !== null) setLines(current => current.map(row => row.id === line.id
                  ? { ...row, discountInput: cents ? formatStoreMoneyInput(cents) : '' } : row));
              }}
              onChange={event => {
                const discountInput = event.currentTarget.value;
                setLines(current => current.map(row => row.id === line.id ? { ...row, discountInput } : row));
              }}/>
          </label>}
          <button type="button" onClick={() => setLines(current => current.filter(row => row.id !== line.id))}>Remover {line.sku}</button>
        </div>)}
        {hasDiscount && <label>Motivo do desconto<input name="discountReason" required maxLength={500}/></label>}
        {invalidDiscount && <p role="alert">O desconto não pode exceder o subtotal do item.</p>}
        {!invalidDiscount && <p aria-live="polite">Total estimado: <strong>{money(total)}</strong></p>}
        {canSelectStudent && <>
          {studentSearch.field(() => { setStudentPage(1);  })}<label>Aluno da cobrança
            <select value={studentId} onChange={event => { setStudentId(event.target.value); setGuardianId(''); }}>
              <option value="">Venda sem vínculo</option>
              {studentId && !students.data?.items.some(student => student.id === studentId) &&
                <option value={studentId}>Aluno selecionado</option>}
              {students.data?.items.map(student => <option key={student.id} value={student.id}>{student.fullName}</option>)}
            </select>
          </label>
          {students.isError && <p role="alert">Não foi possível carregar os alunos.</p>}
          <div className="stock-actions">
            <button type="button" disabled={studentPage === 1} onClick={() => setStudentPage(studentPage - 1)}>Alunos anteriores</button>
            <button type="button" disabled={!students.data?.hasNext} onClick={() => setStudentPage(studentPage + 1)}>Mais alunos</button>
          </div>
          {studentId && canSelectGuardian && <>
            <label>Responsável pagador (opcional)
              <select value={guardianId} onChange={event => setGuardianId(event.currentTarget.value)}
                disabled={!guardians.data?.length}>
                <option value="">Sem responsável selecionado</option>
                {guardians.data?.map(guardian => <option key={guardian.id} value={guardian.id}>
                  {guardian.name} · {guardian.relationship}
                </option>)}
              </select>
            </label>
            {guardians.isPending && <p role="status">Carregando responsáveis…</p>}
            {guardians.isError && <p role="alert">Responsáveis indisponíveis.</p>}
          </>}
          {studentId && <label>Valor recebido (R$)
            <input name="paid" type="text" inputMode="decimal" placeholder="Em branco para pagamento integral" defaultValue="" onBlur={event => {
              const raw = event.currentTarget.value.trim();
              if (raw) { try { event.currentTarget.value = formatStoreMoneyInput(parseStoreMoney(raw)); } catch { /* preserva para validação */ } }
            }}/>
          </label>}
        </>}
        <label>Forma de pagamento<select name="method">{methods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="button" disabled={!lines.length || invalidDiscount}>{pending ? 'Registrando…' : 'Registrar venda'}</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  </section>;
}
