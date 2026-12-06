import { HttpsError } from 'firebase-functions/v2/https';

export const fail = (code, msg) => { throw new HttpsError(code, msg); };
export const need = (cond, msg, code = 'invalid-argument') => { if (!cond) fail(code, msg); };
export const num = (v, name, { min = 0 } = {}) => {
  const n = Number(v);
  need(Number.isFinite(n) && n >= min, `${name} harus angka ≥ ${min}`);
  return n;
};
export const str = (v, name, { max = 2000, required = true } = {}) => {
  if (!required && (v == null || v === '')) return null;
  need(typeof v === 'string' && v.trim().length > 0, `${name} wajib diisi`);
  need(v.length <= max, `${name} terlalu panjang`);
  return v.trim();
};
export const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
export const nowIso = () => new Date().toISOString();
export const BUSINESS_ROLES = ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit', 'petugas_penjualan', 'petugas_admin', 'pengawas'];
export const MANAGEMENT = ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit'];
export const PII_READERS = ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit', 'petugas_admin', 'petugas_penjualan', 'pengawas'];
