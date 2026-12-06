/**
 * Kriteria risiko KKMP Sadar Sejahtera.
 * Sumber: Buku Ajar Manajemen Risiko Sektor Publik (PKN STAN, 2026)
 *  - Tabel VII.10  Area dampak & urutan prioritas
 *  - Tabel VII.11  Kriteria dampak lima tingkat
 *  - Tabel VII.12  Kriteria kemungkinan lima tingkat
 *  - Tabel VII.13  Matriks risiko K × D
 *  - Tabel VII.14  Kriteria penerimaan, tindakan, dan pelaporan (+ aturan pengaman)
 *  - Tabel VII.7   Urutan kategori risiko (KMK 105/KMK.01/2022) sebagai penentu prioritas
 */

export const IMPACT_AREAS = [
  {
    id: 'aset_dana_publik', order: 1, name: 'Aset dan dana publik', safeguard: true,
    basis: 'Inpres 9/2025; PMK 15/2026; dana transfer daerah',
    levels: ['Kerusakan ringan, tercatat', 'Di bawah Rp5 juta; dokumen aset tidak lengkap',
      'Rp5–25 juta; aset dipakai di luar peruntukan', 'Rp25–100 juta; temuan pemeriksaan',
      'Di atas Rp100 juta; dukungan program dihentikan'],
  },
  {
    id: 'keuangan', order: 2, name: 'Keuangan koperasi dan modal anggota', safeguard: false,
    basis: 'UU 25/1992; AD/ART; kapasitas risiko Bab IV',
    levels: ['Di bawah Rp5 juta', 'Rp5–20 juta', 'Rp20–50 juta', 'Rp50–100 juta', 'Di atas Rp100 juta (lewat selera)'],
  },
  {
    id: 'layanan', order: 3, name: 'Layanan kepada anggota', safeguard: false,
    basis: 'Sasaran unit distribusi',
    levels: ['Tidak terganggu', 'Terhenti paling lama 1 hari', 'Terhenti 2–3 hari', 'Terhenti 4–7 hari', 'Terhenti lebih dari 7 hari'],
  },
  {
    id: 'kepatuhan', order: 4, name: 'Kepatuhan dan sanksi', safeguard: true,
    basis: 'UU 25/1992; AD/ART; Permenkop UKM 8/2023',
    levels: ['Kekeliruan dikoreksi sendiri', 'Catatan pengawas koperasi',
      'Teguran tertulis pembina; laporan wajib terlambat', 'Temuan pemeriksaan; sanksi administratif',
      'Pembekuan usaha; proses hukum'],
  },
  {
    id: 'keselamatan', order: 5, name: 'Keselamatan orang dan barang', safeguard: true,
    basis: 'Kewajiban keselamatan kerja dan uji berkala kendaraan',
    levels: ['Hampir celaka', 'Cedera ringan', 'Perlu perawatan; pangan ditarik', 'Cedera berat; keracunan', 'Cacat tetap; kematian'],
  },
  {
    id: 'reputasi', order: 6, name: 'Reputasi dan kepercayaan', safeguard: false,
    basis: 'KMK 105 (area reputasi)',
    levels: ['Paling banyak 3 keluhan sebulan', '4–10 keluhan sebulan', 'Lebih dari 10 keluhan; ramai di grup warga',
      'Berita media lokal; anggota mulai keluar', 'Berita nasional; anggota keluar massal'],
  },
  {
    id: 'kinerja', order: 7, name: 'Kinerja koperasi', safeguard: false,
    basis: 'Sasaran Rapat Anggota; aspek kesehatan koperasi',
    levels: ['Deviasi sasaran paling banyak 5%', 'Deviasi 5–10%', 'Deviasi 10–20%', 'Deviasi 20–30%', 'Deviasi lebih dari 30%'],
  },
];

export const IMPACT_LEVEL_NAMES = ['Tidak signifikan', 'Minor', 'Moderat', 'Signifikan', 'Sangat signifikan'];

export const LIKELIHOOD_LEVELS = [
  { level: 1, name: 'Sangat jarang', frequency: 'Terjadi kurang dari sekali dalam setahun', rare: 'Belum pernah terjadi di koperasi sejenis di kota ini dalam lima tahun' },
  { level: 2, name: 'Jarang', frequency: 'Terjadi sekali dalam 6 sampai 12 bulan', rare: 'Pernah terjadi di koperasi sejenis dalam lima tahun terakhir' },
  { level: 3, name: 'Mungkin', frequency: 'Terjadi sekali dalam 3 sampai 6 bulan', rare: 'Pernah terjadi di koperasi sejenis dalam tiga tahun terakhir' },
  { level: 4, name: 'Sering', frequency: 'Terjadi sekali dalam 1 sampai 3 bulan', rare: 'Pernah terjadi di koperasi ini dalam dua tahun terakhir' },
  { level: 5, name: 'Hampir pasti', frequency: 'Terjadi lebih dari sekali dalam sebulan', rare: 'Pernah terjadi di koperasi ini dalam dua belas bulan terakhir' },
];

