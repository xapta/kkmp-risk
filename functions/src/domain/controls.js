/**
 * Analisis pengendalian & risiko residual.
 * Sumber: Tabel VIII.6 (jenis pengendalian), VIII.7 (skala efektivitas), VIII.9 (status bukti).
 */
import { assess } from './criteria.js';

export const CONTROL_TYPES = {
  preventif: { name: 'Preventif', targets: 'likelihood', desc: 'Bekerja sebelum peristiwa; menurunkan kemungkinan' },
  detektif: { name: 'Detektif', targets: 'impact', desc: 'Menemukan peristiwa lebih dini; membatasi dampak' },
  korektif: { name: 'Korektif', targets: 'impact', desc: 'Bekerja setelah peristiwa ditemukan; membatasi dampak' },
  bukan: { name: 'Bukan pengendalian', targets: null, desc: 'Kepercayaan, niat baik, SOP yang tidak dijalankan — tidak menurunkan skor' },
};

export const EFFECTIVENESS = [
  { level: 1, name: 'Tidak efektif', sample: '< 25% sampel berjejak', reduction: 0 },
  { level: 2, name: 'Kurang efektif', sample: '25% – < 50% sampel', reduction: 0 },
  { level: 3, name: 'Cukup efektif', sample: '50% – < 80% sampel', reduction: 1 },
  { level: 4, name: 'Efektif', sample: '80% – < 95% sampel; penyimpangan ditindaklanjuti', reduction: 2 },
  { level: 5, name: 'Sangat efektif', sample: '≥ 95% sampel; diuji pihak independen', reduction: 3 },
];

export const EVIDENCE = {
  F: { name: 'Fakta', canReduce: true, note: 'Diperoleh langsung dari dokumen, catatan, atau pengamatan' },
  P: { name: 'Perhitungan', canReduce: true, note: 'Boleh, bila cara hitungnya ditulis' },
  I: { name: 'Interpretasi', canReduce: 'conditional', note: 'Hanya dengan alasan tertulis dan didukung fakta' },
  A: { name: 'Asumsi', canReduce: false, note: 'Tidak boleh; tandai dan jadwalkan pengujian' },
};

/** Tingkat efektivitas dari persentase sampel berjejak (Tabel VIII.7). */
export function effectivenessFromSample(pct, independentlyTested = false) {
  if (pct >= 95 && independentlyTested) return 5;
  if (pct >= 80) return 4;
  if (pct >= 50) return 3;
  if (pct >= 25) return 2;
  return 1;
}

/** Apakah pengendalian ini sah dipakai menurunkan skor? */
export function controlCounts(c) {
  if (!c || !CONTROL_TYPES[c.type]?.targets) return false;
  if ((c.effectiveness || 1) < 3) return false;
  const ev = EVIDENCE[c.evidence];
  if (!ev) return false;
  if (ev.canReduce === true) return true;
  if (ev.canReduce === 'conditional') return !!(c.evidenceReason && c.evidenceReason.trim().length > 0);
  return false;
}

/**
 * Penurunan pada unsur yang disasar: dari pengendalian terkuat,
 * ditambah paling banyak satu tingkat bila yang lain benar-benar melengkapinya.
 */
function reductionFor(controls, target) {
  const eligible = controls
    .filter((c) => controlCounts(c) && CONTROL_TYPES[c.type].targets === target)
    .map((c) => EFFECTIVENESS[(c.effectiveness || 1) - 1].reduction)
    .sort((a, b) => b - a);
  if (!eligible.length) return 0;
  return eligible[0] + (eligible.length > 1 && eligible[1] > 0 ? 1 : 0);
}

/**
 * Risiko residual dari inheren + pengendalian.
 * @param {{likelihood:number, impact:number}} inherent
 * @param {Array<{type:string, effectiveness:number, evidence:string, evidenceReason?:string}>} controls
 * @param {string} impactArea
 */
export function residualFrom(inherent, controls = [], impactArea) {
  const inh = assess({ ...inherent, impactArea });
  const k = Math.max(1, inh.likelihood - reductionFor(controls, 'likelihood'));
  const d = Math.max(1, inh.impact - reductionFor(controls, 'impact'));
  const res = assess({ likelihood: k, impact: d, impactArea });
  const warnings = [];
  for (const c of controls) {
    if (c.evidence === 'A') warnings.push(`Pengendalian "${c.description || c.type}" berstatus Asumsi: jadwalkan pengujian.`);
    if (c.evidence === 'I' && !c.evidenceReason) warnings.push(`Pengendalian "${c.description || c.type}" berstatus Interpretasi tanpa alasan tertulis.`);
    if ((c.effectiveness || 1) <= 2 && c.type !== 'bukan') warnings.push(`Pengendalian "${c.description || c.type}" kurang efektif: perlu diperbaiki.`);
  }
  return { inherent: inh, residual: res, moved: inh.score !== res.score, warnings };
}
