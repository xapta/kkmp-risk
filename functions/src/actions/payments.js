import { db, FieldValue } from '../lib/firebase.js';
import { writeAudit } from '../lib/audit.js';
import { notifyDebtor } from '../lib/notify.js';
import { emitEvent } from '../lib/webhooks.js';
import { need, num, str, nowIso } from './_util.js';

/** Mencatat pembayaran (dipakai aplikasi dan API eksternal, mis. bank/payment gateway). */
export async function recordPayment(ctx, input, { piiKey, source = 'app' } = {}) {
  const invRef = db.doc(`invoices/${str(input.invoiceId, 'Piutang')}`);
  const amount = num(input.amount, 'Nilai pembayaran', { min: 1 });
  const paidAt = input.paidAt || nowIso();
  const externalRef = input.externalRef || null;
  if (externalRef) {
    const dup = await db.collection('payments').where('externalRef', '==', externalRef).limit(1).get();
    if (!dup.empty) return { ok: true, duplicate: true, paymentId: dup.docs[0].id };
  }
  const out = await db.runTransaction(async (tx) => {
    const s = await tx.get(invRef);
    need(s.exists, 'Piutang tidak ditemukan', 'not-found');
    const inv = s.data();
    need(inv.status === 'aktif', 'Piutang tidak aktif');
    const remainingBefore = inv.amount - (inv.paidAmount || 0);
    need(amount <= remainingBefore + 0.5, `Pembayaran melebihi sisa tagihan (Rp${remainingBefore.toLocaleString('id-ID')})`);
    const paid = (inv.paidAmount || 0) + amount;
    const settled = paid >= inv.amount - 0.5;
    tx.update(invRef, { paidAmount: paid, status: settled ? 'lunas' : 'aktif', paidAt: settled ? paidAt : null, lastPaymentAt: paidAt, updatedBy: ctx.uid });
    const pRef = db.collection('payments').doc();
    tx.set(pRef, {
      invoiceId: invRef.id, debtorId: inv.debtorId, debtorName: inv.debtorName, amount, paidAt,
      method: input.method || 'tunai', externalRef, source, recordedBy: ctx.uid, createdAt: FieldValue.serverTimestamp(),
    });
    return { paymentId: pRef.id, debtorId: inv.debtorId, remaining: inv.amount - paid, settled };
  });
  const debtor = (await db.doc(`debtors/${out.debtorId}`).get()).data();
  if (debtor) await notifyDebtor(out.debtorId, debtor, 'payment_received', { amount, remaining: out.remaining }, {});
  // janji bayar yang menunggu dianggap terpenuhi
  const promises = await db.collection(`debtors/${out.debtorId}/promises`).where('status', '==', 'menunggu').get();
  await Promise.all(promises.docs.map((p) => p.ref.update({ status: 'ditepati', keptAt: paidAt })));
  await writeAudit({ actor: ctx, action: 'payment.record', target: invRef.path, details: { amount, source, externalRef } });
  await emitEvent('payment.recorded', { invoiceId: invRef.id, debtorId: out.debtorId, amount, remaining: out.remaining, settled: out.settled }, piiKey);
  return { ok: true, ...out };
}
