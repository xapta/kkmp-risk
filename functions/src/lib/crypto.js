/**
 * Enkripsi tingkat-field (AES-256-GCM) untuk data sensitif debitur (NIK, telepon, alamat, nama pemilik).
 * Kunci 256-bit disimpan di Google Secret Manager (secret PII_KEY, base64) — tidak pernah ada di Firestore
 * maupun di browser. Data terenkripsi saat tersimpan; TLS melindungi saat transit; dekripsi hanya
 * lewat fungsi server untuk peran yang berwenang, dan setiap dekripsi dicatat di log audit.
 */
import { createCipheriv, createDecipheriv, randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';

const ALG = 'aes-256-gcm';

function keyFrom(b64) {
  if (!b64) throw new Error('PII_KEY belum dikonfigurasi (Secret Manager).');
  const k = Buffer.from(b64, 'base64');
  if (k.length !== 32) throw new Error('PII_KEY harus 32 byte (base64).');
  return k;
}

export function kidOf(b64) {
  return createHash('sha256').update(b64).digest('hex').slice(0, 8);
}

/** @returns {{v:1,kid:string,iv:string,tag:string,ct:string}} */
export function encryptJSON(obj, keyB64, aad = 'kkmp-pii') {
  const key = keyFrom(keyB64);
  const iv = randomBytes(12);
  const c = createCipheriv(ALG, key, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return { v: 1, kid: kidOf(keyB64), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') };
}

export function decryptJSON(env, keyB64, aad = 'kkmp-pii') {
  if (!env) return null;
  const key = keyFrom(keyB64);
  const d = createDecipheriv(ALG, key, Buffer.from(env.iv, 'base64'));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(Buffer.from(env.tag, 'base64'));
  const pt = Buffer.concat([d.update(Buffer.from(env.ct, 'base64')), d.final()]);
  return JSON.parse(pt.toString('utf8'));
}

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const hmac = (secret, payload) => createHmac('sha256', secret).update(payload).digest('hex');
export function safeEqual(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
export const randomToken = (n = 24) => randomBytes(n).toString('base64url');

/** Masking untuk tampilan tanpa dekripsi. */
export function maskPhone(p) {
  if (!p) return '';
  const s = String(p).replace(/\D/g, '');
  return s.length <= 4 ? '****' : `${s.slice(0, 4)}****${s.slice(-3)}`;
}
export function maskNik(n) {
  if (!n) return '';
  const s = String(n);
  return s.length <= 6 ? '******' : `${s.slice(0, 4)}********${s.slice(-4)}`;
}
export function maskName(n) {
  if (!n) return '';
  return String(n).split(' ').map((w) => (w.length <= 1 ? w : w[0] + '*'.repeat(Math.min(w.length - 1, 5)))).join(' ');
}
