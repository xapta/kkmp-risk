/**
 * Tata kelola risiko: posisi kas, kapasitas (Tabel IV.2), laporan batas mingguan (Tabel VI.2),
 * buku eskalasi (Tabel IV.7), temuan pengawas (Tabel V.4).
 */
import { db, FieldValue } from '../lib/firebase.js';
import { writeAudit } from '../lib/audit.js';
import { notifyRoles } from '../lib/notify.js';
import { emitEvent } from '../lib/webhooks.js';
import { recomputePortfolio, getLimits } from '../lib/metrics.js';
import {
  computeCapacity, buildEscalation, ESCALATION_MATRIX, INDICATORS, effectiveZones, worstZone, formatJuta, FINDING_FIELDS, FINDING_STATUS,
} from '../domain/index.js';
import { need, num, str, nowIso, fail } from './_util.js';

export async function updateCashPosition(ctx, input) {
  const data = {
    cash: num(input.cash, 'Kas dan setara kas'),
    stockPurchases2w: num(input.stockPurchases2w, 'Pembelian stok dua minggu'),
    installmentMonth: num(input.installmentMonth, 'Angsuran bulan berjalan'),
    asOf: input.asOf || nowIso().slice(0, 10), updatedAt: nowIso(), updatedBy: ctx.uid,
  };
  await db.doc('settings/cashPosition').set(data);
  await db.collection('settings').doc('cashPosition').collection('history').add(data);
  await writeAudit({ actor: ctx, action: 'cash.update', target: 'settings/cashPosition', details: data });
  await recomputePortfolio();
  return { ok: true };
}

export async function computeCapacitySnapshot(ctx, input) {
  const inputs = {
    cash: num(input.cash, 'Kas'), monthlyOpex: num(input.monthlyOpex, 'Biaya operasional'),
    monthlyInstallment: num(input.monthlyInstallment, 'Angsuran'), unusedFacility: num(input.unusedFacility, 'Sisa fasilitas'),
    equity: num(input.equity, 'Modal sendiri'), simpananPokok: num(input.simpananPokok, 'Simpanan pokok'),
  };
  const L = await getLimits();
  const result = computeCapacity(inputs, L);
  const period = input.period || nowIso().slice(0, 7);
  await db.doc(`capacity/${period}`).set({ period, inputs, result, limits: { appetite: L.appetite, tolerance: L.tolerance }, computedBy: ctx.uid, computedAt: nowIso() });
  if (!result.healthy) {
    await notifyRoles(['ketua_pengurus', 'pengurus_usaha', 'pengawas'], {
      title: 'Kalibrasi batas perlu ditinjau', severity: 'critical', type: 'kapasitas',
      body: `Kapasitas ${period}: ${result.checks.filter((c) => !c.ok).map((c) => c.text).join('; ')}. ${ESCALATION_MATRIX.PERUBAHAN.action} kepada Rapat Anggota.`,
      link: '/tata-kelola/batas',
    });
  }
  await writeAudit({ actor: ctx, action: 'capacity.compute', target: `capacity/${period}`, details: { liquidity: result.liquidityCapacity, capital: result.capitalCapacity } });
  return { period, ...result };
}

