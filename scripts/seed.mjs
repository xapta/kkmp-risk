/**
 * Data contoh (rekaan) KKMP Sadar Sejahtera dari buku ajar — untuk Firebase Emulator.
 *   1) npm run emulators      (terminal 1)
 *   2) npm run seed           (terminal 2)
 * Angka mengikuti Tabel IV.2, VI.2, VI.3, VI.5, V.4, VII.9, VIII.11–13, IX.5–6 (dipetakan ke tanggal hari ini).
 * JANGAN jalankan terhadap proyek produksi.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { encryptJSON, maskName, maskNik, maskPhone } from '../functions/src/lib/crypto.js';
import { residualFrom } from '../functions/src/domain/index.js';

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-kkmp';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Seed hanya untuk emulator');

// Kunci enkripsi lokal (dibaca emulator Functions dari functions/.secret.local)
const secretFile = new URL('../functions/.secret.local', import.meta.url);
let PII_KEY;
if (existsSync(secretFile)) PII_KEY = readFileSync(secretFile, 'utf8').match(/PII_KEY=(.+)/)[1].trim();
else { PII_KEY = randomBytes(32).toString('base64'); writeFileSync(secretFile, `PII_KEY=${PII_KEY}\nWA_GATEWAY_TOKEN=-\n`); console.log('functions/.secret.local dibuat — mulai ulang emulator bila sudah berjalan.'); }

initializeApp({ projectId: PROJECT });
const db = getFirestore();
const auth = getAuth();
const J = 1e6;
const now = new Date();
const day = (n) => new Date(now.getTime() + n * 86400000).toISOString();

const USERS = [
  ['admin@kkmp.test', 'Admin TI', 'admin'],
  ['ketua@kkmp.test', 'Ketua Pengurus (demo)', 'ketua_pengurus'],
  ['usaha@kkmp.test', 'Pengurus Bidang Usaha (demo)', 'pengurus_usaha'],
  ['bendahara@kkmp.test', 'Bendahara (demo)', 'bendahara'],
  ['manajer@kkmp.test', 'Manajer Unit Distribusi (demo)', 'manajer_unit'],
  ['penjualan@kkmp.test', 'Petugas Penjualan (demo)', 'petugas_penjualan'],
  ['adm@kkmp.test', 'Petugas Administrasi (demo)', 'petugas_admin'],
  ['pengawas@kkmp.test', 'Pengawas (demo)', 'pengawas'],
  ['auditor@kkmp.test', 'Auditor Dinas (demo)', 'auditor'],
];

async function users() {
  const ids = {};
  for (const [email, name, role] of USERS) {
    let u;
    try { u = await auth.getUserByEmail(email); } catch { u = await auth.createUser({ email, password: 'kkmp12345', displayName: name, emailVerified: true }); }
    await auth.setCustomUserClaims(u.uid, { role });
    await db.doc(`users/${u.uid}`).set({ email, name, role, active: true });
    ids[role] = u.uid;
  }
  return ids;
}

const W = [
  // nama, segmen, beliTunai, [ [nilai juta, hariKeJatuhTempo] ...], riwayat: telat hari per piutang lunas
  ['Warung Mang Ujang', 'lama', 25, [[6.0, -9], [6.5, -21]], [0, 3, 8, 12, 20, 35], 1],
  ['Warung Bu Odah', 'lama', 18, [[4.8, 6], [6.0, -5]], [0, 0, 2, 5, 1, 0], 0],
  ['Toko Kang Didin', 'lama', 30, [[9.6, 9]], [0, 0, 0, 0, 0, 0], 0],
  ['Warung Ceu Popon', 'lama', 14, [[2.0, 4], [2.5, -10], [3.7, -18]], [2, 6, 15, 33, 9, 40], 2],
  ['Warung Teh Imas', 'baru', 1, [[7.4, 8]], [], 0],
];
const OTHER_NAMES = ['Warung Bi Eha', 'Warung Kang Asep', 'Toko Sinar Jaya', 'Warung Mak Iyah', 'Warung Pak Dadang', 'Warung Neng Rina', 'Toko Berkah', 'Warung Bu Enok', 'Warung Kang Ujang Sumber', 'Warung Ceu Nunung', 'Toko Barokah', 'Warung Bu Titin', 'Warung Pak Otong', 'Warung Teh Euis', 'Warung Kang Jajang', 'Warung Bu Yayah', 'Toko Maju', 'Warung Mang Oleh', 'Warung Bu Cucu', 'Warung Kang Dede', 'Warung Bi Onah', 'Toko Rizki', 'Warung Pak Engkos', 'Warung Bu Imas Rahayu', 'Warung Kang Wawan'];
// 25 warung lain: total 69,5 jt = 54,0 belum jatuh tempo + 11,5 lewat 1–14 + 4,0 lewat > 14
const notDue = [3.2, 2.8, 2.5, 2.4, 2.6, 2.1, 2.9, 1.8, 2.2, 2.0, 3.0, 1.9, 2.3, 1.5, 2.0, 2.4, 2.7, 1.6, 1.9, 2.2, 1.7, 2.1, 1.8, 2.0, 2.4];
const late = { 1: 2.5, 4: 3.0, 7: 1.5, 10: 2.0, 15: 1.0, 19: 1.5 }; // = 11,5
const veryLate = { 4: 2.0, 12: 2.0 }; // = 4,0

let seq = 0;
async function debtor(name, segment, cash, current, lateHistory, broken) {
  seq++;
  const pii = { ownerName: name.replace(/^(Warung|Toko) /, ''), nik: `3273${String(1000000000 + seq * 7919).slice(0, 12)}`, phone: `08${String(1200000000 + seq * 104729).slice(0, 10)}`, address: `RW ${String((seq % 9) + 1).padStart(2, '0')}, Kelurahan Sadar Sejahtera`, email: '' };
  const ref = db.collection('debtors').doc();
  await ref.set({
    code: `W-${String(seq).padStart(4, '0')}`, name, segment, kelurahan: 'Sadar Sejahtera', rw: String((seq % 9) + 1), cashPurchases: cash,
    memberSince: segment === 'lama' ? '2025-11-01' : day(-30).slice(0, 10), isMember: true, preferredChannel: 'whatsapp',
    pii: encryptJSON(pii, PII_KEY), ownerMasked: maskName(pii.ownerName), phoneMasked: maskPhone(pii.phone), nikMasked: maskNik(pii.nik),
    blocked: false, archived: false, brokenPromises: broken, exposure: 0, maxDpd: 0, overdue14: 0, pd: null, riskBand: null, createdBy: 'seed', updatedBy: 'seed',
  });
  const batch = db.batch();
  // riwayat lunas (data latih model)
  lateHistory.forEach((lateDays, i) => {
    const issued = new Date(now.getTime() - (200 - i * 28) * 86400000);
    const due = new Date(issued.getTime() + 14 * 86400000);
    const paid = new Date(due.getTime() + lateDays * 86400000);
    const amt = Math.round((2 + ((seq + i) % 5)) * J);
    batch.set(db.collection('invoices').doc(), { debtorId: ref.id, debtorName: name, debtorSegment: segment, amount: amt, paidAmount: amt, issuedAt: issued.toISOString(), dueAt: due.toISOString(), paidAt: paid.toISOString(), tempoDays: 14, status: 'lunas', extensions: lateDays > 14 ? 1 : 0, historyChecked: true, kind: 'tempo_standar', updatedBy: 'seed' });
  });
  for (const [amt, dueIn] of current) {
    const due = day(dueIn);
    batch.set(db.collection('invoices').doc(), {
      debtorId: ref.id, debtorName: name, debtorSegment: segment, amount: Math.round(amt * J), paidAmount: 0,
      issuedAt: new Date(new Date(due).getTime() - 14 * 86400000).toISOString(), dueAt: due, tempoDays: 14, status: 'aktif', extensions: 0,
      historyChecked: !(name === 'Warung Teh Imas' || (dueIn > 0 && seq % 6 === 0)), kind: segment === 'lama' ? 'tempo_standar' : 'tempo_baru', updatedBy: 'seed',
    });
  }
  await batch.commit();
  return ref.id;
}

async function main() {
  console.log('Pengguna…');
  const uid = await users();
  console.log('Debitur & piutang…');
  const ids = {};
  for (const w of W) ids[w[0]] = await debtor(...w);
  for (let i = 0; i < OTHER_NAMES.length; i++) {
    const cur = [[notDue[i], 3 + (i % 10)]];
    if (late[i]) cur.push([late[i], -(3 + (i % 9))]);
    if (veryLate[i]) cur.push([veryLate[i], -(18 + i)]);
    const hist = Array.from({ length: 5 }, (_, k) => ((i * 7 + k * 3) % 11 === 0 ? 34 : (i + k) % 4 === 0 ? 4 : 0));
    ids[OTHER_NAMES[i]] = await debtor(OTHER_NAMES[i], i % 5 === 3 ? 'baru' : 'lama', i % 5 === 3 ? 2 : 10 + i, cur, hist, veryLate[i] ? 1 : 0);
  }
  // dua piutang lama yang dihapus (label gagal bayar)
  for (const n of ['Warung Mak Iyah', 'Warung Bu Titin']) {
    await db.collection('invoices').add({ debtorId: ids[n], debtorName: n, amount: 3 * J, paidAmount: 0, issuedAt: day(-160), dueAt: day(-146), status: 'dihapus', writtenOffAt: day(-40), tempoDays: 14, historyChecked: false, extensions: 2, updatedBy: 'seed' });
  }

  console.log('Tata kelola…');
  await db.doc('settings/limits').set({ values: {}, note: 'Nilai bawaan buku ajar (Tabel IV.5)', updatedAt: now.toISOString() });
  await db.doc('settings/cashPosition').set({ cash: 34.2 * J, stockPurchases2w: 69.4 * J, installmentMonth: 14 * J, asOf: now.toISOString().slice(0, 10), updatedAt: now.toISOString(), updatedBy: uid.bendahara });
  const capInputs = { cash: 95 * J, monthlyOpex: 9 * J, monthlyInstallment: 14 * J, unusedFacility: 60 * J, equity: 210 * J, simpananPokok: 60 * J };
  const { computeCapacity } = await import('../functions/src/domain/index.js');
  await db.doc(`capacity/${now.toISOString().slice(0, 7)}`).set({ period: now.toISOString().slice(0, 7), inputs: capInputs, result: computeCapacity(capInputs), limits: { appetite: 100 * J, tolerance: 115 * J }, computedBy: uid.bendahara, computedAt: now.toISOString() });

  // Laporan batas mingguan 7 minggu terakhir (Tabel VI.2)
  const VI2 = [[92, 0.041, 1.12, 'HHH'], [95, 0.046, 1.05, 'HHH'], [97, 0.053, 0.96, 'HKK'], [99, 0.058, 0.91, 'HKK'], [104, 0.069, 0.78, 'KKK'], [111, 0.087, 0.62, 'KKM'], [118, 0.12, 0.41, 'MMM']];
  const isoWeek = (d) => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const dn = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dn); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - y) / 86400000 + 1) / 7)).padStart(2, '0')}`; };
  for (let i = 0; i < VI2.length; i++) {
    const d = new Date(now.getTime() - (VI2.length - i) * 7 * 86400000);
    const [o, r, c, zs] = VI2[i];
    const zones = { outstanding: zs[0], overdueRatio: zs[1], cashCoverage: zs[2] };
    const eff = Object.fromEntries(Object.entries(zones).map(([k, v]) => [k, { raw: v, effective: v, consecutiveYellow: 0, durationBreach: false }]));
    if (i === 4) eff.overdueRatio = { raw: 'K', effective: 'M', consecutiveYellow: 3, durationBreach: true };
    await db.doc(`limitReports/${isoWeek(d)}`).set({ weekId: isoWeek(d), weekEnd: d.toISOString(), outstanding: o * J, overdueRatio: r, cashCoverage: c, zones, effectiveZones: eff, overallZone: zs.includes('M') ? 'M' : zs.includes('K') ? 'K' : 'H', generatedBy: 'seed', generatedAt: d.toISOString() });
  }

  // Buku eskalasi (Tabel VI.5) — tindakan zona merah terlambat
  await db.collection('escalations').add({ indicator: 'cashCoverage', indicatorName: 'Rasio cakupan kas', zone: 'M', value: 0.62, weekId: isoWeek(new Date(now - 14 * 864e5)), notify: ['ketua_pengurus', 'pengurus_usaha', 'bendahara'], cc: ['pengawas'], requiredAction: 'Tempo baru dihentikan; rencana pemulihan kas; rapat pengurus', closeWhen: 'Indikator kembali kuning dan rapat pengurus menyatakannya', createdAt: day(-14), deadline: day(-11), firstActionAt: day(-14), status: 'ditindaklanjuti', actions: [{ kind: 'tindakan', note: 'Rapat pengurus dijadwalkan 12 hari lagi (melewati batas waktu tiga hari)', by: uid.bendahara, byName: 'Bendahara (demo)', role: 'bendahara', at: day(-14) }, { kind: 'tindakan', note: 'Catatan pengawas: "Mohon rapat dipercepat" — tidak ada tanggapan tertulis', by: uid.pengawas, byName: 'Pengawas (demo)', role: 'pengawas', at: day(-14) }] });
  await db.collection('escalations').add({ indicator: 'overdueRatio', indicatorName: 'Rasio piutang lewat jatuh tempo > 14 hari', zone: 'K', value: 0.069, weekId: isoWeek(new Date(now - 21 * 864e5)), notify: ['pengurus_usaha'], cc: ['pengawas'], requiredAction: 'Rencana perbaikan tertulis, misalnya penagihan intensif', closeWhen: 'Indikator hijau dua minggu berturut-turut', createdAt: day(-21), deadline: day(-14), firstActionAt: day(-21), status: 'ditindaklanjuti', actions: [{ kind: 'tindakan', note: 'Penagihan intensif kepada lima warung; rencana perbaikan tertulis ada', by: uid.pengurus_usaha, byName: 'Pengurus Bidang Usaha (demo)', role: 'pengurus_usaha', at: day(-21) }] });

  // Temuan pengawas (Tabel V.4)
  await db.collection('findings').add({ title: 'Tempo baru tanpa pemeriksaan riwayat bayar', kondisi: 'Dari 23 tempo baru selama sebulan, 6 diberikan tanpa pemeriksaan riwayat bayar dan tanpa syarat tiga kali membeli tunai', kriteria: 'Batas sementara yang disetujui pengurus mensyaratkan pemeriksaan riwayat bayar dan tiga kali pembelian tunai untuk warung baru', sebab: 'Formulir tempo belum memuat kolom riwayat bayar; sebagian tempo disetujui lewat telepon', akibat: 'Dua dari enam tempo itu sudah lewat jatuh tempo dengan nilai Rp7 juta; rasio piutang lewat jatuh tempo mendekati zona kuning', rekomendasi: 'Tambahkan kolom riwayat bayar pada formulir; petugas administrasi tidak mencatat tempo tanpa kolom itu terisi; laporan mingguan memuat jumlah tempo tanpa pemeriksaan', area: 'piutang', responsibleRole: 'manajer_unit', deadline: day(10).slice(0, 10), status: 'sedang_berjalan', unchangedReports: 1, responses: [{ by: uid.manajer_unit, byName: 'Manajer Unit Distribusi (demo)', role: 'manajer_unit', note: 'Formulir baru sedang disusun', status: 'sedang_berjalan', at: day(-10) }], createdBy: uid.pengawas, createdByName: 'Pengawas (demo)', createdAt: day(-30), updatedBy: uid.pengawas });

  // Konteks register (Tabel VII.9)
  await db.doc('riskContext/current').set({ scope: 'Unit distribusi kebutuhan pokok: pembelian stok, penyimpanan di gudang, penjualan tunai dan bertempo kepada warung anggota, pengiriman, dan penagihan piutang.', period: 'Oktober 2026 – September 2027', objectives: [{ no: 1, text: 'Kebutuhan pokok warung anggota terpenuhi tepat waktu dan tepat jumlah' }, { no: 2, text: 'Penjualan tumbuh dengan piutang tetap dalam plafon dan selera risiko' }, { no: 3, text: 'Pengelolaan tertib, jujur, dan dilaporkan tepat waktu kepada Rapat Anggota' }], externalContext: 'Program KKMP nasional (Inpres 9/2025); dukungan pembiayaan publik; gejolak harga pangan; warung anggota terbiasa membeli bertempo.', internalContext: 'Pengurus baru belajar; catatan baru berumur beberapa bulan; satu kendaraan; satu pemasok utama.', stakeholders: 'Rapat Anggota, pengurus, pengawas, warung anggota, bank pemberi fasilitas, dinas pembina, pemerintah kota (pemilik aset program).', regulations: 'UU 25/1992; AD/ART; Inpres 9/2025; PMK 15/2026; Permenkop UKM 8/2023 & 12/2023; KMK 105/KMK.01/2022 (acuan).', criteriaStatus: 'sementara', criteriaReviewDate: day(25).slice(0, 10), criteriaMinutesRef: null, updatedAt: now.toISOString(), updatedBy: uid.ketua_pengurus });

  // Register risiko
  const R = [
    ['P1', 2, 'Piutang jatuh tempo menumpuk melewati batas tempo', 'Penagihan belum berjadwal; tempo baru diberikan tanpa memeriksa riwayat bayar', 'Kas tak cukup membeli stok dan membayar pemasok', 'keuangan', 'keuangan', 'penagihan', 'manajer_unit', [4, 4], [{ description: 'Laporan batas mingguan dibaca rapat pengurus', type: 'detektif', effectiveness: 3, evidence: 'P', testMethod: 'memeriksa dokumen acak', sampleSize: 8, samplePassPct: 62 }], { option: 'mengurangi_kemungkinan', plan: 'Jadwal penagihan mingguan per warung; kolom riwayat bayar wajib di formulir tempo; tempo baru dihentikan saat zona merah', owner: 'Manajer unit', deadline: day(20).slice(0, 10), cost: 0, expectedResidual: '2×3=6 (rendah)', secondaryRisk: 'Warung merasa ditolak; dijawab dengan keputusan bersyarat', progress: 40 }],
    ['P2', 1, 'Pembayaran pemasok utama terlambat', 'Tempo pemasok ketat; kas tertahan di piutang warung', 'Pasokan terhenti 2–3 hari; reputasi koperasi turun', 'layanan', 'keuangan', 'pembelian', 'bendahara', [3, 3], [], { option: 'mengurangi_dampak', plan: 'Proyeksi kas 14 hari setiap Jumat; jadwal pembayaran bertahap disepakati dengan pemasok', owner: 'Bendahara', deadline: day(14).slice(0, 10), cost: 0, expectedResidual: '2×3=6 (rendah)', secondaryRisk: '', progress: 20 }],
    ['P3', 3, 'Piutang tak tertagih tidak tercatat', 'Piutang "diputihkan" karena pertemanan; penghapusan tanpa keputusan Rapat Anggota', 'Kerugian tersembunyi; temuan pemeriksaan', 'kepatuhan', 'fraud', 'penagihan', 'ketua_pengurus', [2, 4], [{ description: 'Penghapusan hanya lewat usulan bendahara dan keputusan Rapat Anggota (sistem)', type: 'preventif', effectiveness: 4, evidence: 'F', testMethod: 'menjalankan ulang', sampleSize: 2, samplePassPct: 100 }], null],
    ['L1', 1, 'Barang yang diterima warung tidak sesuai pesanan', 'Pesanan lisan; muatan tidak diperiksa ulang', 'Warung kekurangan barang sehari', 'layanan', 'operasional', 'pengiriman', 'manajer_unit', [5, 2], [{ description: 'Pemeriksaan daftar muat', type: 'preventif', effectiveness: 4, evidence: 'P', testMethod: 'memeriksa dokumen acak', sampleSize: 20, samplePassPct: 85 }, { description: 'Tanda tangan penerima', type: 'detektif', effectiveness: 3, evidence: 'P', testMethod: 'memeriksa dokumen acak', sampleSize: 20, samplePassPct: 65 }], { option: 'menerima', plan: 'Uji ulang paraf daftar muat dan tanda tangan penerima tiap triwulan', owner: 'Manajer unit', deadline: day(40).slice(0, 10), cost: 0, expectedResidual: 'Tetap 3 (rendah)', secondaryRisk: '', progress: 0 }],
    ['L2', 1, 'Kendaraan pengiriman mengalami rem gagal di jalan', 'Rem tidak diperiksa setelah servis; satu-satunya kendaraan', 'Cedera; kiriman terhenti', 'keselamatan', 'operasional', 'pengiriman', 'manajer_unit', [3, 4], [{ description: 'Servis berkala', type: 'preventif', effectiveness: 2, evidence: 'F', testMethod: 'menjalankan ulang', sampleSize: 1, samplePassPct: 0 }], { option: 'mengurangi_kemungkinan', plan: 'Uji rem di bengkel; daftar periksa harian sopir; asuransi pihak ketiga; kesepakatan sewa kendaraan cadangan', owner: 'Manajer unit', deadline: day(24).slice(0, 10), cost: 2500000, expectedResidual: '2×3=6 (rendah)', secondaryRisk: 'Daftar periksa menambah 10 menit sebelum berangkat', progress: 30 }],
    ['L3', 3, 'Laporan tahunan tidak siap sebelum batas Rapat Anggota', 'Tidak ada tutup buku bulanan; tidak ada kalender kewajiban', 'Teguran pembina; kepercayaan turun', 'kepatuhan', 'kepatuhan', 'pelaporan', 'bendahara', [3, 3], [], { option: 'mengurangi_kemungkinan', plan: 'Kalender kewajiban; tutup buku & rekonsiliasi bulanan paling lambat tanggal 10; draf laporan tahunan mulai Januari', owner: 'Bendahara', deadline: day(30).slice(0, 10), cost: 0, expectedResidual: '2×3=6 (rendah)', secondaryRisk: 'Menambah beban bendahara', progress: 10 }],
    ['L4', 1, 'Pemasok utama menaikkan harga atau menghentikan pasokan mendadak', 'Satu pemasok tanpa perjanjian; gejolak harga pangan', 'Rak warung kosong 2–3 hari', 'layanan', 'operasional', 'pembelian', 'manajer_unit', [3, 3], [{ description: 'Stok penyangga beras tiga hari', type: 'korektif', effectiveness: 3, evidence: 'P', testMethod: 'memeriksa dokumen acak', sampleSize: 30, samplePassPct: 70 }], { option: 'menerima', plan: 'Daftar dua pemasok cadangan dengan harga pembanding', owner: 'Manajer unit', deadline: day(20).slice(0, 10), cost: 0, expectedResidual: 'Tetap 6 (rendah)', secondaryRisk: '', progress: 50 }],
    ['L6', 1, 'Kebakaran di gudang dan kantor koperasi', 'Instalasi listrik lama; tidak ada alat pemadam', 'Korban luka atau jiwa; stok hilang', 'keselamatan', 'operasional', 'penyimpanan', 'ketua_pengurus', [1, 5], [], { option: 'mengurangi_dampak', plan: 'Dua alat pemadam dan latihan 30 menit; pemeriksaan instalasi listrik oleh teknisi berizin; asuransi kebakaran stok dan bangunan', owner: 'Ketua pengurus', deadline: day(15).slice(0, 10), cost: 4000000, expectedResidual: '1×4=4 (rendah; aturan pengaman tidak lagi berlaku)', secondaryRisk: 'Premi asuransi menambah biaya tetap', progress: 60 }],
  ];
  const riskIds = {};
  for (const [code, obj, event, cause, consequence, area, category, process, owner, [k, d], controls, treatment] of R) {
    const a = residualFrom({ likelihood: k, impact: d }, controls, area);
    const ref = await db.collection('risks').add({ code, polarity: 'ancaman', objectiveNo: obj, objective: '', event, cause, consequence, impactArea: area, secondaryAreas: [], category, process, ownerRole: owner, ownerName: '', inherent: a.inherent, controls: controls.map((c) => ({ evidenceReason: '', testedAt: day(-20), ...c })), residual: a.residual, warnings: a.warnings, evaluation: a.residual.mustTreat ? 'Perlakuan wajib' : 'Diterima; pelihara pengendalian', treatment: treatment ? { ...treatment, status: treatment.progress ? 'berjalan' : 'direncanakan' } : null, priorityOverride: code === 'L6' ? 2 : null, priorityReason: code === 'L6' ? 'Kebakaran tidak dapat dipulihkan dan perlakuan awalnya murah' : '', notes: '', status: 'aktif', version: 1, createdAt: day(-45), createdBy: uid.manajer_unit, updatedAt: day(-45), updatedBy: uid.manajer_unit, updatedByName: 'Manajer Unit Distribusi (demo)', review: null });
    riskIds[code] = ref.id;
  }
  await db.collection('risks').add({ code: 'L5', polarity: 'peluang', objectiveNo: 2, event: 'Formulir pesanan digital membuka layanan pesan-antar (peluang)', cause: 'Warung terbiasa memakai ponsel; salah kirim terkendali', consequence: 'Penjualan naik 10–20%', impactArea: 'kinerja', category: 'operasional', process: 'penjualan', ownerRole: 'manajer_unit', inherent: residualFrom({ likelihood: 3, impact: 3 }, [], 'kinerja').inherent, controls: [], residual: null, warnings: [], evaluation: 'Peluang — dieksploitasi bila L1 tetap rendah', treatment: { option: 'mengeksploitasi', plan: 'Uji coba formulir pesanan digital pada lima warung selama sebulan', owner: 'Manajer unit', deadline: day(60).slice(0, 10), progress: 0, status: 'direncanakan' }, priorityOverride: null, status: 'aktif', version: 1, createdAt: day(-45), updatedBy: uid.manajer_unit, review: null });

  // IRU (Tabel IX.6)
  const K = [
    ['P1', 'Tempo baru tanpa pemeriksaan riwayat bayar per minggu', 'petugas_admin', 'up', 0, 2, 'mendahului', 'Hentikan pencatatan tempo tanpa kolom riwayat bayar; lapor pengurus usaha', 3, 'M'],
    ['L2', 'Hari operasi tanpa daftar periksa harian per bulan', 'manajer_unit', 'up', 0, 2, 'mendahului', 'Kendaraan tidak berangkat sebelum daftar periksa diisi', 1, 'K'],
    ['L6', 'Alat pemadam tidak siap pakai saat pemeriksaan bulanan', 'ketua_pengurus', 'up', 0, 1, 'mendahului', 'Isi ulang/ganti hari itu juga', 0, 'H'],
    ['L3', 'Hari keterlambatan tutup buku bulanan dari tanggal 10', 'bendahara', 'up', 0, 5, 'mendahului', 'Bendahara melapor ke ketua dengan rencana penyelesaian', 4, 'K'],
    ['L1', 'Keluhan salah kirim per bulan', 'manajer_unit', 'up', 1, 3, 'tertinggal', 'Periksa ulang daftar muat bersama sopir', 1, 'H'],
    ['L4', 'Kenaikan harga beli beras dibanding bulan lalu (%)', 'manajer_unit', 'up', 5, 10, 'mendahului', 'Minta harga pembanding dari pemasok cadangan', 6, 'K'],
  ];
  for (const [code, name, by, dir, safe, warning, kind, first, last, zone] of K) {
    const ref = await db.collection('kris').add({ riskId: riskIds[code] || null, riskCode: code, name, measuredBy: by, unit: '', direction: dir, safe, warning, kind, frequency: 'mingguan', reportTo: ['ketua_pengurus'], redReportTo: ['pengawas'], firstAction: first, lastValue: last, lastZone: zone, lastAt: day(-2), updatedAt: day(-2), updatedBy: 'seed' });
    await ref.collection('readings').add({ value: last, zone, period: day(-2).slice(0, 10), note: 'seed', by: 'seed', at: day(-2) });
  }
  console.log('Selesai. Masuk dengan ketua@kkmp.test / kkmp12345 (atau akun demo lain).');
  console.log('Metrik real-time dihitung otomatis oleh trigger onInvoiceWrite di emulator Functions.');
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