/** Kategori risiko — urutan KMK 105/KMK.01/2022 ditambah kategori Permenkop UKM 12/2023. */
export const RISK_CATEGORIES = [
  { id: 'kebijakan', name: 'Risiko kebijakan', order: 1 },
  { id: 'reputasi', name: 'Risiko reputasi', order: 2 },
  { id: 'fraud', name: 'Risiko fraud', order: 3 },
  { id: 'legal', name: 'Risiko legal/hukum', order: 4 },
  { id: 'kepatuhan', name: 'Risiko kepatuhan', order: 5 },
  { id: 'operasional', name: 'Risiko operasional', order: 6 },
  { id: 'keuangan', name: 'Risiko keuangan (kredit/piutang & likuiditas)', order: 7 },
  { id: 'spbe', name: 'Risiko SPBE/teknologi', order: 8 },
];

export const ACCEPTANCE = {
  Tinggi: {
    range: [15, 25], color: 'red',
    action: 'Tidak dapat diterima. Perlakuan wajib dengan tenggat yang jelas dan indikator risiko utama.',
    reporting: 'Pengurus dan pengawas setiap bulan, dan segera ketika indikator melampaui batas peringatan',
    reportTo: ['pengurus', 'pengawas'], frequency: 'bulanan',
  },
  Sedang: {
    range: [8, 14], color: 'amber',
    action: 'Ditangani pemilik risiko dengan rencana perlakuan dan indikator risiko utama; dipantau setiap bulan.',
    reporting: 'Pengurus setiap bulan',
    reportTo: ['pengurus'], frequency: 'bulanan',
  },
  Rendah: {
    range: [1, 7], color: 'green',
    action: 'Dapat diterima dengan pemantauan rutin oleh pemilik risiko.',
    reporting: 'Pengurus setiap triwulan',
    reportTo: ['pengurus'], frequency: 'triwulanan',
  },
};

const clampLevel = (n) => Math.min(5, Math.max(1, Math.round(Number(n) || 1)));

/** Tabel VII.13: skor = K × D, tingkat Rendah (1–7) / Sedang (8–14) / Tinggi (15–25). */
export function levelFromScore(score) {
  if (score >= 15) return 'Tinggi';
  if (score >= 8) return 'Sedang';
  return 'Rendah';
}

const LEVEL_RANK = { Rendah: 1, Sedang: 2, Tinggi: 3 };
export const levelRank = (l) => LEVEL_RANK[l] || 0;

/**
 * Menilai satu pasangan K × D dengan aturan pengaman Tabel VII.14:
 * dampak tingkat 5 pada area aset & dana publik, kepatuhan, atau keselamatan
 * diperlakukan paling rendah sebagai Sedang dan dilaporkan ke pengawas, berapa pun skornya.
 * @param {{likelihood:number, impact:number, impactArea?:string}} p
 */
export function assess({ likelihood, impact, impactArea }) {
  const k = clampLevel(likelihood);
  const d = clampLevel(impact);
  const score = k * d;
  let level = levelFromScore(score);
  const area = IMPACT_AREAS.find((a) => a.id === impactArea);
  const safeguardApplied = d === 5 && !!area?.safeguard && levelRank(level) < levelRank('Sedang');
  if (safeguardApplied) level = 'Sedang';
  const reportToSupervisor = level === 'Tinggi' || (d === 5 && !!area?.safeguard);
  return {
    likelihood: k, impact: d, score, level, safeguardApplied, reportToSupervisor,
    acceptable: level === 'Rendah',
    mustTreat: level !== 'Rendah',
    kriRequired: level !== 'Rendah',
    acceptance: ACCEPTANCE[level],
  };
}

/** Matriks penuh untuk tampilan heat map (baris K=5..1, kolom D=1..5). */
export function matrix() {
  const rows = [];
  for (let k = 5; k >= 1; k--) {
    const cols = [];
    for (let d = 1; d <= 5; d++) {
      const score = k * d;
      cols.push({ k, d, score, level: levelFromScore(score), safeguardCell: k === 1 && d === 5 });
    }
    rows.push(cols);
  }
  return rows;
}

/**
 * Urutan prioritas berlapis (Bab VII.C.7 & VII.D.6):
 * tingkat → skor → tingkat dampak → tingkat kemungkinan → urutan area dampak → urutan kategori →
 * pertimbangan pengurus (override dengan alasan tertulis).
 */
export function comparePriority(a, b) {
  if (a.priorityOverride != null || b.priorityOverride != null) {
    const ao = a.priorityOverride ?? Infinity;
    const bo = b.priorityOverride ?? Infinity;
    if (ao !== bo) return ao - bo;
  }
  const ra = a.residual || a.inherent;
  const rb = b.residual || b.inherent;
  const keys = [
    [levelRank(rb.level), levelRank(ra.level)],
    [rb.score, ra.score],
    [rb.impact, ra.impact],
    [rb.likelihood, ra.likelihood],
    [areaOrder(a.impactArea), areaOrder(b.impactArea)],
    [categoryOrder(a.category), categoryOrder(b.category)],
  ];
  for (const [x, y] of keys) if (x !== y) return x - y;
  return 0;
}

const areaOrder = (id) => IMPACT_AREAS.find((a) => a.id === id)?.order ?? 99;
const categoryOrder = (id) => RISK_CATEGORIES.find((c) => c.id === id)?.order ?? 99;

export function prioritize(risks) {
  return [...risks].sort(comparePriority).map((r, i) => ({ ...r, priority: i + 1 }));
}
