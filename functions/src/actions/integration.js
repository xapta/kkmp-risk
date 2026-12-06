/** Integrasi API: kunci API (hash disimpan, token ditampilkan sekali) dan webhook keluar. */
import { db, FieldValue } from '../lib/firebase.js';
import { writeAudit, verifyAuditChain } from '../lib/audit.js';
import { sha256, randomToken, encryptJSON } from '../lib/crypto.js';
import { WEBHOOK_EVENTS } from '../lib/webhooks.js';
import { need, str, nowIso } from './_util.js';

export const API_SCOPES = {
  'read:metrics': 'Membaca metrik portofolio & zona batas',
  'read:debtors': 'Membaca daftar debitur (tanpa data sensitif)',
  'read:receivables': 'Membaca piutang & umur piutang',
  'read:risks': 'Membaca register risiko',
  'read:reports': 'Membaca laporan',
  'write:payments': 'Mencatat pembayaran dari bank/payment gateway',
};

export async function createApiKey(ctx, input) {
  const name = str(input.name, 'Nama integrasi', { max: 100 });
  const scopes = (input.scopes || []).filter((s) => API_SCOPES[s]);
  need(scopes.length, 'Pilih minimal satu scope');
  const token = `kkmp_${randomToken(30)}`;
  const ref = await db.collection('apiKeys').add({
    name, scopes, hash: sha256(token), prefix: token.slice(0, 10), active: true,
    expiresAt: input.expiresAt || null, createdBy: ctx.uid, createdAt: nowIso(), lastUsedAt: null, uses: 0,
  });
  await writeAudit({ actor: ctx, action: 'apikey.create', target: ref.path, details: { name, scopes } });
  return { id: ref.id, token };
}

export async function revokeApiKey(ctx, input) {
  const ref = db.doc(`apiKeys/${str(input.id, 'id')}`);
  await ref.update({ active: false, revokedAt: nowIso(), revokedBy: ctx.uid });
  await writeAudit({ actor: ctx, action: 'apikey.revoke', target: ref.path });
  return { ok: true };
}

export async function upsertWebhook(ctx, input, { piiKey }) {
  const url = str(input.url, 'URL', { max: 500 });
  need(/^https:\/\//.test(url), 'URL webhook harus HTTPS');
  const events = (input.events || []).filter((e) => WEBHOOK_EVENTS.includes(e));
  need(events.length, 'Pilih minimal satu event');
  const data = { name: input.name || url, url, events, active: input.active !== false, updatedBy: ctx.uid, updatedAt: nowIso() };
  let secret = null;
  let ref;
  if (input.id) { ref = db.doc(`webhooks/${input.id}`); await ref.update(data); } else {
    secret = `whsec_${randomToken(24)}`;
    ref = await db.collection('webhooks').add({ ...data, secretEnc: encryptJSON({ secret }, piiKey, 'kkmp-webhook'), createdAt: FieldValue.serverTimestamp() });
  }
  await writeAudit({ actor: ctx, action: input.id ? 'webhook.update' : 'webhook.create', target: ref.path, details: { url, events } });
  return { id: ref.id, secret };
}

export async function deleteWebhook(ctx, input) {
  const ref = db.doc(`webhooks/${str(input.id, 'id')}`);
  await ref.delete();
  await writeAudit({ actor: ctx, action: 'webhook.delete', target: ref.path });
  return { ok: true };
}

export async function verifyAudit(ctx) {
  const r = await verifyAuditChain();
  await writeAudit({ actor: ctx, action: 'audit.verify', details: r });
  return r;
}

/** Peristiwa dari klien yang wajib diaudit (login, ekspor data, membuka halaman sensitif). */
export async function logClientEvent(ctx, input, { ip }) {
  const allowed = ['auth.login', 'auth.logout', 'export.csv', 'export.xlsx', 'export.pdf', 'export.json', 'view.audit', 'view.pii_page'];
  need(allowed.includes(input.action), 'Peristiwa tidak dikenal');
  await writeAudit({ actor: ctx, action: input.action, target: input.target || null, details: { rows: input.rows ?? null, dataset: input.dataset || null }, ip, source: 'client' });
  return { ok: true };
}

export async function markNotificationRead(ctx, input) {
  await db.doc(`notifications/${str(input.id, 'id')}`).update({ readBy: FieldValue.arrayUnion(ctx.uid) });
  return { ok: true };
}
