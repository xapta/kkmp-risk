/**
 * Piutang (tempo) debitur/warung: umur piutang, eksposur, matriks kewenangan, keputusan bersyarat.
 * Sumber: Tabel III.2 (matriks kewenangan pemberian tempo), Tabel VI.3 (umur piutang per warung),
 *         Bab IV.C.4 (pernyataan pendamping selera), Bab IV.E.2 (keputusan bersyarat),
 *         Tabel V.4 (temuan: tempo baru tanpa pemeriksaan riwayat bayar).
 */
import { DEFAULT_LIMITS } from './limits.js';

const DAY = 86400000;
const toDate = (v) => (v instanceof Date ? v : v?.toDate ? v.toDate() : new Date(v));

export const outstandingOf = (inv) => Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0));

/** Hari lewat jatuh tempo (0 jika belum jatuh tempo). */
export function daysPastDue(inv, now = new Date()) {
  const due = toDate(inv.dueAt);
  const diff = Math.floor((startOfDay(now) - startOfDay(due)) / DAY);
  return Math.max(0, diff);
}
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export const AGING_BUCKETS = [
  { id: 'current', name: 'Belum jatuh tempo', test: (d) => d === 0 },
  { id: 'd1_14', name: 'Lewat 1–14 hari', test: (d) => d >= 1 && d <= 14 },
  { id: 'd15_30', name: 'Lewat 15–30 hari', test: (d) => d >= 15 && d <= 30 },
  { id: 'd31_60', name: 'Lewat 31–60 hari', test: (d) => d >= 31 && d <= 60 },
  { id: 'd60p', name: 'Lewat > 60 hari', test: (d) => d > 60 },
];

/** Umur piutang satu debitur atau satu portofolio. */
export function aging(invoices, now = new Date()) {
  const b = { current: 0, d1_14: 0, d15_30: 0, d31_60: 0, d60p: 0 };
  let total = 0;
  let maxDpd = 0;
  for (const inv of invoices) {
    if (inv.status && inv.status !== 'aktif') continue;
    const os = outstandingOf(inv);
    if (os <= 0) continue;
    const dpd = daysPastDue(inv, now);
    maxDpd = Math.max(maxDpd, dpd);
    const bucket = AGING_BUCKETS.find((x) => x.test(dpd));
    b[bucket.id] += os;
    total += os;
  }
  const overdue14 = b.d15_30 + b.d31_60 + b.d60p;
  return {
    total, buckets: b, maxDpd,
    notDue: b.current, overdue1_14: b.d1_14, overdue14,
    overdueRatio: total > 0 ? overdue14 / total : 0,
  };
}

/** Batas konsentrasi per warung (pernyataan pendamping selera). */
export function concentrationLimit(debtor, L = DEFAULT_LIMITS) {
  if (debtor.customLimit && debtor.customLimitApprovedBy) return debtor.customLimit;
  return debtor.segment === 'lama' ? L.concentrationOld : L.concentrationNew;
}

/* ---------------------- Matriks kewenangan (Tabel III.2) ---------------------- */

export const ROLES = {
  admin: 'Administrator sistem (TI)',
  ketua_pengurus: 'Ketua pengurus',
  pengurus_usaha: 'Pengurus bidang usaha',
  bendahara: 'Bendahara',
  manajer_unit: 'Manajer unit distribusi',
  petugas_penjualan: 'Petugas penjualan',
  petugas_admin: 'Petugas administrasi',
  pengawas: 'Pengawas',
  auditor: 'Auditor eksternal / dinas pembina (baca saja)',
};

/** Lini pada model tiga lini (Tabel V.2, varian koperasi). */
export const THREE_LINES = {
  badan_pengatur: { name: 'Badan pengatur', who: 'Rapat Anggota' },
  lini1: { name: 'Lini pertama', roles: ['ketua_pengurus', 'pengurus_usaha', 'manajer_unit', 'petugas_penjualan', 'petugas_admin'] },
  lini2: { name: 'Lini kedua', roles: ['bendahara'], note: 'Rekap batas dan eskalasi' },
  lini3: { name: 'Lini ketiga', roles: ['pengawas'], note: 'Independen; tidak ikut menjalankan' },
  eksternal: { name: 'Penjamin eksternal', roles: ['auditor'], note: 'Akuntan publik atau pemeriksa dari dinas koperasi' },
};

