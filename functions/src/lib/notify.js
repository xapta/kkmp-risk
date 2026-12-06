/**
 * Notifikasi otomatis:
 *  - internal (koleksi notifications, ditargetkan ke peran/pengguna) + email via ekstensi Firebase "Trigger Email" (koleksi mail);
 *  - ke setiap debitur (koleksi outbox → dikirim oleh dispatcher ke gerbang WhatsApp/SMS/email).
 * Nomor telepon debitur TIDAK disalin ke outbox; dispatcher mendekripsinya saat mengirim.
 */
import { db, FieldValue } from './firebase.js';
import { maskPhone } from './crypto.js';

const rp = (n) => `Rp${Math.round(n || 0).toLocaleString('id-ID')}`;
const tgl = (d) => new Date(d?.toDate ? d.toDate() : d).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

export const DEBTOR_TEMPLATES = {
  reminder_h3: (v) => `Yth. ${v.name}, tagihan tempo ${rp(v.amount)} di KKMP ${v.org} jatuh tempo pada ${tgl(v.dueAt)} (3 hari lagi). Terima kasih atas kerja samanya.`,
  due_today: (v) => `Yth. ${v.name}, tagihan tempo ${rp(v.amount)} jatuh tempo HARI INI (${tgl(v.dueAt)}). Pembayaran dapat dilakukan di kantor koperasi atau melalui petugas.`,
  overdue_1: (v) => `Yth. ${v.name}, tagihan ${rp(v.amount)} telah lewat jatuh tempo sejak ${tgl(v.dueAt)}. Mohon segera melakukan pembayaran.`,
  overdue_7: (v) => `Yth. ${v.name}, tagihan ${rp(v.amount)} sudah lewat 7 hari dari jatuh tempo. Petugas kami akan menghubungi untuk menyepakati jadwal pelunasan.`,
  overdue_14: (v) => `Yth. ${v.name}, tagihan ${rp(v.amount)} sudah lewat 14 hari. Sesuai kebijakan koperasi, tempo baru ditunda sampai tagihan ini diselesaikan.`,
  payment_received: (v) => `Terima kasih ${v.name}, pembayaran ${rp(v.amount)} telah kami terima. Sisa tagihan: ${rp(v.remaining)}.`,
  tempo_approved: (v) => `Yth. ${v.name}, tempo ${rp(v.amount)} disetujui dengan jatuh tempo ${tgl(v.dueAt)}.${v.conditions ? ` Syarat: ${v.conditions}.` : ''}`,
  promise_broken: (v) => `Yth. ${v.name}, janji bayar tanggal ${tgl(v.promiseDate)} belum terpenuhi. Mohon hubungi koperasi untuk jadwal baru.`,
};

/** Notifikasi internal untuk peran tertentu (+ email ke pengguna aktif berperan tsb). */
export async function notifyRoles(roles, { title, body, severity = 'info', type = 'umum', link = null, ref = null }) {
  const doc = {
    targetRoles: roles, title, body, severity, type, link, ref,
    readBy: [], createdAt: FieldValue.serverTimestamp(),
  };
  await db.collection('notifications').add(doc);
  if (!roles.length) return;
  const users = await db.collection('users').where('role', 'in', roles.slice(0, 10)).where('active', '==', true).get();
  const to = users.docs.map((d) => d.data().email).filter(Boolean);
  if (to.length && severity !== 'info') {
    await db.collection('mail').add({
      to,
      message: { subject: `[KKMP Risiko] ${title}`, text: `${body}\n\n— Sistem Pengelolaan Risiko Piutang KKMP` },
      createdAt: FieldValue.serverTimestamp(),
    });
  }
}

/** Antrekan pesan untuk satu debitur. */
export async function notifyDebtor(debtorId, debtor, template, vars, { channel, org = 'Sadar Sejahtera', ref = null } = {}) {
  const fn = DEBTOR_TEMPLATES[template];
  if (!fn) throw new Error(`Template tidak dikenal: ${template}`);
  if (debtor.optOutNotifications) return null;
  const body = fn({ name: debtor.name, org, ...vars });
  const ch = channel || debtor.preferredChannel || 'whatsapp';
  const dedupeKey = vars.dedupeKey || null;
  if (dedupeKey) {
    const exists = await db.collection('outbox').where('dedupeKey', '==', dedupeKey).limit(1).get();
    if (!exists.empty) return null;
  }
  const ref2 = await db.collection('outbox').add({
    debtorId, channel: ch, template, body, ref, dedupeKey,
    toMasked: debtor.phoneMasked || maskPhone(''),
    status: 'antre', attempts: 0, createdAt: FieldValue.serverTimestamp(),
  });
  return ref2.id;
}
