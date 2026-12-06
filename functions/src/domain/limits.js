/**
 * Batas risiko piutang & kas KKMP: kapasitas, selera, toleransi, KRI, dan eskalasi.
 * Sumber: Tabel IV.2 (kapasitas), IV.4 (anatomi batas), IV.5 (kalibrasi),
 *         IV.6 (KRI mendahului/tertinggal), IV.7 (matriks eskalasi), Bab IV.E.2 (keputusan bersyarat).
 * Semua nilai uang dalam Rupiah (bilangan bulat).
 */

export const JUTA = 1_000_000;

export const DEFAULT_LIMITS = {
  appetite: 100 * JUTA, // selera piutang beredar (hijau sampai)
  tolerance: 115 * JUTA, // toleransi (merah di atas)
  concentrationNew: 5 * JUTA, // per warung baru
  concentrationOld: 10 * JUTA, // per warung lama
  maxTempoDays: 14,
  overdueDaysThreshold: 14, // "lewat jatuh tempo lebih dari 14 hari"
  overdueGreenBelow: 0.05,
  overdueRedAbove: 0.10,
  cashGreenAtLeast: 1.0,
  cashRedBelow: 0.7,
  yellowMaxConsecutiveWeeks: 2,
  newDebtorMinCashPurchases: 3,
  yellowDeadlineDays: 7,
  redDeadlineDays: 3,
};

/**
 * Tabel IV.2 — kapasitas risiko piutang.
 * @param {{cash:number, monthlyOpex:number, monthlyInstallment:number, unusedFacility:number,
 *          equity:number, simpananPokok:number}} i
 */
export function computeCapacity(i, limits = DEFAULT_LIMITS) {
  const minimumCash = (i.monthlyOpex || 0) + (i.monthlyInstallment || 0);
  const usableCash = (i.cash || 0) - minimumCash;
  const liquidityCapacity = usableCash + (i.unusedFacility || 0);
  const capitalCapacity = (i.equity || 0) - (i.simpananPokok || 0);
  const bindingCapacity = Math.min(liquidityCapacity, capitalCapacity);
  const checks = [
    {
      id: 'appetite_vs_liquidity',
      ok: limits.appetite <= liquidityCapacity,
      text: `Selera ${fmt(limits.appetite)} ${limits.appetite <= liquidityCapacity ? '≤' : '>'} kapasitas likuiditas ${fmt(liquidityCapacity)}`,
    },
    {
      id: 'tolerance_vs_liquidity',
      ok: limits.tolerance < liquidityCapacity,
      text: `Toleransi ${fmt(limits.tolerance)} ${limits.tolerance < liquidityCapacity ? '<' : '≥'} kapasitas likuiditas ${fmt(liquidityCapacity)}`,
    },
    {
      id: 'appetite_vs_capital',
      ok: limits.appetite <= capitalCapacity,
      text: `Seandainya seluruh piutang macet (${fmt(limits.appetite)}), modal ${limits.appetite <= capitalCapacity ? 'masih' : 'TIDAK'} mampu menyerap (kapasitas modal ${fmt(capitalCapacity)})`,
    },
  ];
  return {
    minimumCash, usableCash, liquidityCapacity, capitalCapacity, bindingCapacity,
    appetiteShare: liquidityCapacity > 0 ? limits.appetite / liquidityCapacity : null,
    buffer: liquidityCapacity - limits.tolerance,
    checks, healthy: checks.every((c) => c.ok),
  };
}

const fmt = (n) => `Rp${(n / JUTA).toLocaleString('id-ID', { maximumFractionDigits: 1 })} juta`;
export const formatJuta = fmt;

/** Zona satu indikator: 'H' (hijau) | 'K' (kuning) | 'M' (merah). */
export function zoneOutstanding(v, L = DEFAULT_LIMITS) {
  if (v > L.tolerance) return 'M';
  if (v > L.appetite) return 'K';
  return 'H';
}
export function zoneOverdue(ratio, L = DEFAULT_LIMITS) {
  if (ratio > L.overdueRedAbove) return 'M';
  if (ratio >= L.overdueGreenBelow) return 'K';
  return 'H';
}
export function zoneCash(ratio, L = DEFAULT_LIMITS) {
  if (ratio < L.cashRedBelow) return 'M';
  if (ratio < L.cashGreenAtLeast) return 'K';
  return 'H';
}

