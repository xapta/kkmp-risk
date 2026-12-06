/**
 * Register risiko (Bab VII–IX): lingkup & konteks, register (identifikasi–analisis–evaluasi),
 * perlakuan, indikator risiko utama, reviu pengawas, jejak perubahan.
 */
import { db, FieldValue } from '../lib/firebase.js';
import { writeAudit } from '../lib/audit.js';
import { notifyRoles } from '../lib/notify.js';
import { emitEvent } from '../lib/webhooks.js';
import { residualFrom, assess, IMPACT_AREAS, RISK_CATEGORIES, CONTROL_TYPES, EVIDENCE, kriZone, TREATMENT_OPTIONS } from '../domain/index.js';
import { need, num, str, nowIso } from './_util.js';

export async function updateContext(ctx, input) {
  const data = {
    scope: str(input.scope, 'Ruang lingkup', { max: 4000 }),
    period: input.period || '',
    objectives: (input.objectives || []).map((o, i) => ({ no: i + 1, text: str(o.text ?? o, 'Sasaran', { max: 500 }), kpi: o.kpi || '' })),
    externalContext: input.externalContext || '', internalContext: input.internalContext || '',
    stakeholders: input.stakeholders || '', regulations: input.regulations || '',
    criteriaStatus: input.criteriaStatus === 'disahkan' ? 'disahkan' : 'sementara',
    criteriaReviewDate: input.criteriaReviewDate || null,
    criteriaMinutesRef: input.criteriaMinutesRef || null,
    updatedAt: nowIso(), updatedBy: ctx.uid,
  };
  if (data.criteriaStatus === 'sementara') need(data.criteriaReviewDate, 'Kriteria sementara wajib memiliki tanggal tinjau (pelajaran Studi Kasus C).');
  await db.doc('riskContext/current').set(data);
  await db.collection('riskContext').doc('current').collection('history').add(data);
  await writeAudit({ actor: ctx, action: 'context.update', target: 'riskContext/current', details: { criteriaStatus: data.criteriaStatus } });
  return { ok: true };
}

function cleanControls(list = []) {
  return list.map((c) => {
    need(CONTROL_TYPES[c.type], `Jenis pengendalian tidak dikenal: ${c.type}`);
    need(EVIDENCE[c.evidence || 'A'], 'Status bukti harus F/P/I/A');
    return {
      description: str(c.description, 'Uraian pengendalian', { max: 500 }), type: c.type,
      effectiveness: Math.min(5, Math.max(1, Number(c.effectiveness) || 1)), evidence: c.evidence || 'A',
      evidenceReason: c.evidenceReason || '', testMethod: c.testMethod || '', sampleSize: Number(c.sampleSize || 0),
      samplePassPct: c.samplePassPct != null ? Number(c.samplePassPct) : null, testedAt: c.testedAt || null,
    };
  });
}

export async function upsertRisk(ctx, input, { piiKey } = {}) {
  const polarity = input.polarity === 'peluang' ? 'peluang' : 'ancaman';
  need(IMPACT_AREAS.some((a) => a.id === input.impactArea), 'Area dampak tidak valid');
  need(RISK_CATEGORIES.some((c) => c.id === input.category), 'Kategori risiko tidak valid');
  const controls = cleanControls(input.controls);
  const inherent = { likelihood: num(input.inherent?.likelihood, 'Kemungkinan inheren', { min: 1 }), impact: num(input.inherent?.impact, 'Dampak inheren', { min: 1 }) };
  const analysis = polarity === 'ancaman' ? residualFrom(inherent, controls, input.impactArea) : { inherent: assess({ ...inherent, impactArea: input.impactArea }), residual: null, warnings: [] };
  const doc = {
    code: str(input.code, 'Kode risiko', { max: 20 }), polarity,
    objectiveNo: input.objectiveNo || null, objective: input.objective || '',
    event: str(input.event, 'Kejadian risiko', { max: 500 }),
    cause: str(input.cause, 'Penyebab', { max: 1000 }),
    consequence: str(input.consequence, 'Dampak', { max: 1000 }),
    impactArea: input.impactArea, secondaryAreas: input.secondaryAreas || [], category: input.category,
    process: input.process || 'penagihan', ownerRole: input.ownerRole || 'manajer_unit', ownerName: input.ownerName || '',
    inherent: analysis.inherent, controls, residual: analysis.residual, warnings: analysis.warnings,
    evaluation: analysis.residual ? (analysis.residual.mustTreat ? 'Perlakuan wajib' : 'Diterima; pelihara pengendalian') : 'Peluang',
    treatment: input.treatment ? {
      option: TREATMENT_OPTIONS.some((t) => t.id === input.treatment.option) ? input.treatment.option : 'mengurangi_kemungkinan',
      plan: input.treatment.plan || '', owner: input.treatment.owner || '', deadline: input.treatment.deadline || '',
      cost: Number(input.treatment.cost || 0), expectedResidual: input.treatment.expectedResidual || null,
      secondaryRisk: input.treatment.secondaryRisk || '', progress: Number(input.treatment.progress || 0),
      status: input.treatment.status || 'direncanakan',
    } : null,
    priorityOverride: input.priorityOverride ?? null, priorityReason: input.priorityReason || '',
    notes: input.notes || '', status: input.status || 'aktif',
    updatedAt: nowIso(), updatedBy: ctx.uid, updatedByName: ctx.name || ctx.email,
  };
  if (doc.residual?.mustTreat) need(doc.treatment?.plan, 'Risiko di atas area penerimaan wajib memiliki rencana perlakuan.');
  if (doc.priorityOverride != null) need(doc.priorityReason, 'Pertimbangan pengurus atas prioritas wajib disertai alasan tertulis.');
  let ref;
  if (input.id) {
    ref = db.doc(`risks/${input.id}`);
    const old = await ref.get();
    need(old.exists, 'Risiko tidak ditemukan', 'not-found');
    await ref.collection('versions').add({ ...old.data(), versionedAt: nowIso(), changeNote: input.changeNote || '' });
    await ref.update({ ...doc, version: FieldValue.increment(1), review: null });
  } else {
    ref = db.collection('risks').doc();
    await ref.set({ ...doc, version: 1, createdAt: nowIso(), createdBy: ctx.uid, review: null });
  }
  if (doc.residual?.reportToSupervisor) {
    await notifyRoles(['pengawas'], { title: `Risiko ${doc.code} dilaporkan ke pengawas`, body: `${doc.event} — ${doc.residual.level}${doc.residual.safeguardApplied ? ' (aturan pengaman)' : ''}`, severity: 'warning', type: 'register', link: `/register?id=${ref.id}` });
  }
  await writeAudit({ actor: ctx, action: input.id ? 'risk.update' : 'risk.create', target: ref.path, details: { code: doc.code, residual: doc.residual?.score ?? null } });
  await emitEvent('risk.updated', { id: ref.id, code: doc.code, inherent: doc.inherent.score, residual: doc.residual?.score ?? null, level: doc.residual?.level ?? null }, piiKey);
  return { id: ref.id, analysis };
}

