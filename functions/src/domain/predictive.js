/**
 * Analisis prediktif potensi gagal bayar (early warning).
 *
 * Model: regresi logistik ber-regularisasi L2 yang dilatih dari riwayat piutang koperasi sendiri
 * (label gagal bayar = piutang lewat jatuh tempo > 30 hari atau dihapus). Bila data berlabel belum
 * cukup, dipakai bobot awal hasil kalibrasi pakar (prior) yang mengikuti logika buku ajar:
 * KRI mendahului (tempo tanpa riwayat bayar, warung baru tanpa 3× beli tunai) dan KRI tertinggal
 * (lewat jatuh tempo, pemakaian batas konsentrasi).
 *
 * Catatan tata kelola (Bab V.B — Bäßler & Eulerich 2026): sinyal prediktif dipakai untuk menentukan
 * KAPAN intervensi dilakukan; keputusan tetap pada pemilik risiko (lini pertama). Model tidak pernah
 * memblokir tempo secara otomatis — ia hanya memberi peringatan dini dan alasan.
 */

export const FEATURES = [
  { id: 'utilization', name: 'Pemakaian batas konsentrasi', transform: (v) => Math.min(v, 2) },
  { id: 'overdueShare', name: 'Porsi piutang lewat jatuh tempo', transform: (v) => v },
  { id: 'dpdScaled', name: 'Hari lewat jatuh tempo (maks, /30)', transform: (v) => Math.min(v / 30, 3) },
  { id: 'lateRate', name: 'Frekuensi bayar terlambat (riwayat)', transform: (v) => v },
  { id: 'avgDaysLateScaled', name: 'Rata-rata hari terlambat (/14)', transform: (v) => Math.min(v / 14, 3) },
  { id: 'extensions', name: 'Jumlah perpanjangan tempo', transform: (v) => Math.min(v, 5) / 5 },
  { id: 'isNew', name: 'Warung baru', transform: (v) => (v ? 1 : 0) },
  { id: 'insufficientCashHistory', name: 'Belum 3× beli tunai', transform: (v) => (v ? 1 : 0) },
  { id: 'noHistoryCheck', name: 'Tempo tanpa pemeriksaan riwayat bayar', transform: (v) => Math.min(v, 3) / 3 },
  { id: 'exposureGrowth', name: 'Pertumbuhan eksposur 4 minggu', transform: (v) => Math.max(-1, Math.min(v, 2)) },
  { id: 'brokenPromises', name: 'Janji bayar yang diingkari', transform: (v) => Math.min(v, 3) / 3 },
];

/** Bobot awal (prior pakar). Intercept negatif → PD dasar ±5%. */
export const PRIOR_MODEL = {
  version: 'prior-1',
  trainedAt: null,
  samples: 0,
  intercept: -2.95,
  weights: {
    utilization: 1.1,
    overdueShare: 1.6,
    dpdScaled: 1.4,
    lateRate: 1.8,
    avgDaysLateScaled: 0.7,
    extensions: 0.9,
    isNew: 0.35,
    insufficientCashHistory: 0.6,
    noHistoryCheck: 0.8,
    exposureGrowth: 0.5,
    brokenPromises: 1.2,
  },
  metrics: null,
};

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

const toDate = (v) => (v instanceof Date ? v : v?.toDate ? v.toDate() : new Date(v));
const DAY = 86400000;

/**
 * Ekstraksi fitur dari data debitur.
 * @param {{debtor:object, invoices:object[], limit:number, now?:Date, exposure4wAgo?:number}} p
 */
export function extractFeatures({ debtor, invoices, limit, now = new Date(), exposure4wAgo }) {
  let exposure = 0; let overdue = 0; let maxDpd = 0;
  let closed = 0; let late = 0; let lateDaysSum = 0; let extensions = 0; let noHistory = 0;
  for (const inv of invoices) {
    const os = Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0));
    const due = toDate(inv.dueAt);
    extensions += inv.extensions || 0;
    if (inv.historyChecked === false) noHistory++;
    if (inv.status === 'aktif' && os > 0) {
      exposure += os;
      const dpd = Math.max(0, Math.floor((now - due) / DAY));
      if (dpd > 0) overdue += os;
      maxDpd = Math.max(maxDpd, dpd);
    } else if (inv.status === 'lunas' && inv.paidAt) {
      closed++;
      const d = Math.floor((toDate(inv.paidAt) - due) / DAY);
      if (d > 0) { late++; lateDaysSum += d; }
    }
  }
  const raw = {
    utilization: limit > 0 ? exposure / limit : 0,
    overdueShare: exposure > 0 ? overdue / exposure : 0,
    dpdScaled: maxDpd,
    lateRate: closed > 0 ? late / closed : 0,
    avgDaysLateScaled: late > 0 ? lateDaysSum / late : 0,
    extensions,
    isNew: debtor.segment !== 'lama',
    insufficientCashHistory: (debtor.cashPurchases || 0) < 3,
    noHistoryCheck: noHistory,
    exposureGrowth: exposure4wAgo > 0 ? (exposure - exposure4wAgo) / exposure4wAgo : 0,
    brokenPromises: debtor.brokenPromises || 0,
  };
  return { raw, exposure, overdue, maxDpd };
}

