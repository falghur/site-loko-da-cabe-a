import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export function assessmentToken() {
  return randomBytes(32).toString('base64url');
}

export function hashAssessmentToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function keyring() {
  let configured: unknown;
  try { configured = JSON.parse(process.env.MARTIAL_ARTS_ASSESSMENT_KEYS ?? '{}'); }
  catch { throw new Error('Configuração de criptografia das avaliações inválida.'); }
  if (!configured || typeof configured !== 'object' || Array.isArray(configured)) {
    throw new Error('Configuração de criptografia das avaliações inválida.');
  }
  const entries = new Map<string, Buffer>();
  for (const [id, value] of Object.entries(configured)) {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(id) || typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
      throw new Error('Configuração de criptografia das avaliações inválida.');
    }
    const key = Buffer.from(value, 'base64url');
    if (key.length !== 32 || key.toString('base64url') !== value) {
      throw new Error('Configuração de criptografia das avaliações inválida.');
    }
    entries.set(id, key);
  }
  return entries;
}

export function encryptAssessment(value: unknown, scope: string) {
  const id = process.env.MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY ?? '';
  const key = keyring().get(id);
  if (!key) throw new Error('Chave ativa de avaliações indisponível.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(scope));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return [id, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptAssessment(sealed: string, scope: string): unknown {
  const [id, iv, tag, ciphertext, ...extra] = sealed.split('.');
  const key = keyring().get(id);
  if (!key || !iv || !tag || !ciphertext || extra.length) throw new Error('Registro de avaliação indisponível.');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(scope));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8'));
}

export function requireAssessmentKey() {
  if (!keyring().has(process.env.MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY ?? '')) {
    throw new Error('Chave ativa de avaliações indisponível.');
  }
}
