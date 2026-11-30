import type { APIRoute } from 'astro';
import { organization } from '../../../../lib/live';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const error = (erro: string, status: number) => Response.json({ erro }, { status, headers });

export const POST: APIRoute = async ({ request, params }) => {
  const { action } = params;
  if (action !== 'form' && action !== 'submit') return error('Canal indisponível.', 404);
  const org = organization();
  const key = process.env.AUTH_BRIDGE_KEY;
  const origin = process.env.MARTIAL_ARTS_APP_ORIGIN;
  if (!org || !origin || !key || !/^[A-Za-z0-9_-]{43}$/.test(key)) return error('Canal indisponível.', 503);
  if (request.headers.get('origin') !== origin ||
      request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return error('Solicitação inválida.', 403);
  const reader = request.body?.getReader();
  if (!reader) return error('Solicitação inválida.', 400);
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 256_000) { await reader.cancel(); return error('Respostas acima do limite de tamanho.', 413); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return error('Solicitação inválida.', 400);
    const url = new URL('/public/martial-arts/assessment/' + action,
      process.env.MARTIAL_ARTS_PUBLIC_API_ORIGIN ?? 'http://api:3000');
    const response = await fetch(url, {
      method: 'POST', signal: AbortSignal.timeout(6000), redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'x-auth-bridge': key, Origin: origin },
      body: JSON.stringify({ ...payload, organizationId: org }),
    });
    const result: unknown = await response.json();
    return Response.json(result, { status: response.status, headers });
  } catch (failure) {
    return failure instanceof SyntaxError ? error('Solicitação inválida.', 400) : error('Canal temporariamente indisponível.', 503);
  }
};
