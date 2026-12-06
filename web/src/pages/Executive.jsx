import { useNavigate } from 'react-router-dom';
import { orderBy, limit, where } from 'firebase/firestore';
import { prioritize, escalationLag } from '@domain';
import { useDoc, useCollection } from '../lib/hooks.js';
import { Card, Kpi, LevelBadge, DataTable, Loading, Btn, useAction, ZoneBadge, Empty } from '../components/ui.jsx';
import { LimitTrend, RiskHeatmap, BandBars } from '../components/charts.jsx';
import { juta, pct, times, tglJam } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

export default function Executive() {
  const { role } = useAuth();
  const nav = useNavigate();
  const m = useDoc('metrics/current');
  const weekly = useCollection('limitReports', () => [orderBy('weekId', 'desc'), limit(12)]);
  const risks = useCollection('risks', () => [where('status', '==', 'aktif')]);
  const esc = useCollection('escalations', () => [orderBy('createdAt', 'desc'), limit(50)]);
  const findings = useCollection('findings');
  const rep = useCollection('reports', () => [where('type', '==', 'eksekutif'), orderBy('generatedAt', 'desc'), limit(1)]);
  const [run, busy] = useAction();
  if (m.loading) return <Loading />;
  const d = m.data;
  if (!d) return <Empty>Belum ada data.</Empty>;
  const ranked = prioritize(risks.data);
  const lags = esc.data.filter((e) => e.zone !== 'H').map((e) => escalationLag(e));
  const onTime = lags.length ? lags.filter((l) => !l.late).length / lags.length : null;
  const openFindings = findings.data.filter((f) => f.status !== 'selesai').length;
  const mustTreat = ranked.filter((r) => r.residual?.mustTreat);
  const avgProgress = mustTreat.length ? mustTreat.reduce((s, r) => s + (r.treatment?.progress || 0), 0) / mustTreat.length : null;
  const report = rep.data[0];
  return (
    <div className="stack">
      <div className="row between center">
        <div><h1>Dasbor eksekutif</h1><p className="muted">Untuk ketua pengurus, pengawas, dan Rapat Anggota — metrik kinerja & risiko real-time.</p></div>
        {can(role, ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit', 'pengawas']) && <Btn kind="primary" disabled={busy} onClick={() => run(() => rpc('reports.generate', { type: 'eksekutif', distribute: false }), 'Ringkasan eksekutif diperbarui')}>Perbarui ringkasan otomatis</Btn>}
      </div>
      <div className="grid kpis">
        <Kpi label="Zona portofolio" value={<ZoneBadge z={d.overallZone} />} sub={tglJam(d.updatedAt)} />
        <Kpi label="Piutang beredar" value={juta(d.limits.outstanding)} zone={d.effectiveZones.outstanding.effective} />
        <Kpi label="NPL > 14 hari" value={pct(d.limits.overdueRatio)} zone={d.effectiveZones.overdueRatio.effective} />
        <Kpi label="Cakupan kas" value={times(d.limits.cashCoverage)} zone={d.effectiveZones.cashCoverage.effective} />
        <Kpi label="Eskalasi tepat waktu" value={onTime == null ? '-' : pct(onTime, 0)} sub="tindakan pertama ≤ tenggat" />
        <Kpi label="Progres perlakuan risiko" value={avgProgress == null ? '-' : `${avgProgress.toFixed(0)}%`} sub={`${mustTreat.length} risiko wajib ditangani · ${openFindings} temuan terbuka`} />
      </div>
      <Card title="Ringkasan otomatis" subtitle={report ? `Disusun ${tglJam(report.generatedAt)} oleh ${report.generatedByName}` : 'Belum disusun'}>
        {report ? <ol className="summary">{report.summary.map((s, i) => <li key={i}>{s}</li>)}</ol> : <Empty>Tekan “Perbarui ringkasan otomatis”. Ringkasan juga disusun otomatis setiap tanggal 1.</Empty>}
      </Card>
      <div className="grid two">
        <Card title="Peta risiko register (inheren → residual)"><RiskHeatmap risks={ranked} onPick={(id) => nav(`/register?id=${id}`)} /></Card>
        <Card title="Prioritas risiko" subtitle="Urutan berlapis: tingkat → skor → dampak → kemungkinan → area → kategori → pertimbangan pengurus">
          <DataTable search={false} pageSize={8} rows={ranked} columns={[
            { label: '#', key: 'priority' }, { label: 'Kode', key: 'code' }, { label: 'Kejadian', key: 'event' },
            { label: 'Residual', value: (r) => r.residual?.score ?? '-', render: (r) => (r.residual ? <LevelBadge level={r.residual.level} note={`(${r.residual.score})`} /> : 'Peluang') },
            { label: 'Progres', value: (r) => r.treatment?.progress ?? '', render: (r) => (r.treatment ? `${r.treatment.progress || 0}%` : '-') },
          ]} onRow={(r) => nav(`/register?id=${r.id}`)} />
        </Card>
      </div>
      <div className="grid three">
        <Card title="Piutang beredar (12 minggu)"><LimitTrend rows={[...weekly.data].reverse()} indicator="outstanding" limits={d.limitsConfig} /></Card>
        <Card title="Rasio cakupan kas"><LimitTrend rows={[...weekly.data].reverse()} indicator="cashCoverage" limits={d.limitsConfig} /></Card>
        <Card title="Debitur per tingkat risiko gagal bayar (AI)"><BandBars bands={d.pdBands} /></Card>
      </div>
    </div>
  );
}
