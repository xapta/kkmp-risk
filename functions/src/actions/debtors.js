import { db, FieldValue } from '../lib/firebase.js';
import { encryptJSON, decryptJSON, maskPhone, maskNik, maskName } from '../lib/crypto.js';
import { writeAudit } from '../lib/audit.js';
import { need, str, num, nowIso } from './_util.js';

function piiFrom(input) {
  return {
    ownerName: input.ownerName || '', nik: input.nik || '', phone: input.phone || '',
    address: input.address || '', email: input.email || '',
  };
}

export async function createDebtor(ctx, input, { piiKey }) {
  const name = str(input.name, 'Nama warung', { max: 120 });
  const segment = input.segment === 'lama' ? 'lama' : 'baru';
  const counter = db.doc('counters/debtors');
  const pii = piiFrom(input);
  const id = await db.runTransaction(async (tx) => {
    const c = await tx.get(counter);
    const n = (c.exists ? c.data().n : 0) + 1;
    tx.set(counter, { n });
    const ref = db.collection('debtors').doc();
    tx.set(ref, {
      code: `W-${String(n).padStart(4, '0')}`, name, segment,
      kelurahan: input.kelurahan || '', rw: input.rw || '',
      cashPurchases: num(input.cashPurchases ?? 0, 'Jumlah beli tunai'),
      memberSince: input.memberSince || nowIso().slice(0, 10),
      isMember: input.isMember !== false,
      preferredChannel: ['whatsapp', 'sms', 'email'].includes(input.preferredChannel) ? input.preferredChannel : 'whatsapp',
      pii: encryptJSON(pii, piiKey),
      ownerMasked: maskName(pii.ownerName), phoneMasked: maskPhone(pii.phone), nikMasked: maskNik(pii.nik),
      blocked: false, archived: false, brokenPromises: 0, exposure: 0, maxDpd: 0, overdue14: 0,
      pd: null, riskBand: null,
      createdBy: ctx.uid, updatedBy: ctx.uid, createdAt: FieldValue.serverTimestamp(),
    });
    return ref.id;
  });
  await writeAudit({ actor: ctx, action: 'debtor.create', target: `debtors/${id}`, details: { name, segment } });
  return { id };
}

export async function updateDebtor(ctx, input, { piiKey }) {
  const ref = db.doc(`debtors/${str(input.id, 'id')}`);
  const snap = await ref.get();
  need(snap.exists, 'Debitur tidak ditemukan', 'not-found');
  const patch = { updatedBy: ctx.uid, updatedAt: FieldValue.serverTimestamp() };
  for (const k of ['name', 'kelurahan', 'rw', 'preferredChannel']) if (input[k] !== undefined) patch[k] = input[k];
  if (input.optOutNotifications !== undefined) patch.optOutNotifications = !!input.optOutNotifications;
  if (input.segment) {
    need(['ketua_pengurus', 'pengurus_usaha'].includes(ctx.role), 'Perubahan segmen (baru→lama) diputuskan pengurus.', 'permission-denied');
    patch.segment = input.segment === 'lama' ? 'lama' : 'baru';
  }
  if (['ownerName', 'nik', 'phone', 'address', 'email'].some((k) => input[k] !== undefined)) {
    const old = decryptJSON(snap.data().pii, piiKey) || {};
    const pii = { ...old, ...piiFrom({ ...old, ...input }) };
    Object.assign(patch, { pii: encryptJSON(pii, piiKey), ownerMasked: maskName(pii.ownerName), phoneMasked: maskPhone(pii.phone), nikMasked: maskNik(pii.nik) });
  }
  await ref.update(patch);
  await writeAudit({ actor: ctx, action: 'debtor.update', target: ref.path, details: { fields: Object.keys(patch) } });
  return { ok: true };
}

/** Membuka data sensitif — hanya peran berwenang, wajib alasan, selalu tercatat. */
export async function revealPII(ctx, input, { piiKey }) {
  const reason = str(input.reason, 'Alasan membuka data', { max: 300 });
  const snap = await db.doc(`debtors/${str(input.id, 'id')}`).get();
  need(snap.exists, 'Debitur tidak ditemukan', 'not-found');
  const pii = decryptJSON(snap.data().pii, piiKey);
  await writeAudit({ actor: ctx, action: 'debtor.pii.reveal', target: snap.ref.path, details: { reason } });
  return { pii };
}

export async function recordCashPurchase(ctx, input) {
  const ref = db.doc(`debtors/${str(input.id, 'id')}`);
  const amount = num(input.amount ?? 0, 'Nilai pembelian');
  await ref.update({ cashPurchases: FieldValue.increment(1), lastCashPurchaseAt: nowIso(), updatedBy: ctx.uid });
  await ref.collection('cashPurchases').add({ amount, at: nowIso(), by: ctx.uid });
  await writeAudit({ actor: ctx, action: 'debtor.cash_purchase', target: ref.path, details: { amount } });
  return { ok: true };
}

export async function setBlocked(ctx, input) {
  const ref = db.doc(`debtors/${str(input.id, 'id')}`);
  const reason = str(input.reason, 'Alasan', { max: 300 });
  await ref.update({ blocked: !!input.blocked, blockedReason: input.blocked ? reason : null, updatedBy: ctx.uid });
  await writeAudit({ actor: ctx, action: input.blocked ? 'debtor.block' : 'debtor.unblock', target: ref.path, details: { reason } });
  return { ok: true };
}

/** Janji bayar debitur (dipantau harian; janji yang diingkari menjadi fitur model prediktif). */
export async function logPromise(ctx, input) {
  const ref = db.doc(`debtors/${str(input.id, 'id')}`);
  const date = str(input.promiseDate, 'Tanggal janji bayar');
  const amount = num(input.amount ?? 0, 'Nilai janji');
  await ref.collection('promises').add({ promiseDate: date, amount, note: input.note || '', status: 'menunggu', by: ctx.uid, at: nowIso() });
  await writeAudit({ actor: ctx, action: 'debtor.promise', target: ref.path, details: { date, amount } });
  return { ok: true };
}
