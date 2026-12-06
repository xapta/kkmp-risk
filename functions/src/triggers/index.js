import { onDocumentWritten, onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { defineString, defineSecret } from 'firebase-functions/params';
import { db, REGION, FieldValue } from '../lib/firebase.js';
import { writeAudit } from '../lib/audit.js';
import { recomputePortfolio } from '../lib/metrics.js';
import { decryptJSON } from '../lib/crypto.js';
import { PII_KEY } from '../api/rpc.js';

const AUDITED = new Set(['debtors', 'invoices', 'payments', 'decisions', 'risks', 'kris', 'settings', 'escalations', 'findings', 'users', 'apiKeys', 'webhooks', 'riskContext', 'capacity', 'models']);
const opts = { region: REGION, document: '{col}/{id}' };

/** Log perubahan data (siapa, apa, kapan) untuk setiap koleksi bisnis — melengkapi log aksi. */
export const auditDataChange = onDocumentWritten(opts, async (event) => {
  const { col, id } = event.params;
  if (!AUDITED.has(col)) return;
  const before = event.data?.before?.exists ? event.data.before.data() : null;
  const after = event.data?.after?.exists ? event.data.after.data() : null;
  const op = !before ? 'create' : !after ? 'delete' : 'update';
  const changed = before && after ? Object.keys({ ...before, ...after }).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])) : Object.keys(after || before || {});
  if (op === 'update' && changed.every((k) => ['metricsAt', 'exposure', 'maxDpd', 'overdue14', 'overdue1_14', 'limit', 'pd', 'riskBand', 'riskDrivers', 'scoredAt', 'riskRecommendation', 'modelVersion'].includes(k))) return; // pembaruan metrik turunan
  await writeAudit({
    actor: { uid: (after || before)?.updatedBy || 'system', role: 'data' },
    action: `data.${op}`, target: `${col}/${id}`, details: { changed: changed.slice(0, 30) }, source: 'trigger',
  });
});

/** Dasbor real-time: setiap perubahan piutang/pembayaran memperbarui metrics/current. */
export const onInvoiceWrite = onDocumentWritten({ region: REGION, document: 'invoices/{id}' }, async () => { await recomputePortfolio(); });
export const onCashWrite = onDocumentWritten({ region: REGION, document: 'settings/{id}' }, async (e) => { if (e.params.id === 'limits') await recomputePortfolio(); });

const WA_URL = defineString('WA_GATEWAY_URL', { default: '' });
const WA_TOKEN_NAME = defineString('WA_GATEWAY_AUTH_HEADER', { default: 'Authorization' });
const WA_TOKEN = defineSecret('WA_GATEWAY_TOKEN'); // isi "-" bila gerbang WA tidak dipakai

/**
 * Pengirim pesan debitur. Bila WA_GATEWAY_URL dikonfigurasi, pesan dikirim ke gerbang WhatsApp/SMS
 * (format umum {to, message}); bila tidak, ditandai "simulasi" agar alur tetap dapat diuji.
 * Kanal email memakai koleksi `mail` (ekstensi Trigger Email).
 */
export const dispatchOutbox = onDocumentCreated({ region: REGION, document: 'outbox/{id}', secrets: [PII_KEY, WA_TOKEN] }, async (event) => {
  const msg = event.data.data();
  const ref = event.data.ref;
  const debtor = (await db.doc(`debtors/${msg.debtorId}`).get()).data();
  if (!debtor) return ref.update({ status: 'gagal', error: 'Debitur tidak ditemukan' });
  const pii = decryptJSON(debtor.pii, PII_KEY.value()) || {};
  try {
    if (msg.channel === 'email') {
      if (!pii.email) throw new Error('Email debitur kosong');
      await db.collection('mail').add({ to: [pii.email], message: { subject: 'Informasi tagihan KKMP', text: msg.body } });
      await ref.update({ status: 'terkirim', sentAt: FieldValue.serverTimestamp(), provider: 'trigger-email' });
    } else if (WA_URL.value()) {
      if (!pii.phone) throw new Error('Nomor telepon debitur kosong');
      const res = await fetch(WA_URL.value(), {
        method: 'POST',
        headers: { 'content-type': 'application/json', [WA_TOKEN_NAME.value()]: WA_TOKEN.value() },
        body: JSON.stringify({ to: pii.phone, message: msg.body, channel: msg.channel, reference: event.params.id }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`Gateway ${res.status}`);
      await ref.update({ status: 'terkirim', sentAt: FieldValue.serverTimestamp(), provider: 'gateway' });
    } else {
      await ref.update({ status: 'simulasi', sentAt: FieldValue.serverTimestamp(), provider: 'none', note: 'WA_GATEWAY_URL belum dikonfigurasi' });
    }
  } catch (e) {
    await ref.update({ status: 'gagal', error: String(e.message), attempts: FieldValue.increment(1) });
  }
});

/** Membuat dokumen profil saat pengguna baru masuk pertama kali (tanpa peran sampai admin menetapkan). */
export const ensureProfile = onCall({ region: REGION }, async (req) => {
  if (!req.auth) return { ok: false };
  const ref = db.doc(`users/${req.auth.uid}`);
  const s = await ref.get();
  if (!s.exists) await ref.set({ email: req.auth.token.email || null, name: req.auth.token.name || req.auth.token.email, role: req.auth.token.role || null, active: true, createdAt: new Date().toISOString() });
  return { ok: true, role: req.auth.token.role || null };
});
