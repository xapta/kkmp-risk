/**
 * Pelaporan: laporan batas mingguan, laporan risiko bulanan, ringkasan eksekutif otomatis,
 * umur piutang, dan laporan pengawasan (temuan & tindak lanjut). Data disimpan di koleksi reports
 * agar dapat diekspor (CSV/XLSX/PDF/JSON) oleh peran yang berwenang dan diaudit.
 */
import { db } from '../lib/firebase.js';
import { writeAudit } from '../lib/audit.js';
import { emitEvent } from '../lib/webhooks.js';
import { notifyRoles } from '../lib/notify.js';
import { recomputePortfolio } from '../lib/metrics.js';
import { prioritize, formatJuta, ESCALATION_MATRIX, staleFinding, BAND_LABEL } from '../domain/index.js';
import { need, nowIso } from './_util.js';

const ZN = { H: 'hijau', K: 'kuning', M: 'merah' };
const pct = (v) => `${((v || 0) * 100).toFixed(1)}%`;

async function gather() {
  const [m, risks, escalations, findings, reports, ctxDoc] = await Promise.all([
    recomputePortfolio(),
    db.collection('risks').where('status', '==', 'aktif').get(),
    db.collection('escalations').where('status', 'in', ['terbuka', 'ditindaklanjuti']).get(),
    db.collection('findings').get(),
    db.collection('limitReports').orderBy('weekId', 'desc').limit(8).get(),
    db.doc('riskContext/current').get(),
  ]);
  return {
    m,
    risks: prioritize(risks.docs.map((d) => ({ id: d.id, ...d.data() }))),
    escalations: escalations.docs.map((d) => ({ id: d.id, ...d.data() })),
    findings: findings.docs.map((d) => ({ id: d.id, ...d.data() })),
    weekly: reports.docs.map((d) => d.data()).reverse(),
    context: ctxDoc.exists ? ctxDoc.data() : null,
  };
}

/** Ringkasan naratif otomatis — seimbang (kabar baik dan buruk), relevan, dan mudah dipahami (Bab V.D.4). */
export function narrative({ m, risks, escalations, findings, weekly }) {
  const L = m.limits; const z = m.effectiveZones;
  const lines = [];
  lines.push(`Per ${new Date(m.updatedAt).toLocaleDateString('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' })}, piutang beredar ${formatJuta(L.outstanding)} (zona ${ZN[z.outstanding.effective]}), rasio piutang lewat jatuh tempo > 14 hari ${pct(L.overdueRatio)} (zona ${ZN[z.overdueRatio.effective]}), dan rasio cakupan kas ${L.cashCoverage != null ? L.cashCoverage.toFixed(2) + ' kali' : 'belum diisi'} (zona ${ZN[z.cashCoverage.effective]}).`);
  if (weekly.length >= 2) {
    const a = weekly[weekly.length - 2]; const b = weekly[weekly.length - 1];
    const dir = b.outstanding > a.outstanding ? 'naik' : b.outstanding < a.outstanding ? 'turun' : 'tetap';
    lines.push(`Dibanding minggu sebelumnya, piutang beredar ${dir} ${formatJuta(Math.abs(b.outstanding - a.outstanding))}; arah tiga batas perlu dibaca sebagai tren, bukan angka tunggal.`);
  }
  const durational = Object.entries(z).filter(([, v]) => v.durationBreach);
  if (durational.length) lines.push(`Perhatian: ${durational.length} batas sudah kuning lebih dari dua minggu berturut-turut dan diperlakukan sebagai merah.`);
  if (m.overallZone === 'M') lines.push(`Karena ada batas merah, ${ESCALATION_MATRIX.M.action.toLowerCase()} — wajib ditindaklanjuti rapat pengurus paling lambat 3 hari.`);
  if (m.concentrationBreaches.length) lines.push(`${m.concentrationBreaches.length} warung melewati batas konsentrasi: ${m.concentrationBreaches.slice(0, 3).map((b) => `${b.name} (${formatJuta(b.exposure)} > ${formatJuta(b.limit)})`).join(', ')}.`);
  if (m.leadingKri.tempoNoHistory30d > 0) lines.push(`KRI mendahului: ${m.leadingKri.tempoNoHistory30d} tempo baru dalam 30 hari diberikan tanpa pemeriksaan riwayat bayar — kualitas piutang berpotensi memburuk dalam beberapa minggu.`);
  const hi = (m.pdBands.tinggi || 0) + (m.pdBands.sangat_tinggi || 0);
  lines.push(hi ? `Model prediktif menandai ${hi} debitur berisiko tinggi gagal bayar; perkiraan kerugian (PD × eksposur) ${formatJuta(m.portfolio.expectedLoss)}.` : 'Model prediktif tidak menandai debitur berisiko tinggi saat ini.');
  const overdueEsc = escalations.filter((e) => !e.firstActionAt && new Date(e.deadline) < new Date());
  lines.push(`${escalations.length} eskalasi terbuka${overdueEsc.length ? `, ${overdueEsc.length} di antaranya melewati batas waktu tanpa tindakan tercatat` : ''}.`);
  const main = risks.filter((r) => r.residual?.mustTreat);
  lines.push(`Register: ${risks.length} risiko aktif, ${main.length} memerlukan perlakuan. Prioritas teratas: ${main.slice(0, 3).map((r) => `${r.code} (${r.residual.level}, skor ${r.residual.score})`).join(', ') || '-'}.`);
  const stale = findings.filter(staleFinding);
  const openF = findings.filter((f) => f.status !== 'selesai');
  lines.push(`Pengawasan: ${openF.length} temuan belum selesai${stale.length ? `, ${stale.length} tidak berubah status selama dua kali laporan (perlu dibawa ke meja pengambil keputusan)` : ''}.`);
  if (m.overallZone === 'H' && !hi && !m.concentrationBreaches.length) lines.push('Secara umum, risiko piutang berada dalam selera risiko koperasi.');
  return lines;
}