export const INDICATORS = [
  {
    id: 'outstanding', name: 'Piutang beredar', unit: 'Rp', kind: 'tertinggal',
    numerator: 'Total piutang yang belum dibayar', denominator: 'Tidak ada (nominal)', period: 'Setiap akhir minggu',
  },
  {
    id: 'overdueRatio', name: 'Rasio piutang lewat jatuh tempo > 14 hari', unit: '%', kind: 'tertinggal',
    numerator: 'Piutang lewat jatuh tempo lebih dari 14 hari', denominator: 'Total piutang beredar', period: 'Setiap akhir minggu',
  },
  {
    id: 'cashCoverage', name: 'Rasio cakupan kas', unit: 'x', kind: 'tertinggal',
    numerator: 'Kas dan setara kas', denominator: 'Pembelian stok dua minggu + angsuran bulan berjalan', period: 'Setiap akhir minggu',
  },
  {
    id: 'tempoNoHistory', name: 'Tempo baru tanpa pemeriksaan riwayat bayar', unit: 'n', kind: 'mendahului',
    numerator: 'Jumlah tempo baru tanpa pemeriksaan riwayat bayar', denominator: '-', period: 'Harian / mingguan',
  },
];

/**
 * Hitung tiga batas mingguan (format Tabel VI.2).
 * @param {{outstanding:number, overdue14:number, cash:number, stockPurchases2w:number, installmentMonth:number}} m
 */
export function evaluateLimits(m, L = DEFAULT_LIMITS) {
  const overdueRatio = m.outstanding > 0 ? m.overdue14 / m.outstanding : 0;
  const need = (m.stockPurchases2w || 0) + (m.installmentMonth || 0);
  const cashCoverage = need > 0 ? m.cash / need : Infinity;
  return {
    outstanding: m.outstanding,
    overdueRatio,
    cashCoverage,
    zones: {
      outstanding: zoneOutstanding(m.outstanding, L),
      overdueRatio: zoneOverdue(overdueRatio, L),
      cashCoverage: zoneCash(cashCoverage, L),
    },
  };
}

/**
 * Durasi toleransi: kuning paling lama dua minggu berturut-turut; minggu ketiga diperlakukan merah.
 * @param {Array<{zones:Record<string,string>}>} history urut lama → baru, termasuk minggu ini
 * @returns {Record<string,{raw:string, effective:string, consecutiveYellow:number, durationBreach:boolean}>}
 */
export function effectiveZones(history, L = DEFAULT_LIMITS) {
  const out = {};
  const current = history[history.length - 1];
  for (const key of Object.keys(current.zones)) {
    let n = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].zones[key] === 'K') n++;
      else break;
    }
    const raw = current.zones[key];
    const durationBreach = raw === 'K' && n > L.yellowMaxConsecutiveWeeks;
    out[key] = { raw, effective: durationBreach ? 'M' : raw, consecutiveYellow: n, durationBreach };
  }
  return out;
}

export const worstZone = (zones) => (zones.includes('M') ? 'M' : zones.includes('K') ? 'K' : 'H');

/** Tabel IV.7 — matriks eskalasi. */
export const ESCALATION_MATRIX = {
  H: {
    notify: ['manajer_unit'], deadlineDays: null, label: 'Hijau',
    action: 'Pemantauan rutin (laporan mingguan)', closeWhen: 'Tidak berlaku',
  },
  K: {
    notify: ['pengurus_usaha'], cc: ['pengawas'], deadlineDays: 7, label: 'Kuning',
    action: 'Rencana perbaikan tertulis, misalnya penagihan intensif',
    closeWhen: 'Indikator hijau dua minggu berturut-turut',
  },
  M: {
    notify: ['ketua_pengurus', 'pengurus_usaha', 'bendahara'], cc: ['pengawas'], deadlineDays: 3, label: 'Merah',
    action: 'Tempo baru dihentikan; rencana pemulihan kas; rapat pengurus',
    closeWhen: 'Indikator kembali kuning dan rapat pengurus menyatakannya',
  },
  PERUBAHAN: {
    notify: ['rapat_anggota'], deadlineDays: null, label: 'Perubahan batas',
    action: 'Usulan perubahan dengan perhitungan kapasitas baru', closeWhen: 'Batas baru disahkan Rapat Anggota',
  },
};

/** Membuat entri buku eskalasi untuk indikator yang berzona K/M. */
export function buildEscalation({ indicator, zone, value, weekId, now = new Date(), durationBreach = false }) {
  const rule = ESCALATION_MATRIX[zone];
  if (!rule || zone === 'H') return null;
  const due = new Date(now.getTime() + rule.deadlineDays * 86400000);
  return {
    indicator, zone, value, weekId,
    notify: rule.notify, cc: rule.cc || [],
    requiredAction: rule.action, closeWhen: rule.closeWhen,
    deadline: due.toISOString(),
    durationBreach,
    status: 'terbuka',
    createdAt: now.toISOString(),
  };
}

/** Penilaian keterlambatan tindakan eskalasi (dipakai pengawas — Ekshibit 4). */
export function escalationLag(esc, now = new Date()) {
  const created = new Date(esc.createdAt);
  const firstAction = esc.firstActionAt ? new Date(esc.firstActionAt) : null;
  const lagDays = Math.round(((firstAction || now) - created) / 86400000);
  const overdue = !firstAction && now > new Date(esc.deadline);
  const late = firstAction ? firstAction > new Date(esc.deadline) : overdue;
  return { lagDays, overdue, late };
}
