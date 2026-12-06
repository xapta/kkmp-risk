/* Uji domain terhadap contoh angka di buku ajar. Jalankan: npm test (node --test). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assess, prioritize, residualFrom, computeCapacity, evaluateLimits, effectiveZones, JUTA,
  classifyTempo, checkSegregation, aging, score, train, PRIOR_MODEL, kriZone, buildEscalation,
} from '../src/domain/index.js';

test('Tabel IV.2: kapasitas likuiditas 132 juta dan modal 150 juta', () => {
  const c = computeCapacity({ cash: 95 * JUTA, monthlyOpex: 9 * JUTA, monthlyInstallment: 14 * JUTA, unusedFacility: 60 * JUTA, equity: 210 * JUTA, simpananPokok: 60 * JUTA });
  assert.equal(c.minimumCash, 23 * JUTA);
  assert.equal(c.liquidityCapacity, 132 * JUTA);
  assert.equal(c.capitalCapacity, 150 * JUTA);
  assert.ok(c.healthy);
  assert.equal(Math.round(c.appetiteShare * 100), 76);
});

test('Simulasi Juni Bab IV.D: H, K, M', () => {
  const r = evaluateLimits({ outstanding: 88 * JUTA, overdue14: 7.5 * JUTA, cash: 61 * JUTA, stockPurchases2w: 79 * JUTA, installmentMonth: 14 * JUTA });
  assert.deepEqual(r.zones, { outstanding: 'H', overdueRatio: 'K', cashCoverage: 'M' });
});

test('Tabel VI.2: 15 Agustus M,M,M dan aturan durasi kuning', () => {
  const weeks = [
    [92, 0.041, 1.12], [95, 0.046, 1.05], [97, 0.053, 0.96], [99, 0.058, 0.91], [104, 0.069, 0.78], [111, 0.087, 0.62], [118, 0.12, 0.41],
  ].map(([o, r, c]) => evaluateLimits({ outstanding: o * JUTA, overdue14: o * JUTA * r, cash: c * 100, stockPurchases2w: 100, installmentMonth: 0 }));
  assert.deepEqual(weeks[6].zones, { outstanding: 'M', overdueRatio: 'M', cashCoverage: 'M' });
  // 1 Agustus: rasio lewat jatuh tempo kuning tiga minggu berturut-turut → efektif merah
  const eff = effectiveZones(weeks.slice(0, 5));
  assert.equal(eff.overdueRatio.raw, 'K');
  assert.equal(eff.overdueRatio.effective, 'M');
  assert.equal(eff.overdueRatio.durationBreach, true);
});

test('Tabel VIII.12: L1 residual 3 (Rendah) dari pengendalian preventif 4 + detektif 3', () => {
  const r = residualFrom({ likelihood: 5, impact: 2 }, [
    { type: 'preventif', effectiveness: 4, evidence: 'P' },
    { type: 'detektif', effectiveness: 3, evidence: 'P' },
  ], 'layanan');
  assert.equal(r.inherent.score, 10);
  assert.equal(r.residual.score, 3);
  assert.equal(r.residual.level, 'Rendah');
});

test('L2: pengendalian kurang efektif tidak menurunkan skor; L4 korektif 3 → 6', () => {
  const l2 = residualFrom({ likelihood: 3, impact: 4 }, [{ type: 'preventif', effectiveness: 2, evidence: 'F' }], 'keselamatan');
  assert.equal(l2.residual.score, 12);
  const l4 = residualFrom({ likelihood: 3, impact: 3 }, [{ type: 'korektif', effectiveness: 3, evidence: 'P' }], 'layanan');
  assert.equal(l4.residual.score, 6);
  const asumsi = residualFrom({ likelihood: 3, impact: 3 }, [{ type: 'preventif', effectiveness: 5, evidence: 'A' }], 'layanan');
  assert.equal(asumsi.residual.score, 9);
});

test('Aturan pengaman: L6 kebakaran 1×5 di area keselamatan → Sedang dan lapor pengawas', () => {
  const a = assess({ likelihood: 1, impact: 5, impactArea: 'keselamatan' });
  assert.equal(a.score, 5);
  assert.equal(a.level, 'Sedang');
  assert.ok(a.safeguardApplied && a.reportToSupervisor);
  assert.equal(assess({ likelihood: 1, impact: 5, impactArea: 'reputasi' }).level, 'Rendah');
});

test('Prioritas berlapis: L2 (12) lalu L3 (9) lalu L6 (5), override pengurus memindahkan L6', () => {
  const mk = (code, k, d, area) => ({ code, impactArea: area, residual: assess({ likelihood: k, impact: d, impactArea: area }) });
  const r = prioritize([mk('L6', 1, 5, 'keselamatan'), mk('L3', 3, 3, 'kepatuhan'), mk('L2', 3, 4, 'keselamatan')]);
  assert.deepEqual(r.map((x) => x.code), ['L2', 'L3', 'L6']);
});

test('Matriks kewenangan & pemisahan fungsi', () => {
  const req = { kind: 'tempo_standar', proposedBy: 'u1' };
  assert.equal(checkSegregation(req, 'decide', { uid: 'u2', role: 'manajer_unit' }).ok, true);
  assert.equal(checkSegregation(req, 'decide', { uid: 'u1', role: 'manajer_unit' }).ok, false);
  assert.equal(checkSegregation(req, 'decide', { uid: 'u3', role: 'petugas_penjualan' }).ok, false);
  const big = { kind: 'tempo_di_atas_batas', proposedBy: 'u1' };
  assert.equal(checkSegregation(big, 'decide', { uid: 'u9', role: 'ketua_pengurus' }).ok, false, 'wajib notulen');
  assert.equal(checkSegregation({ ...big, minutesRef: 'NOT-01' }, 'decide', { uid: 'u9', role: 'ketua_pengurus' }).ok, true);
});

test('Keputusan bersyarat: warung baru belum 3× tunai, dan konsentrasi Teh Imas 7,4 juta > 5 juta', () => {
  const c = classifyTempo({ debtor: { segment: 'baru', cashPurchases: 1 }, amount: 7.4 * JUTA, tempoDays: 14, currentExposure: 0, historyChecked: false });
  assert.equal(c.kind, 'tempo_di_atas_batas');
  assert.equal(c.withinPolicy, false);
  assert.ok(c.issues.length >= 3);
  const ok = classifyTempo({ debtor: { segment: 'lama', cashPurchases: 10 }, amount: 3 * JUTA, tempoDays: 14, currentExposure: 4 * JUTA, historyChecked: true });
  assert.equal(ok.kind, 'tempo_standar');
  assert.ok(ok.withinPolicy);
});

test('Umur piutang', () => {
  const now = new Date('2026-08-20T10:00:00');
  const a = aging([
    { amount: 6e6, paidAmount: 0, dueAt: '2026-08-10', status: 'aktif' },
    { amount: 6.5e6, paidAmount: 0, dueAt: '2026-07-20', status: 'aktif' },
    { amount: 5e6, paidAmount: 5e6, dueAt: '2026-07-01', status: 'lunas' },
    { amount: 2e6, paidAmount: 0, dueAt: '2026-08-25', status: 'aktif' },
  ], now);
  assert.equal(a.total, 14.5e6);
  assert.equal(a.overdue1_14, 6e6);
  assert.equal(a.overdue14, 6.5e6);
});

test('Model prediktif: debitur bermasalah > debitur sehat, dan pelatihan memberi AUC tinggi', () => {
  const bad = { utilization: 1.25, overdueShare: 0.5, dpdScaled: 20, lateRate: 0.6, avgDaysLateScaled: 10, extensions: 2, isNew: false, insufficientCashHistory: false, noHistoryCheck: 1, exposureGrowth: 0.3, brokenPromises: 1 };
  const good = { utilization: 0.4, overdueShare: 0, dpdScaled: 0, lateRate: 0, avgDaysLateScaled: 0, extensions: 0, isNew: false, insufficientCashHistory: false, noHistoryCheck: 0, exposureGrowth: 0, brokenPromises: 0 };
  assert.ok(score(bad).pd > 0.5);
  assert.ok(score(good).pd < 0.1);
  const samples = [];
  for (let i = 0; i < 60; i++) {
    const t = i / 60;
    samples.push({ raw: { ...good, lateRate: t * 0.3, utilization: 0.3 + t * 0.4 }, label: 0 });
    samples.push({ raw: { ...bad, lateRate: 0.3 + t * 0.5, dpdScaled: 10 + t * 30 }, label: 1 });
  }
  const m = train(samples, { epochs: 200, init: PRIOR_MODEL });
  assert.ok(m.metrics.auc > 0.9);
});

test('KRI zona dan eskalasi', () => {
  assert.equal(kriZone({ direction: 'up', safe: 1, warning: 3 }, 2), 'K');
  assert.equal(kriZone({ direction: 'up', safe: 0, warning: 2 }, 3), 'M');
  const e = buildEscalation({ indicator: 'cashCoverage', zone: 'M', value: 0.62, weekId: '2026-W32', now: new Date('2026-08-10T00:00:00Z') });
  assert.equal(e.deadline.slice(0, 10), '2026-08-13');
  assert.ok(e.requiredAction.includes('Tempo baru dihentikan'));
});