export function vectorize(raw) {
  return FEATURES.map((f) => f.transform(raw[f.id] ?? 0));
}

/** Skor PD + penjelasan kontribusi tiap fitur (explainable). */
export function score(raw, model = PRIOR_MODEL) {
  const x = vectorize(raw);
  let z = model.intercept;
  const contributions = FEATURES.map((f, i) => {
    const c = (model.weights[f.id] || 0) * x[i];
    z += c;
    return { id: f.id, name: f.name, value: raw[f.id], contribution: c };
  });
  const pd = sigmoid(z);
  contributions.sort((a, b) => b.contribution - a.contribution);
  return {
    pd,
    band: bandOf(pd),
    topDrivers: contributions.filter((c) => c.contribution > 0.05).slice(0, 4),
    contributions,
    modelVersion: model.version,
  };
}

export function bandOf(pd) {
  if (pd >= 0.5) return 'sangat_tinggi';
  if (pd >= 0.25) return 'tinggi';
  if (pd >= 0.1) return 'sedang';
  return 'rendah';
}

export const BAND_LABEL = { rendah: 'Rendah', sedang: 'Sedang', tinggi: 'Tinggi', sangat_tinggi: 'Sangat tinggi' };

/** Rekomendasi tindakan dini sesuai band (diputuskan pemilik risiko, bukan otomatis). */
export function recommendation(band) {
  return {
    rendah: 'Pemantauan rutin; tempo standar dapat dilanjutkan dalam batas.',
    sedang: 'Kunjungi warung, konfirmasi jadwal bayar; periksa riwayat bayar sebelum tempo berikutnya.',
    tinggi: 'Penagihan intensif minggu ini; tempo baru hanya dengan keputusan bersyarat (bayar sebagian lebih dulu).',
    sangat_tinggi: 'Usulkan penghentian tempo baru kepada pengurus; susun jadwal pelunasan tertulis; laporkan ke pengawas.',
  }[band];
}

/**
 * Melatih regresi logistik (gradient descent batch + L2).
 * @param {Array<{raw:object, label:0|1}>} samples
 */
export function train(samples, { epochs = 800, lr = 0.3, l2 = 0.01, init = PRIOR_MODEL } = {}) {
  if (!samples.length) return { ...init };
  const n = samples.length;
  const X = samples.map((s) => vectorize(s.raw));
  const y = samples.map((s) => s.label);
  let b = init.intercept;
  let w = FEATURES.map((f) => init.weights[f.id] || 0);
  for (let e = 0; e < epochs; e++) {
    const gw = new Array(w.length).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      const p = sigmoid(b + dot(w, X[i]));
      const err = p - y[i];
      gb += err;
      for (let j = 0; j < w.length; j++) gw[j] += err * X[i][j];
    }
    b -= (lr * gb) / n;
    w = w.map((wj, j) => wj - lr * (gw[j] / n + l2 * wj));
  }
  const model = {
    version: `lr-${new Date().toISOString().slice(0, 10)}`,
    trainedAt: new Date().toISOString(),
    samples: n,
    intercept: b,
    weights: Object.fromEntries(FEATURES.map((f, j) => [f.id, w[j]])),
  };
  model.metrics = evaluate(model, samples);
  return model;
}

const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

/** AUC (Mann–Whitney) + Brier score + akurasi pada ambang 0,25. */
export function evaluate(model, samples) {
  const scored = samples.map((s) => ({ p: score(s.raw, model).pd, y: s.label }));
  const pos = scored.filter((s) => s.y === 1);
  const neg = scored.filter((s) => s.y === 0);
  let auc = null;
  if (pos.length && neg.length) {
    let wins = 0;
    for (const a of pos) for (const b of neg) wins += a.p > b.p ? 1 : a.p === b.p ? 0.5 : 0;
    auc = wins / (pos.length * neg.length);
  }
  const brier = scored.reduce((s, r) => s + (r.p - r.y) ** 2, 0) / (scored.length || 1);
  const acc = scored.filter((r) => (r.p >= 0.25 ? 1 : 0) === r.y).length / (scored.length || 1);
  return { auc, brier, accuracy: acc, positives: pos.length, negatives: neg.length };
}
