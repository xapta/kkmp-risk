/**
 * Satu titik masuk callable (`rpc`) dengan tabel kendali akses berbasis peran (RBAC).
 * Peran dibaca dari custom claims token Firebase Auth; pengguna nonaktif ditolak.
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { db, REGION } from '../lib/firebase.js';
import { MANAGEMENT, PII_READERS, BUSINESS_ROLES } from '../actions/_util.js';
import * as debtors from '../actions/debtors.js';
import * as decisions from '../actions/decisions.js';
import { recordPayment } from '../actions/payments.js';
import * as gov from '../actions/governance.js';
import * as reg from '../actions/register.js';
import * as pred from '../actions/prediction.js';
import { generateReport } from '../actions/reports.js';
import * as integ from '../actions/integration.js';
import * as users from '../actions/users.js';

export const PII_KEY = defineSecret('PII_KEY');

const K = 'ketua_pengurus'; const PU = 'pengurus_usaha'; const B = 'bendahara'; const MU = 'manajer_unit';
const PP = 'petugas_penjualan'; const PA = 'petugas_admin'; const PW = 'pengawas'; const AD = 'admin'; const AU = 'auditor';
const ANY = '*';

export const ACL = {
  'debtors.create': [[PA, MU, PU], debtors.createDebtor],
  'debtors.update': [[PA, MU, PU, K], debtors.updateDebtor],
  'debtors.revealPII': [PII_READERS, debtors.revealPII],
  'debtors.cashPurchase': [[PP, PA], debtors.recordCashPurchase],
  'debtors.setBlocked': [[K, PU], debtors.setBlocked],
  'debtors.promise': [[PP, MU, PA], debtors.logPromise],
  'decisions.propose': [[K, PU, B, MU, PP], decisions.propose],
  'decisions.decide': [[MU, PU, K], decisions.decide],
  'decisions.record': [[PA, B], decisions.record],
  'payments.record': [[PA, B], recordPayment],
  'cash.update': [[B], gov.updateCashPosition],
  'capacity.compute': [[B], gov.computeCapacitySnapshot],
  'limits.weeklyReport': [[B, K], (ctx, _i, o) => gov.runWeeklyLimitReport(ctx, o)],
  'escalations.act': [[K, PU, B, MU], gov.actOnEscalation],
  'findings.create': [[PW], gov.createFinding],
  'findings.update': [[PW, K, PU, MU, B], gov.updateFinding],
  'context.update': [[K, PU], reg.updateContext],
  'risks.upsert': [MANAGEMENT, reg.upsertRisk],
  'risks.review': [[PW], reg.reviewRisk],
  'risks.archive': [[K], reg.archiveRisk],
  'kris.upsert': [MANAGEMENT, reg.upsertKri],
  'kris.reading': [MANAGEMENT, reg.recordKriReading],
  'prediction.run': [[K, PU, B, MU, PW], (ctx, _i, o) => pred.rescoreAll(ctx, o)],
  'prediction.train': [[K, B], pred.trainModel],
  'reports.generate': [[K, PU, B, MU, PW], generateReport],
  'users.setRole': [[AD], users.setRole],
  'users.invite': [[AD], users.inviteUser],
  'apiKeys.create': [[AD], integ.createApiKey],
  'apiKeys.revoke': [[AD], integ.revokeApiKey],
  'webhooks.upsert': [[AD], integ.upsertWebhook],
  'webhooks.delete': [[AD], integ.deleteWebhook],
  'monitoring.runDaily': [[K, B], async (ctx, data, opts) => {
    // impor dinamis: modul terjadwal mengimpor PII_KEY dari berkas ini
    const { dailyJob } = await import('../scheduled/index.js');
    return dailyJob(new Date(), opts?.piiKey);
  }],
  'audit.verify': [[AD, PW, AU], integ.verifyAudit],
  'audit.log': [ANY, integ.logClientEvent],
  'notifications.read': [ANY, integ.markNotificationRead],
};

export async function contextFromAuth(authCtx) {
  if (!authCtx) throw new HttpsError('unauthenticated', 'Silakan masuk terlebih dahulu.');
  const role = authCtx.token.role;
  if (!role) throw new HttpsError('permission-denied', 'Akun Anda belum diberi peran oleh administrator.');
  const u = await db.doc(`users/${authCtx.uid}`).get();
  if (u.exists && u.data().active === false) throw new HttpsError('permission-denied', 'Akun dinonaktifkan.');
  return { uid: authCtx.uid, email: authCtx.token.email || null, role, name: u.exists ? u.data().name : authCtx.token.name };
}

export async function dispatch(action, ctx, data, opts) {
  const entry = ACL[action];
  if (!entry) throw new HttpsError('not-found', `Aksi tidak dikenal: ${action}`);
  const [roles, handler] = entry;
  if (roles !== ANY && !roles.includes(ctx.role)) {
    throw new HttpsError('permission-denied', `Peran "${ctx.role}" tidak berwenang menjalankan ${action}.`);
  }
  return handler(ctx, data || {}, opts);
}

export const rpc = onCall({ region: REGION, secrets: [PII_KEY], memory: '512MiB', timeoutSeconds: 120 }, async (req) => {
  const ctx = await contextFromAuth(req.auth);
  const { action, data } = req.data || {};
  try {
    return await dispatch(action, ctx, data, { piiKey: PII_KEY.value(), ip: req.rawRequest?.ip || null });
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    console.error(action, e);
    throw new HttpsError('internal', e.message || 'Kesalahan server');
  }
});

export { BUSINESS_ROLES };
