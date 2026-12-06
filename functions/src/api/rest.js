/**
 * REST API v1 untuk platform eksternal (bank, payment gateway, dinas pembina, BI/BI-tools).
 * Autentikasi: header `X-API-Key: kkmp_...` (atau Authorization: Bearer). Scope per kunci.
 * Spesifikasi: GET /v1/openapi.json  (berkas sumber: docs/openapi.yaml)
 */
import express from 'express';
import cors from 'cors';
import { onRequest } from 'firebase-functions/v2/https';
import { db, FieldValue, REGION } from '../lib/firebase.js';
import { sha256 } from '../lib/crypto.js';
import { writeAudit } from '../lib/audit.js';
import { recordPayment } from '../actions/payments.js';
import { aging } from '../domain/index.js';
import { PII_KEY } from './rpc.js';
import { OPENAPI } from './openapi.js';

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: '256kb' }));

// Pembatas laju sederhana per instans (60 permintaan/menit/kunci)
const buckets = new Map();
function rateLimit(key) {
  const now = Date.now();
  const b = buckets.get(key) || { n: 0, t: now };
  if (now - b.t > 60000) { b.n = 0; b.t = now; }
  b.n++; buckets.set(key, b);
  return b.n <= 60;
}

async function authKey(req, res, next) {
  const raw = req.get('x-api-key') || (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!raw || !raw.startsWith('kkmp_')) return res.status(401).json({ error: 'API key diperlukan' });
  const snap = await db.collection('apiKeys').where('hash', '==', sha256(raw)).limit(1).get();
  if (snap.empty) return res.status(401).json({ error: 'API key tidak valid' });
  const k = snap.docs[0];
  const key = k.data();
  if (!key.active) return res.status(401).json({ error: 'API key dicabut' });
  if (key.expiresAt && new Date(key.expiresAt) < new Date()) return res.status(401).json({ error: 'API key kedaluwarsa' });
  if (!rateLimit(k.id)) return res.status(429).json({ error: 'Terlalu banyak permintaan' });
  req.apiKey = { id: k.id, ...key };
  k.ref.update({ lastUsedAt: new Date().toISOString(), uses: FieldValue.increment(1) }).catch(() => {});
  db.collection('apiLogs').add({ keyId: k.id, method: req.method, path: req.path, at: new Date().toISOString(), ip: req.ip }).catch(() => {});
  next();
}
const scope = (s) => (req, res, next) => (req.apiKey.scopes.includes(s) ? next() : res.status(403).json({ error: `Scope ${s} diperlukan` }));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => res.status(e.httpErrorCode?.status || 500).json({ error: e.message }));

const v1 = express.Router();
v1.get('/health', (_req, res) => res.json({ ok: true, service: 'kkmp-risk', version: '1.0.0', time: new Date().toISOString() }));
v1.get('/openapi.json', (_req, res) => res.json(OPENAPI));

v1.use(authKey);

v1.get('/metrics', scope('read:metrics'), wrap(async (_req, res) => {
  const m = await db.doc('metrics/current').get();
  if (!m.exists) return res.json({});
  const { limits, effectiveZones, overallZone, portfolio, leadingKri, pdBands, updatedAt, concentrationBreaches } = m.data();
  res.json({ updatedAt, overallZone, limits, effectiveZones, portfolio, leadingKri, pdBands, concentrationBreaches: concentrationBreaches.map(({ id, exposure, limit }) => ({ debtorId: id, exposure, limit })) });
}));

v1.get('/limits/weekly', scope('read:metrics'), wrap(async (req, res) => {
  const n = Math.min(Number(req.query.limit) || 12, 52);
  const s = await db.collection('limitReports').orderBy('weekId', 'desc').limit(n).get();
  res.json({ data: s.docs.map((d) => { const x = d.data(); return { weekId: x.weekId, outstanding: x.outstanding, overdueRatio: x.overdueRatio, cashCoverage: x.cashCoverage, zones: x.zones, overallZone: x.overallZone }; }) });
}));

