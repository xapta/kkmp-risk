/**
 * Log aktivitas lengkap dengan rantai hash (tamper-evident): setiap entri menyimpan hash entri
 * sebelumnya, sehingga penghapusan/penyuntingan entri lama dapat dideteksi saat verifikasi.
 * Klien tidak dapat menulis/menghapus koleksi auditLogs (lihat firestore.rules).
 */
import { db, FieldValue } from './firebase.js';
import { sha256 } from './crypto.js';

const HEAD = db.doc('auditMeta/head');

export async function writeAudit({ actor, action, target = null, details = {}, ip = null, source = 'app' }) {
  const entry = {
    actorUid: actor?.uid || 'system',
    actorEmail: actor?.email || null,
    actorRole: actor?.role || 'system',
    action, target, details: sanitize(details), ip, source,
    at: new Date().toISOString(),
  };
  await db.runTransaction(async (tx) => {
    const head = await tx.get(HEAD);
    const prevHash = head.exists ? head.data().hash : 'GENESIS';
    const seq = head.exists ? head.data().seq + 1 : 1;
    const hash = sha256(prevHash + canonical(entry));
    const ref = db.collection('auditLogs').doc(String(seq).padStart(10, '0'));
    tx.set(ref, { ...entry, seq, prevHash, hash, serverTime: FieldValue.serverTimestamp() });
    tx.set(HEAD, { hash, seq });
  });
}

/** Verifikasi rantai hash; mengembalikan entri pertama yang rusak bila ada. */
export async function verifyAuditChain(limit = 5000) {
  const snap = await db.collection('auditLogs').orderBy('seq').limit(limit).get();
  let prev = 'GENESIS';
  for (const d of snap.docs) {
    const { seq, prevHash, hash, serverTime, ...entry } = d.data();
    const expect = sha256(prev + canonical(entry));
    if (prevHash !== prev || hash !== expect) return { ok: false, brokenAt: seq, checked: seq - 1 };
    prev = hash;
  }
  return { ok: true, checked: snap.size };
}

const SECRET_KEYS = ['nik', 'phone', 'address', 'ownerName', 'pii', 'secret', 'key', 'token'];
function sanitize(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = Array.isArray(obj) ? [] : {};
  for (const [k, v] of Object.entries(obj)) {
    if (SECRET_KEYS.includes(k)) out[k] = '[disamarkan]';
    else if (v && typeof v === 'object' && !(v instanceof Date)) out[k] = sanitize(v);
    else out[k] = v;
  }
  return out;
}

/** JSON kanonik (kunci diurutkan rekursif) agar hash stabil terlepas dari urutan field Firestore. */
export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}