export const AUTHORITY_MATRIX = {
  tempo_standar: {
    name: 'Tempo standar untuk pelanggan lama, dalam batas yang ditetapkan pengurus',
    propose: ['petugas_penjualan'], decide: ['manajer_unit'], record: ['petugas_admin'], oversee: ['bendahara'],
    oversight: 'Rekap mingguan',
  },
  tempo_baru: {
    name: 'Tempo untuk pelanggan baru',
    propose: ['manajer_unit', 'petugas_penjualan'], decide: ['pengurus_usaha'], record: ['petugas_admin'], oversee: ['pengawas'],
    oversight: 'Sampel bulanan',
  },
  tempo_di_atas_batas: {
    name: 'Tempo di atas batas atau perpanjangan tempo',
    propose: ['manajer_unit'], decide: ['ketua_pengurus'], decideBody: 'Rapat pengurus', record: ['bendahara'], oversee: ['pengawas'],
    requiresMinutes: true,
  },
  perubahan_kebijakan: {
    name: 'Perubahan kebijakan dan batas tempo',
    propose: ['ketua_pengurus', 'pengurus_usaha'], decide: ['ketua_pengurus'], decideBody: 'Rapat Anggota', record: ['bendahara'], oversee: ['pengawas'],
    requiresMinutes: true,
  },
  penghapusan: {
    name: 'Penghapusan piutang tak tertagih',
    propose: ['bendahara'], decide: ['ketua_pengurus'], decideBody: 'Rapat Anggota', record: ['bendahara'], oversee: ['pengawas'],
    requiresMinutes: true,
  },
};

/**
 * Pemisahan fungsi: yang mengusulkan tidak memutuskan; yang memutuskan tidak mencatat/mengawasi.
 * @returns {{ok:boolean, reason?:string}}
 */
export function checkSegregation(request, step, actor) {
  const rule = AUTHORITY_MATRIX[request.kind];
  if (!rule) return { ok: false, reason: `Jenis keputusan tidak dikenal: ${request.kind}` };
  const allowed = rule[step];
  if (!allowed.includes(actor.role)) {
    return { ok: false, reason: `Peran ${ROLES[actor.role] || actor.role} tidak berwenang untuk langkah "${step}" pada ${rule.name}.` };
  }
  const prior = [request.proposedBy, request.decidedBy, request.recordedBy].filter(Boolean);
  // Penghapusan: bendahara mengusulkan & mencatat (sesuai Tabel III.2) — dikecualikan hanya untuk pasangan itu.
  const exempt = request.kind === 'penghapusan' && step === 'record' && request.proposedBy === actor.uid && request.decidedBy !== actor.uid;
  if (!exempt && prior.includes(actor.uid)) {
    return { ok: false, reason: 'Pemisahan fungsi: orang yang sama tidak boleh memegang dua peran pada satu keputusan.' };
  }
  if (step === 'decide' && rule.requiresMinutes && !request.minutesRef && !actor.minutesRef) {
    return { ok: false, reason: `Keputusan ${rule.decideBody} wajib mencantumkan nomor notulen.` };
  }
  return { ok: true };
}

/**
 * Klasifikasi permintaan tempo & pemeriksaan syarat (keputusan bersyarat, batas konsentrasi, zona merah).
 * @param {{debtor:object, amount:number, tempoDays:number, isExtension?:boolean, historyChecked?:boolean,
 *          currentExposure:number, portfolioZone?:string, partialPaymentFirst?:number}} p
 */
export function classifyTempo(p, L = DEFAULT_LIMITS) {
  const { debtor, amount, tempoDays, isExtension, currentExposure = 0, portfolioZone = 'H' } = p;
  const limit = concentrationLimit(debtor, L);
  const after = currentExposure + (isExtension ? 0 : amount);
  const issues = [];
  const conditions = [];
  let kind = debtor.segment === 'lama' ? 'tempo_standar' : 'tempo_baru';

  if (isExtension) {
    kind = 'tempo_di_atas_batas';
    conditions.push('Perpanjangan: sebagian piutang lama dibayar lebih dulu');
    if (!(p.partialPaymentFirst > 0)) issues.push('Perpanjangan tempo mensyaratkan pembayaran sebagian piutang lama lebih dulu.');
  }
  if (after > limit) {
    kind = 'tempo_di_atas_batas';
    issues.push(`Eksposur setelah tempo Rp${after.toLocaleString('id-ID')} melewati batas konsentrasi Rp${limit.toLocaleString('id-ID')}.`);
  }
  if (tempoDays > L.maxTempoDays) {
    kind = 'tempo_di_atas_batas';
    issues.push(`Jangka tempo ${tempoDays} hari melewati batas ${L.maxTempoDays} hari.`);
  }
  if (debtor.segment !== 'lama') {
    conditions.push(`Warung baru: nilai ≤ Rp${(L.concentrationNew / 1e6).toLocaleString('id-ID')} juta dan sudah ${L.newDebtorMinCashPurchases}× membeli tunai`);
    if ((debtor.cashPurchases || 0) < L.newDebtorMinCashPurchases) {
      issues.push(`Warung baru baru ${debtor.cashPurchases || 0}× membeli tunai (syarat ${L.newDebtorMinCashPurchases}×).`);
    }
  }
  if (!p.historyChecked) issues.push('Riwayat bayar belum diperiksa (KRI mendahului).');
  if (debtor.blocked) issues.push('Debitur sedang diblokir dari tempo baru.');
  if (portfolioZone === 'M' && !isExtension) {
    kind = 'tempo_di_atas_batas';
    issues.push('Portofolio berada di zona MERAH: tempo baru dihentikan kecuali diputuskan rapat pengurus.');
  }
  return { kind, limit, exposureAfter: after, issues, conditions, withinPolicy: issues.length === 0 };
}