const isoWeek = (d) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - y) / 86400000 + 1) / 7)).padStart(2, '0')}`;
};

/** Laporan batas mingguan + eskalasi otomatis. Dipanggil jadwal akhir minggu atau manual oleh bendahara. */
export async function runWeeklyLimitReport(ctx = { uid: 'system', role: 'system' }, { now = new Date(), piiKey } = {}) {
  const m = await recomputePortfolio({ now });
  const L = await getLimits();
  const weekId = isoWeek(now);
  const histSnap = await db.collection('limitReports').where('weekId', '<', weekId).orderBy('weekId', 'desc').limit(6).get();
  const history = histSnap.docs.map((d) => d.data()).reverse();
  const eff = effectiveZones([...history.map((h) => ({ zones: h.zones })), { zones: m.limits.zones }], L);
  const prev = history[history.length - 1];
  const report = {
    weekId, weekEnd: now.toISOString(),
    outstanding: m.limits.outstanding, overdueRatio: m.limits.overdueRatio, cashCoverage: m.limits.cashCoverage,
    zones: m.limits.zones, effectiveZones: eff, overallZone: worstZone(Object.values(eff).map((z) => z.effective)),
    concentrationBreaches: m.concentrationBreaches, leadingKri: m.leadingKri,
    cash: m.cash, generatedBy: ctx.uid, generatedAt: nowIso(),
  };
  await db.doc(`limitReports/${weekId}`).set(report);

  const created = [];
  for (const ind of INDICATORS.filter((i) => i.id !== 'tempoNoHistory')) {
    const z = eff[ind.id];
    const open = await db.collection('escalations').where('indicator', '==', ind.id).where('status', 'in', ['terbuka', 'ditindaklanjuti']).get();
    const openSame = open.docs.find((d) => d.data().zone === z.effective);
    if ((z.effective === 'K' || z.effective === 'M') && !openSame) {
      const esc = buildEscalation({ indicator: ind.id, zone: z.effective, value: m.limits[ind.id], weekId, now, durationBreach: z.durationBreach });
      esc.indicatorName = ind.name;
      const ref = await db.collection('escalations').add({ ...esc, actions: [], createdAtTs: FieldValue.serverTimestamp() });
      created.push(ref.id);
      const rule = ESCALATION_MATRIX[z.effective];
      await notifyRoles([...rule.notify, ...(rule.cc || [])], {
        title: `Zona ${rule.label.toUpperCase()}: ${ind.name}${z.durationBreach ? ' (kuning > 2 minggu)' : ''}`,
        body: `Nilai ${fmtVal(ind.id, m.limits[ind.id])} (minggu ${weekId}). Tindakan wajib: ${rule.action}. Batas waktu ${rule.deadlineDays} hari.`,
        severity: z.effective === 'M' ? 'critical' : 'warning', type: 'eskalasi', link: `/tata-kelola/eskalasi?id=${ref.id}`, ref: ref.path,
      });
      await emitEvent('escalation.created', { id: ref.id, indicator: ind.id, zone: z.effective, value: m.limits[ind.id], weekId }, piiKey);
    }
    // Eskalasi kuning memenuhi syarat selesai bila hijau dua minggu berturut-turut
    if (z.effective === 'H' && prev && prev.effectiveZones?.[ind.id]?.effective === 'H') {
      for (const d of open.docs.filter((x) => x.data().zone === 'K')) {
        await d.ref.update({ status: 'selesai', closedAt: nowIso(), closedReason: 'Indikator hijau dua minggu berturut-turut' });
      }
    }
    if (prev && prev.effectiveZones?.[ind.id]?.effective !== z.effective) {
      await emitEvent('limit.zone_changed', { indicator: ind.id, from: prev.effectiveZones?.[ind.id]?.effective, to: z.effective, weekId }, piiKey);
    }
  }
  // Zona merah → tempo baru dihentikan (flag dibaca saat mengusulkan tempo)
  const flags = (await db.doc('settings/flags').get()).data() || {};
  const frozen = report.overallZone === 'M';
  await db.doc('settings/flags').set({ tempoFrozen: frozen, frozenSince: frozen ? (flags.frozenSince || nowIso()) : null, updatedAt: nowIso() }, { merge: true });
  // Pelampauan konsentrasi per warung dicatat di buku eskalasi minggu yang sama
  for (const b of m.concentrationBreaches) {
    const ex = await db.collection('escalations').where('indicator', '==', 'konsentrasi').where('debtorId', '==', b.id).where('status', 'in', ['terbuka', 'ditindaklanjuti']).limit(1).get();
    if (ex.empty) {
      await db.collection('escalations').add({
        indicator: 'konsentrasi', indicatorName: `Konsentrasi per warung — ${b.name}`, debtorId: b.id, zone: 'K',
        value: b.exposure, limit: b.limit, weekId, notify: ['pengurus_usaha'], cc: ['pengawas'],
        requiredAction: 'Keputusan bersyarat pengurus atau penagihan sampai di bawah batas', closeWhen: 'Eksposur ≤ batas konsentrasi',
        deadline: new Date(now.getTime() + 7 * 86400000).toISOString(), status: 'terbuka', createdAt: nowIso(), actions: [],
      });
    }
  }
  await writeAudit({ actor: ctx, action: 'limits.weekly_report', target: `limitReports/${weekId}`, details: { zones: report.zones, overall: report.overallZone } });
  return { weekId, overallZone: report.overallZone, escalationsCreated: created.length };
}

const fmtVal = (id, v) => (id === 'outstanding' ? formatJuta(v) : id === 'overdueRatio' ? `${(v * 100).toFixed(1)}%` : `${(v ?? 0).toFixed(2)} kali`);

/** Tindakan atas entri buku eskalasi. */
export async function actOnEscalation(ctx, input) {
  const ref = db.doc(`escalations/${str(input.id, 'id')}`);
  const snap = await ref.get();
  need(snap.exists, 'Eskalasi tidak ditemukan', 'not-found');
  const esc = snap.data();
  const allowed = new Set([...(esc.notify || []), 'ketua_pengurus', 'bendahara']);
  if (!allowed.has(ctx.role)) fail('permission-denied', 'Peran Anda tidak termasuk penerima eskalasi ini.');
  const kind = input.kind;
  need(['tindakan', 'keputusan', 'tutup'].includes(kind), 'Jenis tindakan tidak valid');
  const note = str(input.note, 'Uraian tindakan / keputusan', { max: 2000 });
  const entry = { kind, note, by: ctx.uid, byName: ctx.name || ctx.email, role: ctx.role, at: nowIso(), minutesRef: input.minutesRef || null };
  const patch = { actions: FieldValue.arrayUnion(entry), updatedBy: ctx.uid };
  if (!esc.firstActionAt) patch.firstActionAt = entry.at;
  if (esc.status === 'terbuka') patch.status = 'ditindaklanjuti';
  if (kind === 'tutup') {
    if (esc.zone === 'M') need(input.minutesRef, 'Penutupan zona merah wajib dinyatakan rapat pengurus (nomor notulen).');
    patch.status = 'selesai'; patch.closedAt = entry.at; patch.closedReason = note;
  }
  await ref.update(patch);
  await writeAudit({ actor: ctx, action: `escalation.${kind}`, target: ref.path, details: { note: note.slice(0, 200) } });
  return { ok: true };
}

/* ------------------------- Temuan pengawas (lini ketiga) ------------------------- */

export async function createFinding(ctx, input) {
  const f = {};
  for (const fld of FINDING_FIELDS) f[fld.id] = str(input[fld.id], fld.name, { max: 3000 });
  const ref = await db.collection('findings').add({
    ...f, title: str(input.title, 'Judul temuan', { max: 200 }), area: input.area || 'piutang',
    responsibleRole: input.responsibleRole || 'manajer_unit', deadline: str(input.deadline, 'Batas waktu tindak lanjut'),
    riskId: input.riskId || null, status: 'belum_ditindaklanjuti', unchangedReports: 0, responses: [],
    createdBy: ctx.uid, createdByName: ctx.name || ctx.email, createdAt: nowIso(), updatedBy: ctx.uid,
  });
  await notifyRoles([input.responsibleRole || 'manajer_unit', 'ketua_pengurus'], {
    title: `Temuan pengawas: ${f.kondisi.slice(0, 60)}`, body: `Rekomendasi: ${f.rekomendasi}`, severity: 'warning', type: 'temuan', link: `/tata-kelola/pengawasan?id=${ref.id}`,
  });
  await writeAudit({ actor: ctx, action: 'finding.create', target: ref.path, details: { title: input.title } });
  return { id: ref.id };
}

/** Lini pertama menanggapi & melaporkan status; pengawas memverifikasi. */
export async function updateFinding(ctx, input) {
  const ref = db.doc(`findings/${str(input.id, 'id')}`);
  const snap = await ref.get();
  need(snap.exists, 'Temuan tidak ditemukan', 'not-found');
  const status = input.status;
  need(FINDING_STATUS.includes(status), 'Status tidak valid');
  const isSupervisor = ctx.role === 'pengawas';
  if (!isSupervisor && status === 'selesai') {
    // lini pertama boleh mengusulkan selesai; pengawas yang menyatakan selesai
    input.status = 'sedang_berjalan';
    input.note = `[Diusulkan selesai] ${input.note || ''}`;
  }
  const entry = { by: ctx.uid, byName: ctx.name || ctx.email, role: ctx.role, note: str(input.note, 'Tanggapan', { max: 2000 }), status: input.status, at: nowIso() };
  await ref.update({ status: input.status, responses: FieldValue.arrayUnion(entry), lastChangeAt: entry.at, unchangedReports: 0, updatedBy: ctx.uid, ...(isSupervisor && status === 'selesai' ? { verifiedBy: ctx.uid, verifiedAt: entry.at } : {}) });
  await writeAudit({ actor: ctx, action: 'finding.update', target: ref.path, details: { status: input.status } });
  return { ok: true };
}