const publicDebtor = (d) => { const x = d.data(); return { id: d.id, code: x.code, name: x.name, segment: x.segment, exposure: x.exposure || 0, overdue14: x.overdue14 || 0, maxDpd: x.maxDpd || 0, limit: x.limit || null, pd: x.pd ?? null, riskBand: x.riskBand ?? null, blocked: !!x.blocked }; };

v1.get('/debtors', scope('read:debtors'), wrap(async (req, res) => {
  const n = Math.min(Number(req.query.limit) || 100, 500);
  let q = db.collection('debtors').where('archived', '==', false).orderBy('code').limit(n);
  if (req.query.cursor) q = q.startAfter(String(req.query.cursor));
  const s = await q.get();
  res.json({ data: s.docs.map(publicDebtor), nextCursor: s.size === n ? s.docs[s.size - 1].data().code : null });
}));
v1.get('/debtors/:id', scope('read:debtors'), wrap(async (req, res) => {
  const d = await db.doc(`debtors/${req.params.id}`).get();
  if (!d.exists) return res.status(404).json({ error: 'Tidak ditemukan' });
  res.json(publicDebtor(d));
}));

v1.get('/receivables', scope('read:receivables'), wrap(async (req, res) => {
  let q = db.collection('invoices');
  if (req.query.status) q = q.where('status', '==', String(req.query.status));
  if (req.query.debtorId) q = q.where('debtorId', '==', String(req.query.debtorId));
  const s = await q.limit(Math.min(Number(req.query.limit) || 200, 1000)).get();
  res.json({ data: s.docs.map((d) => { const x = d.data(); return { id: d.id, debtorId: x.debtorId, debtorName: x.debtorName, amount: x.amount, paidAmount: x.paidAmount || 0, issuedAt: x.issuedAt, dueAt: x.dueAt, status: x.status, extensions: x.extensions || 0 }; }) });
}));
v1.get('/aging', scope('read:receivables'), wrap(async (_req, res) => {
  const s = await db.collection('invoices').where('status', '==', 'aktif').get();
  res.json(aging(s.docs.map((d) => d.data())));
}));

v1.get('/risks', scope('read:risks'), wrap(async (_req, res) => {
  const s = await db.collection('risks').where('status', '==', 'aktif').get();
  res.json({ data: s.docs.map((d) => { const x = d.data(); return { id: d.id, code: x.code, event: x.event, category: x.category, impactArea: x.impactArea, inherent: x.inherent, residual: x.residual, ownerRole: x.ownerRole, treatment: x.treatment }; }) });
}));
v1.get('/reports/:id', scope('read:reports'), wrap(async (req, res) => {
  const d = await db.doc(`reports/${req.params.id}`).get();
  if (!d.exists) return res.status(404).json({ error: 'Tidak ditemukan' });
  res.json({ id: d.id, ...d.data() });
}));

v1.post('/payments', scope('write:payments'), wrap(async (req, res) => {
  const { invoiceId, amount, paidAt, externalRef, method } = req.body || {};
  if (!externalRef) return res.status(400).json({ error: 'externalRef wajib (kunci idempotensi)' });
  const actor = { uid: `apikey:${req.apiKey.id}`, role: 'api', email: null, name: req.apiKey.name };
  const out = await recordPayment(actor, { invoiceId, amount, paidAt, externalRef, method: method || 'transfer' }, { piiKey: PII_KEY.value(), source: 'api' });
  res.status(out.duplicate ? 200 : 201).json(out);
}));

app.use('/v1', v1);
app.use('/api/v1', v1); // dukungan rewrite Firebase Hosting /api/**

app.use((err, _req, res, _next) => { console.error(err); writeAudit({ action: 'api.error', details: { message: String(err.message) } }).catch(() => {}); res.status(500).json({ error: 'Kesalahan server' }); });

export const api = onRequest({ region: REGION, secrets: [PII_KEY], cors: true }, app);
export { app };
