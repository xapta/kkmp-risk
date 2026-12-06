/**
 * Pemantauan berkala otomatis (Tabel IX.7):
 *  - harian 06.00 WIB : pengingat setiap debitur, janji bayar, penilaian ulang AI, tenggat eskalasi
 *  - akhir minggu (Sabtu 18.00 WIB): laporan batas mingguan + eskalasi otomatis
 *  - bulanan (tgl 1, 07.00 WIB): laporan risiko bulanan & ringkasan eksekutif, pelatihan ulang model, cek temuan basi
 *  - triwulanan: pengingat uji ulang pengendalian utama; semesteran: tinjau register & kriteria
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, REGION, TZ } from '../lib/firebase.js';
import { notifyDebtor, notifyRoles } from '../lib/notify.js';
import { emitEvent } from '../lib/webhooks.js';
import { recomputePortfolio } from '../lib/metrics.js';
import { runWeeklyLimitReport } from '../actions/governance.js';
import { rescoreAll, trainModel } from '../actions/prediction.js';
import { generateReport } from '../actions/reports.js';
import { daysPastDue, outstandingOf, escalationLag, staleFinding } from '../domain/index.js';
import { PII_KEY } from '../api/rpc.js';

const SYSTEM = { uid: 'system', role: 'system', name: 'Penjadwal otomatis' };
const base = { region: REGION, timeZone: TZ, secrets: [PII_KEY], memory: '512MiB', timeoutSeconds: 540 };

/** Jadwal pengingat per debitur berdasarkan hari terhadap jatuh tempo. */
export function reminderTemplate(inv, now) {
  const due = new Date(inv.dueAt);
  const daysToDue = Math.ceil((new Date(due.getFullYear(), due.getMonth(), due.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  if (daysToDue === 3) return 'reminder_h3';
  if (daysToDue === 0) return 'due_today';
  const dpd = daysPastDue(inv, now);
  if (dpd === 1) return 'overdue_1';
  if (dpd === 7) return 'overdue_7';
  if (dpd === 14 || (dpd > 14 && dpd % 7 === 0)) return 'overdue_14';
  return null;
}

export async function dailyJob(now = new Date(), piiKey) {
  const invoices = await db.collection('invoices').where('status', '==', 'aktif').get();
  const debtorCache = new Map();
  let sent = 0;
  for (const d of invoices.docs) {
    const inv = d.data();
    const tpl = reminderTemplate(inv, now);
    if (!tpl) continue;
    if (!debtorCache.has(inv.debtorId)) debtorCache.set(inv.debtorId, (await db.doc(`debtors/${inv.debtorId}`).get()).data());
    const debtor = debtorCache.get(inv.debtorId);
    if (!debtor) continue;
    const id = await notifyDebtor(inv.debtorId, debtor, tpl, { amount: outstandingOf(inv), dueAt: inv.dueAt, dedupeKey: `${d.id}:${tpl}:${now.toISOString().slice(0, 10)}` }, { ref: d.ref.path });
    if (id) sent++;
    if (tpl === 'overdue_1') await emitEvent('invoice.overdue', { invoiceId: d.id, debtorId: inv.debtorId, amount: outstandingOf(inv), dueAt: inv.dueAt }, piiKey);
  }
  // Janji bayar yang lewat → diingkari
  const today = now.toISOString().slice(0, 10);
  const promises = await db.collectionGroup('promises').where('status', '==', 'menunggu').where('promiseDate', '<', today).get();
  for (const p of promises.docs) {
    const debtorRef = p.ref.parent.parent;
    await p.ref.update({ status: 'diingkari' });
    const debtor = (await debtorRef.get()).data();
    await debtorRef.update({ brokenPromises: (debtor.brokenPromises || 0) + 1 });
    await notifyDebtor(debtorRef.id, debtor, 'promise_broken', { promiseDate: p.data().promiseDate }, {});
    await notifyRoles(['manajer_unit'], { title: `Janji bayar diingkari: ${debtor.name}`, body: `Janji ${p.data().promiseDate} tidak dipenuhi.`, severity: 'warning', type: 'debitur', link: `/debitur/${debtorRef.id}` });
  }
  // Tenggat eskalasi terlewat tanpa tindakan → pengawas diberi tahu (Ekshibit 4: jarak merah ke tindakan)
  const open = await db.collection('escalations').where('status', '==', 'terbuka').get();
  for (const e of open.docs) {
    const lag = escalationLag(e.data(), now);
    if (lag.overdue && !e.data().overdueNotified) {
      await e.ref.update({ overdueNotified: true });
      await notifyRoles(['pengawas', 'ketua_pengurus'], { title: `Eskalasi melewati batas waktu: ${e.data().indicatorName || e.data().indicator}`, body: `Zona ${e.data().zone}, ${lag.lagDays} hari tanpa tindakan tercatat. Tindakan wajib: ${e.data().requiredAction}.`, severity: 'critical', type: 'eskalasi', link: `/tata-kelola/eskalasi?id=${e.id}` });
      await emitEvent('escalation.overdue', { id: e.id, indicator: e.data().indicator, zone: e.data().zone, lagDays: lag.lagDays }, piiKey);
    }
  }
  const scoring = await rescoreAll(SYSTEM, { now, piiKey });
  await recomputePortfolio({ now });
  await db.collection('jobRuns').add({ job: 'daily', at: now.toISOString(), remindersQueued: sent, brokenPromises: promises.size, scoring });
  return { sent, scoring };
}

export const dailyMonitoring = onSchedule({ ...base, schedule: '0 6 * * *' }, async () => { await dailyJob(new Date(), PII_KEY.value()); });

export const weeklyLimitReport = onSchedule({ ...base, schedule: '0 18 * * 6' }, async () => {
  const r = await runWeeklyLimitReport(SYSTEM, { piiKey: PII_KEY.value() });
  await generateReport(SYSTEM, { type: 'mingguan', distribute: r.overallZone !== 'H' }, { piiKey: PII_KEY.value() });
});

export const monthlyReporting = onSchedule({ ...base, schedule: '0 7 1 * *' }, async () => {
  const piiKey = PII_KEY.value();
  await generateReport(SYSTEM, { type: 'bulanan', distribute: true }, { piiKey });
  await generateReport(SYSTEM, { type: 'eksekutif', distribute: true }, { piiKey });
  await notifyRoles(['bendahara'], { title: 'Hitung ulang kapasitas risiko bulan ini', body: 'Kapasitas berubah setiap bulan (Tabel IV.2). Perbarui kas, angsuran, fasilitas, dan modal.', severity: 'warning', type: 'kapasitas', link: '/tata-kelola/batas' });
  // temuan yang tidak berubah → hitung laporan tanpa perubahan
  const f = await db.collection('findings').where('status', 'in', ['belum_ditindaklanjuti', 'sedang_berjalan']).get();
  for (const d of f.docs) {
    const n = (d.data().unchangedReports || 0) + 1;
    await d.ref.update({ unchangedReports: n });
    if (staleFinding({ ...d.data(), unchangedReports: n })) {
      await notifyRoles(['pengawas', 'ketua_pengurus'], { title: `Temuan tidak bergerak 2 laporan: ${d.data().title}`, body: 'Masalahnya bukan lagi di lapangan, tetapi di meja pengambil keputusan.', severity: 'critical', type: 'temuan', link: `/tata-kelola/pengawasan?id=${d.id}` });
    }
  }
  const now = new Date();
  if ([0, 3, 6, 9].includes(now.getMonth())) await notifyRoles(['manajer_unit', 'bendahara', 'pengawas'], { title: 'Uji ulang pengendalian utama (triwulanan)', body: 'Uji 15–25 dokumen acak per pengendalian dan perbarui tingkat efektivitas & status bukti.', severity: 'warning', type: 'register', link: '/register' });
  if ([0, 6].includes(now.getMonth())) await notifyRoles(['ketua_pengurus', 'pengawas'], { title: 'Tinjau ulang register, kriteria, dan konteks (semesteran)', body: 'Bawa register mutakhir dan catatan perubahan ke Rapat Anggota.', severity: 'warning', type: 'register', link: '/register/konteks' });
  await trainModel(SYSTEM).catch((e) => console.warn('train', e.message));
});
