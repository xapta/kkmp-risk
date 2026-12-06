/**
 * Alur keputusan berjenjang sesuai matriks kewenangan (Tabel III.2):
 *   mengusulkan → memutuskan (setuju / bersyarat / tolak) → mencatat; diawasi peran pengawas.
 * Jenis: tempo_standar, tempo_baru, tempo_di_atas_batas (termasuk perpanjangan),
 *        perubahan_kebijakan (batas risiko), penghapusan (piutang tak tertagih).
 */
import { db, FieldValue } from '../lib/firebase.js';
import { writeAudit } from '../lib/audit.js';
import { notifyRoles, notifyDebtor } from '../lib/notify.js';
import { emitEvent } from '../lib/webhooks.js';
import { getLimits } from '../lib/metrics.js';
import { AUTHORITY_MATRIX, checkSegregation, classifyTempo, aging, DEFAULT_LIMITS } from '../domain/index.js';
import { fail, need, num, str, nowIso } from './_util.js';

async function portfolioZone() {
  const m = await db.doc('metrics/current').get();
  return m.exists ? m.data().overallZone || 'H' : 'H';
}

async function debtorExposure(debtorId) {
  const s = await db.collection('invoices').where('debtorId', '==', debtorId).where('status', '==', 'aktif').get();
  return aging(s.docs.map((d) => d.data())).total;
}

export async function propose(ctx, input) {
  const type = input.type || 'tempo';
  let req;
  if (type === 'tempo') {
    const debtorRef = db.doc(`debtors/${str(input.debtorId, 'Debitur')}`);
    const debtor = (await debtorRef.get()).data();
    need(debtor, 'Debitur tidak ditemukan', 'not-found');
    const L = await getLimits();
    const amount = input.isExtension ? 0 : num(input.amount, 'Nilai tempo', { min: 1 });
    const tempoDays = num(input.tempoDays ?? L.maxTempoDays, 'Jangka tempo', { min: 1 });
    let invoice = null;
    if (input.isExtension) {
      const inv = await db.doc(`invoices/${str(input.invoiceId, 'Piutang yang diperpanjang')}`).get();
      need(inv.exists && inv.data().debtorId === input.debtorId, 'Piutang tidak valid');
      invoice = { id: inv.id, ...inv.data() };
    }
    const c = classifyTempo({
      debtor, amount, tempoDays, isExtension: !!input.isExtension,
      historyChecked: !!input.historyChecked, currentExposure: await debtorExposure(input.debtorId),
      portfolioZone: await portfolioZone(), partialPaymentFirst: Number(input.partialPaymentFirst || 0),
    }, L);
    req = {
      type, kind: c.kind, debtorId: input.debtorId, debtorName: debtor.name, debtorSegment: debtor.segment,
      amount, tempoDays, isExtension: !!input.isExtension, invoiceId: invoice?.id || null,
      historyChecked: !!input.historyChecked, historyNote: input.historyNote || '',
      partialPaymentFirst: Number(input.partialPaymentFirst || 0),
      classification: c, reason: input.reason || '',
    };
  } else if (type === 'kebijakan') {
    const values = input.limits || {};
    const allowed = Object.keys(DEFAULT_LIMITS);
    for (const k of Object.keys(values)) need(allowed.includes(k), `Parameter batas tidak dikenal: ${k}`);
    req = { type, kind: 'perubahan_kebijakan', limits: values, reason: str(input.reason, 'Alasan & perhitungan kapasitas') };
  } else if (type === 'penghapusan') {
    const inv = await db.doc(`invoices/${str(input.invoiceId, 'Piutang')}`).get();
    need(inv.exists && inv.data().status === 'aktif', 'Piutang tidak aktif');
    req = {
      type, kind: 'penghapusan', invoiceId: inv.id, debtorId: inv.data().debtorId, debtorName: inv.data().debtorName,
      amount: inv.data().amount - (inv.data().paidAmount || 0), reason: str(input.reason, 'Alasan penghapusan'),
    };
  } else fail('invalid-argument', 'Jenis usulan tidak dikenal');

  const seg = checkSegregation(req, 'propose', ctx);
  if (!seg.ok) fail('permission-denied', seg.reason);
  const ref = await db.collection('decisions').add({
    ...req, status: 'diusulkan', proposedBy: ctx.uid, proposedByName: ctx.name || ctx.email, proposedByRole: ctx.role,
    proposedAt: nowIso(), createdAt: FieldValue.serverTimestamp(), updatedBy: ctx.uid,
  });
  const rule = AUTHORITY_MATRIX[req.kind];
  await notifyRoles(rule.decide, {
    title: `Usulan keputusan: ${rule.name}`,
    body: `${req.debtorName ? req.debtorName + ' — ' : ''}${req.amount ? 'Rp' + req.amount.toLocaleString('id-ID') : ''} menunggu keputusan ${rule.decideBody || ''}.`.trim(),
    severity: req.classification?.withinPolicy === false ? 'warning' : 'info', type: 'keputusan', link: `/keputusan?id=${ref.id}`, ref: ref.path,
  });
  await writeAudit({ actor: ctx, action: 'decision.propose', target: ref.path, details: { kind: req.kind, amount: req.amount } });
  return { id: ref.id, kind: req.kind, classification: req.classification || null };
}

