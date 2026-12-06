export const rp = (n) => (n == null ? '-' : `Rp${Math.round(n).toLocaleString('id-ID')}`);
export const juta = (n, d = 1) => (n == null ? '-' : `Rp${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })} jt`);
export const pct = (v, d = 1) => (v == null ? '-' : `${(v * 100).toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })}%`);
export const times = (v) => (v == null ? '-' : `${v.toLocaleString('id-ID', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}×`);
const toD = (v) => (v?.toDate ? v.toDate() : new Date(v));
export const tgl = (v) => (v ? toD(v).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');
export const tglJam = (v) => (v ? toD(v).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');

/** Warna status (reserved, selalu dipasangkan ikon + label). */
export const ZONE = {
  H: { label: 'Hijau', icon: '●', color: '#0aac23', bg: '#e7f7ea', ink: '#006c10' },
  K: { label: 'Kuning', icon: '▲', color: '#fbb315', bg: '#fff5dc', ink: '#7a5200' },
  M: { label: 'Merah', icon: '■', color: '#dc3c3d', bg: '#fde8e8', ink: '#a11d1e' },
};
export const LEVEL = {
  Rendah: { color: '#0aac23', bg: '#e7f7ea', ink: '#006c10' },
  Sedang: { color: '#fbb315', bg: '#fff5dc', ink: '#7a5200' },
  Tinggi: { color: '#dc3c3d', bg: '#fde8e8', ink: '#a11d1e' },
};
export const BAND = {
  rendah: { label: 'Rendah', ...LEVEL.Rendah },
  sedang: { label: 'Sedang', color: '#f18a59', bg: '#fdeee5', ink: '#8a3a12' },
  tinggi: { label: 'Tinggi', ...LEVEL.Tinggi },
  sangat_tinggi: { label: 'Sangat tinggi', color: '#8f1d1e', bg: '#f9d6d6', ink: '#6b0f10' },
};
/** Palet kategorikal tervalidasi (urutan tetap). */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const ROLE_LABEL = {
  admin: 'Administrator TI', ketua_pengurus: 'Ketua pengurus', pengurus_usaha: 'Pengurus bidang usaha', bendahara: 'Bendahara',
  manajer_unit: 'Manajer unit distribusi', petugas_penjualan: 'Petugas penjualan', petugas_admin: 'Petugas administrasi',
  pengawas: 'Pengawas', auditor: 'Auditor eksternal',
};
