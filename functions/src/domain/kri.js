/**
 * Indikator Risiko Utama (IRU/KRI) dengan batas aman, batas peringatan, dan batas atas.
 * Sumber: Tabel IX.3, IX.6; jadwal pelaporan Tabel IX.7; opsi perlakuan Tabel IX.1.
 */

/**
 * @param {{direction:'up'|'down', safe:number, warning:number}} kri
 *   direction 'up'  : nilai makin besar makin buruk. aman ≤ safe, peringatan ≤ warning, atas > warning.
 *   direction 'down': nilai makin kecil makin buruk. aman ≥ safe, peringatan ≥ warning, atas < warning.
 */
export function kriZone(kri, value) {
  if (value == null || Number.isNaN(value)) return null;
  if (kri.direction === 'down') {
    if (value >= kri.safe) return 'H';
    if (value >= kri.warning) return 'K';
    return 'M';
  }
  if (value <= kri.safe) return 'H';
  if (value <= kri.warning) return 'K';
  return 'M';
}

export const TREATMENT_OPTIONS = [
  { id: 'menghindari', name: 'Menghindari risiko', mrpkn: 'Menghindari risiko' },
  { id: 'mengurangi_kemungkinan', name: 'Mengurangi kemungkinan', mrpkn: 'Mengurangi kemungkinan terjadinya risiko' },
  { id: 'mengurangi_dampak', name: 'Mengurangi dampak', mrpkn: 'Mengurangi dampak risiko' },
  { id: 'membagi', name: 'Membagi/mengalihkan risiko', mrpkn: 'Mentransfer risiko (asuransi, kontrak)' },
  { id: 'menerima', name: 'Menerima/menahan risiko secara sadar', mrpkn: 'Menerima risiko' },
  { id: 'mengeksploitasi', name: 'Mengeksploitasi peluang', mrpkn: 'Risiko positif' },
];

export const REPORTING_SCHEDULE = [
  { activity: 'Mengukur indikator dan kemajuan perlakuan', who: 'Pemilik risiko', when: 'Mingguan', to: 'Bendahara sebagai perekap', form: 'Lembar indikator satu halaman' },
  { activity: 'Melaporkan risiko tinggi dan indikator merah', who: 'Pemilik risiko melalui bendahara', when: 'Bulanan, dan segera bila batas peringatan terlampaui', to: 'Pengurus dan pengawas', form: 'Laporan risiko bulanan' },
  { activity: 'Melaporkan risiko sedang dan kemajuan perlakuan', who: 'Pemilik risiko', when: 'Bulanan', to: 'Pengurus', form: 'Laporan risiko bulanan' },
  { activity: 'Melaporkan risiko rendah', who: 'Pemilik risiko', when: 'Triwulanan', to: 'Pengurus', form: 'Ringkasan triwulanan' },
  { activity: 'Menguji ulang pengendalian utama', who: 'Pemilik risiko, diperiksa pengawas', when: 'Triwulanan', to: 'Pengurus dan pengawas', form: 'Lembar hasil uji' },
  { activity: 'Meninjau ulang register, kriteria, dan konteks', who: 'Pengurus bersama pengawas', when: 'Paling sedikit setiap semester', to: 'Rapat Anggota', form: 'Register mutakhir dan catatan perubahan' },
  { activity: 'Melaporkan kepada pihak luar', who: 'Pengurus', when: 'Sesuai perjanjian atau ketentuan', to: 'Bank, dinas pembina, pemerintah kota (pemilik aset program)', form: 'Laporan berkala dan tahunan' },
];

/** Anatomi catatan temuan pengawasan (Tabel V.4). */
export const FINDING_FIELDS = [
  { id: 'kondisi', name: 'Kondisi', q: 'Apa yang ditemukan?' },
  { id: 'kriteria', name: 'Kriteria', q: 'Apa yang seharusnya terjadi?' },
  { id: 'sebab', name: 'Sebab', q: 'Mengapa berbeda? (tulis sebagai kelemahan sistem, bukan orang)' },
  { id: 'akibat', name: 'Akibat', q: 'Apa dampaknya?' },
  { id: 'rekomendasi', name: 'Rekomendasi', q: 'Apa yang sebaiknya dilakukan?' },
];

export const FINDING_STATUS = ['belum_ditindaklanjuti', 'sedang_berjalan', 'selesai'];

/** Temuan yang statusnya tidak berubah selama dua kali laporan → eskalasi ke meja pengambil keputusan. */
export function staleFinding(f) {
  return f.status !== 'selesai' && (f.unchangedReports || 0) >= 2;
}