export async function decide(ctx, input) {
  const ref = db.doc(`decisions/${str(input.id, 'id')}`);
  const snap = await ref.get();
  need(snap.exists, 'Usulan tidak ditemukan', 'not-found');
  const req = snap.data();
  need(req.status === 'diusulkan', 'Usulan sudah diputuskan');
  const decision = input.decision;
  need(['disetujui', 'bersyarat', 'ditolak'].includes(decision), 'Keputusan harus disetujui/bersyarat/ditolak');
  const seg = checkSegregation(req, 'decide', { ...ctx, minutesRef: input.minutesRef });
  if (!seg.ok) fail('permission-denied', seg.reason);
  let conditions = [];
  if (decision === 'bersyarat') {
    conditions = (input.conditions || []).map((c) => ({
      text: str(c.text, 'Syarat'), check: c.check || 'manual', consequence: str(c.consequence || 'Tempo otomatis dicabut', 'Konsekuensi'), met: false,
    }));
    need(conditions.length > 0, 'Keputusan bersyarat wajib memuat syarat yang dapat diperiksa dan konsekuensinya.');
  }
  if (decision === 'disetujui' && req.classification && !req.classification.withinPolicy && req.kind !== 'tempo_di_atas_batas') {
    fail('failed-precondition', 'Usulan memiliki catatan pelanggaran kebijakan: putuskan "bersyarat" atau "ditolak".');
  }
  await ref.update({
    status: decision, decidedBy: ctx.uid, decidedByName: ctx.name || ctx.email, decidedByRole: ctx.role,
    decidedAt: nowIso(), decisionNote: input.note || '', minutesRef: input.minutesRef || null, conditions, updatedBy: ctx.uid,
  });
  if (decision !== 'ditolak') {
    await notifyRoles(AUTHORITY_MATRIX[req.kind].record, {
      title: 'Keputusan siap dicatat', body: `${AUTHORITY_MATRIX[req.kind].name}: ${req.debtorName || ''} (${decision}).`, type: 'keputusan', link: `/keputusan?id=${ref.id}`, ref: ref.path,
    });
  }
  await writeAudit({ actor: ctx, action: 'decision.decide', target: ref.path, details: { decision, minutesRef: input.minutesRef || null } });
  return { ok: true };
}

export async function record(ctx, input, { piiKey }) {
  const ref = db.doc(`decisions/${str(input.id, 'id')}`);
  const snap = await ref.get();
  need(snap.exists, 'Usulan tidak ditemukan', 'not-found');
  const req = snap.data();
  need(['disetujui', 'bersyarat'].includes(req.status), 'Hanya keputusan yang disetujui yang dapat dicatat');
  const seg = checkSegregation(req, 'record', ctx);
  if (!seg.ok) fail('permission-denied', seg.reason);
  if (req.status === 'bersyarat') {
    const met = input.conditionsMet || [];
    need(req.conditions.every((_, i) => met[i] === true), 'Semua syarat harus terpenuhi (dengan bukti) sebelum dicatat.', 'failed-precondition');
    need(typeof input.evidence === 'string' && input.evidence.trim(), 'Sebutkan bukti pemenuhan syarat.');
  }
  const result = {};
  if (req.type === 'tempo') {
    const debtorRef = db.doc(`debtors/${req.debtorId}`);
    const debtor = (await debtorRef.get()).data();
    if (req.isExtension) {
      const invRef = db.doc(`invoices/${req.invoiceId}`);
      const inv = (await invRef.get()).data();
      const base = new Date(Math.max(Date.now(), new Date(inv.dueAt).getTime()));
      const newDue = new Date(base.getTime() + req.tempoDays * 86400000).toISOString();
      await invRef.update({ dueAt: newDue, extensions: FieldValue.increment(1), lastExtensionDecision: ref.id, updatedBy: ctx.uid });
      result.invoiceId = req.invoiceId;
    } else {
      const issuedAt = nowIso();
      const dueAt = new Date(Date.now() + req.tempoDays * 86400000).toISOString();
      const invRef = await db.collection('invoices').add({
        debtorId: req.debtorId, debtorName: req.debtorName, debtorSegment: req.debtorSegment,
        amount: req.amount, paidAmount: 0, issuedAt, dueAt, tempoDays: req.tempoDays, status: 'aktif',
        extensions: 0, historyChecked: req.historyChecked, decisionId: ref.id, kind: req.kind,
        proposedBy: req.proposedBy, decidedBy: req.decidedBy, recordedBy: ctx.uid,
        conditional: req.status === 'bersyarat', conditions: req.conditions || [],
        createdAt: FieldValue.serverTimestamp(), updatedBy: ctx.uid,
      });
      result.invoiceId = invRef.id;
      await notifyDebtor(req.debtorId, debtor, 'tempo_approved', {
        amount: req.amount, dueAt, conditions: (req.conditions || []).map((c) => c.text).join('; '),
      }, {});
    }
  } else if (req.type === 'kebijakan') {
    await db.doc('settings/limits').set({
      values: req.limits, decisionId: ref.id, minutesRef: req.minutesRef, updatedAt: nowIso(), updatedBy: ctx.uid,
    }, { merge: true });
    await db.collection('settings').doc('limits').collection('history').add({ values: req.limits, decisionId: ref.id, at: nowIso(), by: ctx.uid });
  } else if (req.type === 'penghapusan') {
    await db.doc(`invoices/${req.invoiceId}`).update({ status: 'dihapus', writtenOffAt: nowIso(), writeOffDecision: ref.id, updatedBy: ctx.uid });
  }
  await ref.update({
    status: 'dicatat', recordedBy: ctx.uid, recordedByName: ctx.name || ctx.email, recordedByRole: ctx.role,
    recordedAt: nowIso(), conditionsEvidence: input.evidence || null, result, updatedBy: ctx.uid,
    conditions: (req.conditions || []).map((c) => ({ ...c, met: true })),
  });
  await writeAudit({ actor: ctx, action: 'decision.record', target: ref.path, details: { kind: req.kind, ...result } });
  await emitEvent('decision.recorded', { id: ref.id, kind: req.kind, debtorId: req.debtorId || null, amount: req.amount || 0 }, piiKey);
  return { ok: true, ...result };
}