export async function generateReport(ctx, input, { piiKey } = {}) {
  const type = input.type || 'eksekutif';
  need(['eksekutif', 'bulanan', 'mingguan', 'umur_piutang', 'pengawasan', 'register'].includes(type), 'Jenis laporan tidak dikenal');
  const g = await gather();
  const { m } = g;
  const debtorsSnap = await db.collection('debtors').where('archived', '==', false).get();
  const debtors = debtorsSnap.docs.map((d) => {
    const x = d.data();
    return { code: x.code, name: x.name, segment: x.segment, exposure: x.exposure || 0, overdue1_14: x.overdue1_14 || 0, overdue14: x.overdue14 || 0, maxDpd: x.maxDpd || 0, limit: x.limit || 0, pd: x.pd, riskBand: x.riskBand ? BAND_LABEL[x.riskBand] : '-' };
  }).sort((a, b) => b.exposure - a.exposure);

  const base = { type, generatedAt: nowIso(), generatedBy: ctx.uid, generatedByName: ctx.name || ctx.email || 'sistem', period: input.period || nowIso().slice(0, 7) };
  let report;
  if (type === 'eksekutif' || type === 'bulanan') {
    report = {
      ...base, title: type === 'eksekutif' ? 'Ringkasan Eksekutif Risiko Piutang' : 'Laporan Risiko Bulanan',
      summary: narrative(g),
      kpi: { outstanding: m.limits.outstanding, overdueRatio: m.limits.overdueRatio, cashCoverage: m.limits.cashCoverage, overallZone: m.overallZone, expectedLoss: m.portfolio.expectedLoss, activeDebtors: m.portfolio.activeDebtors, dueNext7Days: m.portfolio.dueNext7Days },
      weekly: g.weekly.map((w) => ({ weekId: w.weekId, outstanding: w.outstanding, overdueRatio: w.overdueRatio, cashCoverage: w.cashCoverage, zones: Object.values(w.zones).join(', ') })),
      risks: g.risks.map((r) => ({ priority: r.priority, code: r.code, event: r.event, owner: r.ownerRole, inherent: r.inherent?.score, residual: r.residual?.score ?? null, level: r.residual?.level || 'Peluang', treatment: r.treatment?.plan || '', progress: r.treatment?.progress ?? null })),
      escalations: g.escalations.map((e) => ({ indicator: e.indicatorName || e.indicator, zone: e.zone, deadline: e.deadline, status: e.status, firstActionAt: e.firstActionAt || null })),
      watchlist: m.watchlist,
    };
  } else if (type === 'mingguan') {
    report = { ...base, title: 'Laporan Batas Mingguan', rows: g.weekly, current: m.limits, effectiveZones: m.effectiveZones };
  } else if (type === 'umur_piutang') {
    report = { ...base, title: 'Laporan Umur Piutang per Warung', rows: debtors, totals: m.portfolio };
  } else if (type === 'register') {
    report = { ...base, title: 'Register Risiko', context: g.context, rows: g.risks };
  } else {
    report = { ...base, title: 'Laporan Pengawasan (Lini Ketiga)', rows: g.findings, escalations: g.escalations };
  }
  const ref = await db.collection('reports').add(report);
  await writeAudit({ actor: ctx, action: 'report.generate', target: ref.path, details: { type } });
  await emitEvent('report.generated', { id: ref.id, type }, piiKey);
  if (input.distribute) {
    await notifyRoles(type === 'eksekutif' ? ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'pengawas'] : ['ketua_pengurus', 'bendahara'], {
      title: report.title, body: (report.summary || []).slice(0, 3).join(' '), severity: m.overallZone === 'M' ? 'critical' : 'warning', type: 'laporan', link: `/laporan?id=${ref.id}`,
    });
  }
  return { id: ref.id };
}
