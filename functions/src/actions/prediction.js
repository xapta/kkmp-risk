/** Analisis prediktif gagal bayar: penilaian ulang seluruh debitur dan pelatihan model. */
import { db, FieldValue } from '../lib/firebase.js';
import { writeAudit } from '../lib/audit.js';
import { notifyRoles } from '../lib/notify.js';
import { emitEvent } from '../lib/webhooks.js';
import { getLimits } from '../lib/metrics.js';
import { extractFeatures, score, train, PRIOR_MODEL, concentrationLimit, recommendation, BAND_LABEL } from '../domain/index.js';

export async function loadModel() {
  const m = await db.doc('models/defaultRisk').get();
  return m.exists && m.data().active !== false ? m.data() : PRIOR_MODEL;
}

export async function rescoreAll(ctx = { uid: 'system', role: 'system' }, { now = new Date(), piiKey } = {}) {
  const [model, L, debtors, invoices] = await Promise.all([
    loadModel(), getLimits(),
    db.collection('debtors').where('archived', '==', false).get(),
    db.collection('invoices').get(),
  ]);
  const byDebtor = new Map();
  for (const d of invoices.docs) {
    const inv = d.data();
    if (!byDebtor.has(inv.debtorId)) byDebtor.set(inv.debtorId, []);
    byDebtor.get(inv.debtorId).push(inv);
  }
  const escalated = [];
  let batch = db.batch(); let ops = 0;
  for (const d of debtors.docs) {
    const debtor = d.data();
    const list = byDebtor.get(d.id) || [];
    const feats = extractFeatures({ debtor, invoices: list, limit: concentrationLimit(debtor, L), now, exposure4wAgo: debtor.exposure4wAgo });
    const s = score(feats.raw, model);
    const prevBand = debtor.riskBand;
    batch.update(d.ref, {
      pd: Number(s.pd.toFixed(4)), riskBand: s.band,
      riskDrivers: s.topDrivers.map((x) => ({ name: x.name, contribution: Number(x.contribution.toFixed(3)) })),
      riskRecommendation: recommendation(s.band), scoredAt: now.toISOString(), modelVersion: s.modelVersion,
    });
    batch.set(d.ref.collection('scores').doc(now.toISOString().slice(0, 10)), { pd: s.pd, band: s.band, at: now.toISOString() });
    ops += 2;
    if (ops > 400) { await batch.commit(); batch = db.batch(); ops = 0; }
    const worse = ['tinggi', 'sangat_tinggi'].includes(s.band) && prevBand !== s.band && !(prevBand === 'sangat_tinggi');
    if (worse) escalated.push({ id: d.id, name: debtor.name, pd: s.pd, band: s.band, from: prevBand, drivers: s.topDrivers.map((x) => x.name) });
  }
  if (ops) await batch.commit();
  for (const e of escalated) {
    await notifyRoles(['manajer_unit', 'pengurus_usaha'], {
      title: `Peringatan dini: ${e.name} berisiko ${BAND_LABEL[e.band]} gagal bayar`,
      body: `Probabilitas ${(e.pd * 100).toFixed(0)}%. Pemicu: ${e.drivers.join(', ')}. Saran: ${recommendation(e.band)}`,
      severity: e.band === 'sangat_tinggi' ? 'critical' : 'warning', type: 'prediksi', link: `/debitur/${e.id}`,
    });
    await emitEvent('debtor.risk_band_changed', { debtorId: e.id, from: e.from || null, to: e.band, pd: e.pd }, piiKey);
  }
  await db.collection('predictionRuns').add({ at: now.toISOString(), modelVersion: model.version, scored: debtors.size, escalated: escalated.length, by: ctx.uid });
  return { scored: debtors.size, escalated: escalated.length, modelVersion: model.version };
}

/**
 * Data latih: setiap piutang yang sudah "berakhir" (lunas, dihapus, atau aktif > 30 hari lewat jatuh tempo)
 * dengan fitur dihitung dari riwayat debitur SEBELUM piutang diterbitkan (tanpa kebocoran informasi).
 */
export async function trainModel(ctx) {
  const L = await getLimits();
  const [debtors, invoices] = await Promise.all([db.collection('debtors').get(), db.collection('invoices').get()]);
  const dmap = new Map(debtors.docs.map((d) => [d.id, d.data()]));
  const all = invoices.docs.map((d) => ({ id: d.id, ...d.data() }));
  const now = new Date();
  const samples = [];
  for (const inv of all) {
    const dpdNow = Math.floor((now - new Date(inv.dueAt)) / 86400000);
    const lateDays = inv.paidAt ? Math.floor((new Date(inv.paidAt) - new Date(inv.dueAt)) / 86400000) : null;
    let label = null;
    if (inv.status === 'dihapus') label = 1;
    else if (inv.status === 'lunas') label = lateDays > 30 ? 1 : 0;
    else if (inv.status === 'aktif' && dpdNow > 30) label = 1;
    if (label == null) continue;
    const debtor = dmap.get(inv.debtorId);
    if (!debtor) continue;
    const issued = new Date(inv.issuedAt);
    const prior = all.filter((x) => x.debtorId === inv.debtorId && new Date(x.issuedAt) < issued).map((x) => {
      // status pada saat penerbitan
      const paidBefore = x.paidAt && new Date(x.paidAt) < issued;
      return { ...x, status: paidBefore ? 'lunas' : 'aktif', paidAmount: paidBefore ? x.amount : 0 };
    });
    const feats = extractFeatures({ debtor: { ...debtor, brokenPromises: 0 }, invoices: [...prior, { ...inv, paidAmount: 0, status: 'aktif', dueAt: inv.dueAt }], limit: concentrationLimit(debtor, L), now: issued });
    samples.push({ raw: feats.raw, label });
  }
  const positives = samples.filter((s) => s.label === 1).length;
  if (samples.length < 30 || positives < 5) {
    return { trained: false, reason: `Data berlabel belum cukup (${samples.length} sampel, ${positives} gagal bayar). Model prior pakar tetap dipakai.`, samples: samples.length };
  }
  // validasi silang sederhana: 80/20
  const shuffled = samples.map((s, i) => ({ s, k: Math.sin(i * 9301 + 49297) })).sort((a, b) => a.k - b.k).map((x) => x.s);
  const cut = Math.floor(shuffled.length * 0.8);
  const model = train(shuffled.slice(0, cut));
  const { evaluate } = await import('../domain/predictive.js');
  const holdout = evaluate(model, shuffled.slice(cut));
  const current = await loadModel();
  const currentHoldout = evaluate(current, shuffled.slice(cut));
  const better = holdout.auc != null && (currentHoldout.auc == null || holdout.auc >= currentHoldout.auc - 0.01);
  const finalModel = better ? { ...train(samples), holdout, active: true } : null;
  if (finalModel) await db.doc('models/defaultRisk').set({ ...finalModel, trainedBy: ctx.uid, updatedAt: FieldValue.serverTimestamp() });
  await db.collection('models').doc('defaultRisk').collection('runs').add({ at: now.toISOString(), samples: samples.length, positives, holdout, currentHoldout, adopted: !!finalModel });
  await writeAudit({ actor: ctx, action: 'model.train', target: 'models/defaultRisk', details: { samples: samples.length, positives, auc: holdout.auc, adopted: !!finalModel } });
  return { trained: !!finalModel, samples: samples.length, positives, holdout, previous: currentHoldout };
}