/** Reviu independen oleh pengawas (penyusun tidak menilai pekerjaannya sendiri). */
export async function reviewRisk(ctx, input) {
  const ref = db.doc(`risks/${str(input.id, 'id')}`);
  const r = await ref.get();
  need(r.exists, 'Risiko tidak ditemukan', 'not-found');
  need(r.data().updatedBy !== ctx.uid, 'Penyusun tidak boleh mereviu barisnya sendiri.', 'permission-denied');
  const review = { by: ctx.uid, byName: ctx.name || ctx.email, at: nowIso(), verdict: input.verdict === 'sesuai' ? 'sesuai' : 'perlu_perbaikan', note: str(input.note, 'Catatan reviu', { max: 2000 }) };
  await ref.update({ review });
  await writeAudit({ actor: ctx, action: 'risk.review', target: ref.path, details: { verdict: review.verdict } });
  return { ok: true };
}

export async function archiveRisk(ctx, input) {
  const ref = db.doc(`risks/${str(input.id, 'id')}`);
  await ref.update({ status: 'diarsipkan', archivedReason: str(input.reason, 'Alasan'), updatedBy: ctx.uid, updatedAt: nowIso() });
  await writeAudit({ actor: ctx, action: 'risk.archive', target: ref.path, details: { reason: input.reason } });
  return { ok: true };
}

export async function upsertKri(ctx, input) {
  const doc = {
    riskId: input.riskId || null, riskCode: input.riskCode || '',
    name: str(input.name, 'Nama indikator', { max: 200 }), measuredBy: input.measuredBy || 'manajer_unit',
    unit: input.unit || '', direction: input.direction === 'down' ? 'down' : 'up',
    safe: num(input.safe, 'Batas aman', { min: -1e12 }), warning: num(input.warning, 'Batas peringatan', { min: -1e12 }),
    kind: input.kind === 'tertinggal' ? 'tertinggal' : 'mendahului', frequency: input.frequency || 'mingguan',
    reportTo: input.reportTo || ['ketua_pengurus'], redReportTo: input.redReportTo || ['pengawas'],
    firstAction: input.firstAction || '', updatedAt: nowIso(), updatedBy: ctx.uid,
  };
  const ref = input.id ? db.doc(`kris/${input.id}`) : db.collection('kris').doc();
  await ref.set(doc, { merge: true });
  await writeAudit({ actor: ctx, action: 'kri.upsert', target: ref.path, details: { name: doc.name } });
  return { id: ref.id };
}

export async function recordKriReading(ctx, input) {
  const ref = db.doc(`kris/${str(input.kriId, 'Indikator')}`);
  const k = (await ref.get()).data();
  need(k, 'Indikator tidak ditemukan', 'not-found');
  const value = num(input.value, 'Nilai', { min: -1e12 });
  const zone = kriZone(k, value);
  const reading = { value, zone, period: input.period || nowIso().slice(0, 10), note: input.note || '', by: ctx.uid, at: nowIso() };
  await ref.collection('readings').add(reading);
  await ref.update({ lastValue: value, lastZone: zone, lastAt: reading.at });
  if (zone !== 'H') {
    await notifyRoles(zone === 'M' ? [...k.reportTo, ...k.redReportTo] : k.reportTo, {
      title: `IRU ${zone === 'M' ? 'MERAH' : 'KUNING'}: ${k.name}`, body: `Nilai ${value} ${k.unit}. Tindakan pertama: ${k.firstAction || '-'}`,
      severity: zone === 'M' ? 'critical' : 'warning', type: 'kri', link: '/register/kri',
    });
  }
  await writeAudit({ actor: ctx, action: 'kri.reading', target: ref.path, details: { value, zone } });
  return { zone };
}
