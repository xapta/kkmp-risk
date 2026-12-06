import { Link } from 'react-router-dom';
import { orderBy, limit, where } from 'firebase/firestore';
import { useDoc, useCollection } from '../lib/hooks.js';
import { Card, Kpi, ZoneBadge, BandBadge, DataTable, Loading, Empty, Btn, useAction } from '../components/ui.jsx';
import { LimitTrend, AgingBars, ExposureBars } from '../components/charts.jsx';
import { juta, pct, times, tgl, tglJam, ROLE_LABEL } from '../lib/format.js';
import { useAuth, can } from '../lib/auth.jsx';
import { rpc } from '../lib/firebase.js';

export default function Dashboard() {
  const { role } = useAuth();
  const m = useDoc('metrics/current');
  const weekly = useCollection('limitReports', () => [orderBy('weekId', 'desc'), limit(12)]);
  const esc = useCollection('escalations', () => [where('status', 'in', ['terbuka', 'ditindaklanjuti'])]);
  const outbox = useCollection('outbox', () => [orderBy('createdAt', 'desc'), limit(8)]);
  const [run, busy] = useAction();
  if (m.loading) return <Loading />;
  const d = m.data;
  if (!d) return <Card title="Belum ada metrik"><Empty>Metrik dihitung otomatis saat piutang pertama dicatat.</Empty></Card>;
  const L = d.limitsConfig; const z = d.effectiveZones; const lim = d.limits;
  const rows = [...weekly.data].reverse();
  const durNote = (k) => (z[k]?.durationBreach ? `kuning ${z[k].consecutiveYellow} minggu → merah` : z[k]?.raw !== z[k]?.effective ? '' : null);
  return (
    <div className="stack">
      <div className="row between center">
        <div><h1>Dasbor operasional</h1><p className="muted">Tiga batas risiko piutang & kas (Tabel IV.4) dibaca bersama, bukan sebagai satu skor.</p></div>
        {can(role, ['bendahara', 'ketua_pengurus']) && <div className="row gap-s"><Btn disabled={busy} onClick={() => run(() => rpc('monitoring.runDaily'), 'Pemantauan harian dijalankan: pengingat debitur, janji bayar, eskalasi, skor AI')}>Jalankan pemantauan harian</Btn><Btn kind="primary" disabled={busy} onClick={() => run(() => rpc('limits.weeklyReport'), 'Laporan batas mingguan disusun; eskalasi dibuat otomatis bila perlu')}>Susun laporan batas minggu ini</Btn></div>}
      </div>
      {d.overallZone === 'M' && <div className="alert critical"><b>Zona merah.</b> Sesuai matriks eskalasi: tempo baru dihentikan, rencana pemulihan kas, rapat pengurus paling lambat 3 hari (salinan ke pengawas).</div>}
      <div className="grid kpis">
        <Kpi label="Piutang beredar" value={juta(lim.outstanding)} zone={z.outstanding.effective} sub={`selera ${juta(L.appetite, 0)} · toleransi ${juta(L.tolerance, 0)}`} />
        <Kpi label="Lewat jatuh tempo > 14 hari" value={pct(lim.overdueRatio)} zone={z.overdueRatio.effective} sub={durNote('overdueRatio') || `${juta(d.portfolio.overdue14)} dari total`} />
        <Kpi label="Rasio cakupan kas" value={times(lim.cashCoverage)} zone={z.cashCoverage.effective} sub={durNote('cashCoverage') || `kas ${juta(d.cash?.cash)}`} />
        <Kpi label="KRI mendahului" value={d.leadingKri.tempoNoHistory30d} sub="tempo tanpa cek riwayat bayar (30 hr)" zone={d.leadingKri.tempoNoHistory30d > 2 ? 'M' : d.leadingKri.tempoNoHistory30d > 0 ? 'K' : 'H'} />
        <Kpi label="Jatuh tempo 7 hari" value={juta(d.portfolio.dueNext7Days)} sub={`${d.portfolio.overdueInvoices} piutang telah lewat`} />
        <Kpi label="Perkiraan kerugian (AI)" value={juta(d.portfolio.expectedLoss)} sub="Σ PD × eksposur" />
      </div>
      <Card title="Arah tiga batas mingguan" subtitle="Titik berwarna = zona efektif minggu itu (kuning > 2 minggu berturut-turut diperlakukan merah). Bacalah sebagai tren.">
        {rows.length ? (
          <div className="grid three">
            <div><h4>Piutang beredar</h4><LimitTrend rows={rows} indicator="outstanding" limits={L} /></div>
            <div><h4>Rasio lewat jatuh tempo &gt; 14 hari</h4><LimitTrend rows={rows} indicator="overdueRatio" limits={L} /></div>
            <div><h4>Rasio cakupan kas</h4><LimitTrend rows={rows} indicator="cashCoverage" limits={L} /></div>
          </div>
        ) : <Empty>Belum ada laporan batas mingguan.</Empty>}
      </Card>
      <div className="grid two">
        <Card title="Umur piutang portofolio" subtitle={`${d.portfolio.activeInvoices} piutang aktif · ${d.portfolio.activeDebtors} warung`}><AgingBars buckets={d.portfolio.buckets} /></Card>
        <Card title="Eksposur 10 warung terbesar vs batas konsentrasi" subtitle={`${d.concentrationBreaches.length} warung melewati batas (merah)`}><ExposureBars rows={d.topDebtors} /></Card>
      </div>
      <div className="grid two">
        <Card title="Daftar pantau (peringatan dini)" subtitle="Debitur dengan probabilitas gagal bayar tinggi atau lewat > 14 hari">
          <DataTable search={false} pageSize={8} rows={d.watchlist} columns={[
            { label: 'Warung', key: 'name', render: (r) => <Link to={`/debitur/${r.id}`}>{r.name}</Link> },
            { label: 'Eksposur', key: 'exposure', align: 'right', render: (r) => juta(r.exposure) },
            { label: 'Hari lewat', key: 'maxDpd', align: 'right' },
            { label: 'Risiko AI', key: 'pd', render: (r) => <BandBadge band={r.riskBand} pd={r.pd} /> },
          ]} empty="Tidak ada debitur dalam daftar pantau." />
        </Card>
        <Card title="Eskalasi terbuka" actions={<Link to="/tata-kelola/eskalasi">Buku eskalasi →</Link>}>
          {esc.data.length ? (
            <ul className="list">{esc.data.map((e) => (
              <li key={e.id}><ZoneBadge z={e.zone} small /> <b>{e.indicatorName || e.indicator}</b>
                <div className="small muted">Tenggat {tgl(e.deadline)} · {e.requiredAction} · kepada {(e.notify || []).map((r) => ROLE_LABEL[r] || r).join(', ')}{!e.firstActionAt && new Date(e.deadline) < new Date() && <b className="danger"> · terlambat tanpa tindakan</b>}</div>
              </li>))}</ul>
          ) : <Empty>Tidak ada eskalasi terbuka.</Empty>}
        </Card>
      </div>
      <Card title="Notifikasi otomatis ke debitur (terbaru)" actions={<Link to="/notifikasi">Semua →</Link>}>
        <DataTable search={false} pageSize={8} rows={outbox.data} columns={[
          { label: 'Waktu', value: (r) => tglJam(r.createdAt) },
          { label: 'Kanal', key: 'channel' }, { label: 'Tujuan', key: 'toMasked' },
          { label: 'Jenis', key: 'template' }, { label: 'Status', key: 'status' },
          { label: 'Pesan', key: 'body', render: (r) => <span className="small">{r.body}</span> },
        ]} />
      </Card>
    </div>
  );
}
