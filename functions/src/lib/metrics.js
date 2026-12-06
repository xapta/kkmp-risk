/**
 * Agregasi portofolio piutang untuk dasbor real-time (dokumen metrics/current).
 * Dipanggil setiap kali piutang/pembayaran berubah dan oleh jadwal harian.
 */
import { db, FieldValue } from './firebase.js';
import {
  DEFAULT_LIMITS, aging, outstandingOf, concentrationLimit, evaluateLimits, effectiveZones, worstZone, daysPastDue,
} from '../domain/index.js';

export async function getLimits() {
  const s = await db.doc('settings/limits').get();
  return { ...DEFAULT_LIMITS, ...(s.exists ? s.data().values : {}) };
}

export async function getCashPosition() {
  const s = await db.doc('settings/cashPosition').get();
  return s.exists ? s.data() : { cash: 0, stockPurchases2w: 0, installmentMonth: 0 };
}

export async function recomputePortfolio({ now = new Date() } = {}) {
  const L = await getLimits();
  const [debtorsSnap, invSnap, cashPos, histSnap] = await Promise.all([
    db.collection('debtors').where('archived', '==', false).get(),
    db.collection('invoices').where('status', '==', 'aktif').get(),
    getCashPosition(),
    db.collection('limitReports').orderBy('weekEnd', 'desc').limit(6).get(),
  ]);
  const invoices = invSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const byDebtor = new Map();
  for (const inv of invoices) {
    if (!byDebtor.has(inv.debtorId)) byDebtor.set(inv.debtorId, []);
    byDebtor.get(inv.debtorId).push(inv);
  }

  const portfolio = aging(invoices, now);
  const debtorRows = [];
  const breaches = [];
  const batch = db.batch();
  let batchOps = 0;
  for (const d of debtorsSnap.docs) {
    const debtor = d.data();
    const list = byDebtor.get(d.id) || [];
    const a = aging(list, now);
    const limit = concentrationLimit(debtor, L);
    const row = {
      id: d.id, code: debtor.code, name: debtor.name, segment: debtor.segment,
      exposure: a.total, notDue: a.notDue, overdue1_14: a.overdue1_14, overdue14: a.overdue14,
      maxDpd: a.maxDpd, limit, utilization: limit ? a.total / limit : 0,
      pd: debtor.pd ?? null, riskBand: debtor.riskBand ?? null, blocked: !!debtor.blocked,
    };
    debtorRows.push(row);
    if (a.total > limit) breaches.push({ id: d.id, name: debtor.name, exposure: a.total, limit, excess: a.total - limit });
    const changed = debtor.exposure !== a.total || debtor.maxDpd !== a.maxDpd || debtor.overdue14 !== a.overdue14;
    if (changed) {
      batch.update(d.ref, { exposure: a.total, maxDpd: a.maxDpd, overdue14: a.overdue14, overdue1_14: a.overdue1_14, limit, metricsAt: now.toISOString() });
      batchOps++;
    }
  }
  if (batchOps) await batch.commit();

  const limits = evaluateLimits({
    outstanding: portfolio.total, overdue14: portfolio.overdue14,
    cash: cashPos.cash || 0, stockPurchases2w: cashPos.stockPurchases2w || 0, installmentMonth: cashPos.installmentMonth || 0,
  }, L);
  const history = histSnap.docs.map((d) => d.data()).reverse().map((r) => ({ zones: r.zones }));
  const eff = effectiveZones([...history, { zones: limits.zones }], L);

  // KRI mendahului: tempo baru tanpa pemeriksaan riwayat bayar, 30 hari terakhir
  const since = new Date(now.getTime() - 30 * 86400000).toISOString();
  const noHist = await db.collection('invoices').where('historyChecked', '==', false).where('issuedAt', '>=', since).get();

  const pdBands = { rendah: 0, sedang: 0, tinggi: 0, sangat_tinggi: 0 };
  let expectedLoss = 0;
  for (const r of debtorRows) {
    if (r.riskBand) pdBands[r.riskBand] = (pdBands[r.riskBand] || 0) + 1;
    if (r.pd != null) expectedLoss += r.pd * r.exposure;
  }
  const upcoming = invoices
    .filter((i) => { const dd = new Date(i.dueAt); return dd >= now && dd - now <= 7 * 86400000; })
    .reduce((s, i) => s + outstandingOf(i), 0);

  const metrics = {
    updatedAt: now.toISOString(),
    serverTime: FieldValue.serverTimestamp(),
    limitsConfig: L,
    portfolio: {
      outstanding: portfolio.total, buckets: portfolio.buckets, notDue: portfolio.notDue,
      overdue1_14: portfolio.overdue1_14, overdue14: portfolio.overdue14, overdueRatio: portfolio.overdueRatio,
      activeInvoices: invoices.length, debtors: debtorsSnap.size,
      activeDebtors: debtorRows.filter((r) => r.exposure > 0).length,
      dueNext7Days: upcoming, expectedLoss,
      overdueInvoices: invoices.filter((i) => daysPastDue(i, now) > 0).length,
    },
    cash: cashPos,
    limits: { ...limits, cashCoverage: Number.isFinite(limits.cashCoverage) ? limits.cashCoverage : null },
    effectiveZones: eff,
    overallZone: worstZone(Object.values(eff).map((z) => z.effective)),
    leadingKri: { tempoNoHistory30d: noHist.size },
    concentrationBreaches: breaches,
    topDebtors: debtorRows.sort((a, b) => b.exposure - a.exposure).slice(0, 10),
    watchlist: debtorRows.filter((r) => ['tinggi', 'sangat_tinggi'].includes(r.riskBand) || r.maxDpd > 14)
      .sort((a, b) => (b.pd || 0) - (a.pd || 0)).slice(0, 15),
    pdBands,
  };
  await db.doc('metrics/current').set(metrics);
  return metrics;
}
