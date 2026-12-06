import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { orderBy, limit } from 'firebase/firestore';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, Btn, Modal, ExportMenu, useAction, Field } from '../components/ui.jsx';
import { juta, pct, times, tglJam, tgl } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

const TYPES = { eksekutif: 'Ringkasan eksekutif', bulanan: 'Laporan risiko bulanan', mingguan: 'Laporan batas mingguan', umur_piutang: 'Umur piutang per warung', register: 'Register risiko', pengawasan: 'Laporan pengawasan' };

const COLS = {
  weekly: [{ label: 'Minggu', key: 'weekId' }, { label: 'Piutang beredar', value: (r) => juta(r.outstanding) }, { label: 'Lewat > 14 hari', value: (r) => pct(r.overdueRatio) }, { label: 'Cakupan kas', value: (r) => times(r.cashCoverage) }, { label: 'Zona', value: (r) => r.zones && typeof r.zones === 'object' ? Object.values(r.zones).join(', ') : r.zones }],
  risks: [{ label: '#', key: 'priority' }, { label: 'Kode', key: 'code' }, { label: 'Kejadian', key: 'event' }, { label: 'Pemilik', key: 'owner' }, { label: 'Inheren', key: 'inherent' }, { label: 'Residual', key: 'residual' }, { label: 'Tingkat', key: 'level' }, { label: 'Perlakuan', key: 'treatment' }, { label: 'Progres', key: 'progress' }],
  aging: [{ label: 'Kode', key: 'code' }, { label: 'Warung', key: 'name' }, { label: 'Segmen', key: 'segment' }, { label: 'Total', key: 'exposure' }, { label: 'Lewat 1–14', key: 'overdue1_14' }, { label: 'Lewat > 14', key: 'overdue14' }, { label: 'Hari lewat maks', key: 'maxDpd' }, { label: 'Batas', key: 'limit' }, { label: 'Risiko AI', key: 'riskBand' }],
  register: [{ label: '#', key: 'priority' }, { label: 'Kode', key: 'code' }, { label: 'Kejadian', key: 'event' }, { label: 'Penyebab', key: 'cause' }, { label: 'Dampak', key: 'consequence' }, { label: 'Area', key: 'impactArea' }, { label: 'Pemilik', key: 'ownerRole' }, { label: 'Inheren', value: (r) => r.inherent?.score }, { label: 'Residual', value: (r) => r.residual?.score ?? 'peluang' }, { label: 'Tingkat', value: (r) => r.residual?.level || '' }, { label: 'Perlakuan', value: (r) => r.treatment?.plan || '' }],
  findings: [{ label: 'Judul', key: 'title' }, { label: 'Kondisi', key: 'kondisi' }, { label: 'Kriteria', key: 'kriteria' }, { label: 'Sebab', key: 'sebab' }, { label: 'Akibat', key: 'akibat' }, { label: 'Rekomendasi', key: 'rekomendasi' }, { label: 'Status', key: 'status' }, { label: 'Batas waktu', key: 'deadline' }],
};

export default function Reports() {
  const { role } = useAuth();
  const [params] = useSearchParams();
  const reports = useCollection('reports', () => [orderBy('generatedAt', 'desc'), limit(100)]);
  const [type, setType] = useState('eksekutif');
  const [open, setOpen] = useState(null);
  const [run, busy] = useAction();
  useEffect(() => { const id = params.get('id'); if (id) setOpen(id); }, [params]);
  const cur = reports.data.find((r) => r.id === open);
  return (
    <div className="stack">
      <h1>Laporan & ekspor</h1>
      <Card title="Susun laporan" subtitle="Laporan juga disusun otomatis: mingguan (Sabtu 18.00), bulanan & eksekutif (tanggal 1). Ekspor CSV/XLSX/PDF/JSON menyertakan hash SHA-256 dan tercatat di log audit.">
        <div className="row gap center wrap">
          <Field label="Jenis laporan"><select value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          {can(role, ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit', 'pengawas']) && <>
            <Btn kind="primary" disabled={busy} onClick={async () => { const r = await run(() => rpc('reports.generate', { type }), 'Laporan tersusun'); if (r) setOpen(r.id); }}>Susun</Btn>
            <Btn disabled={busy} onClick={() => run(() => rpc('reports.generate', { type, distribute: true }), 'Laporan tersusun & didistribusikan ke penerima')}>Susun & kirim ke penerima</Btn></>}
        </div>
      </Card>
      <Card title="Arsip laporan">
        <DataTable rows={reports.data} onRow={(r) => setOpen(r.id)} columns={[{ label: 'Disusun', value: (r) => tglJam(r.generatedAt) }, { label: 'Jenis', value: (r) => TYPES[r.type] }, { label: 'Periode', key: 'period' }, { label: 'Oleh', key: 'generatedByName' }]} />
      </Card>
      {cur && <Modal wide title={`${cur.title} — ${tgl(cur.generatedAt)}`} onClose={() => setOpen(null)}><ReportView r={cur} /></Modal>}
    </div>
  );
}

function Section({ title, rows, cols, dataset, summary, reportTitle }) {
  if (!rows?.length) return null;
  return <><div className="row between center"><h4>{title}</h4><ExportMenu rows={rows} columns={cols} title={reportTitle} dataset={dataset} summary={summary} /></div><DataTable search={false} rows={rows} columns={cols} pageSize={15} /></>;
}

function ReportView({ r }) {
  return (
    <div className="stack print">
      {r.summary && <><h4>Ringkasan otomatis</h4><ol className="summary">{r.summary.map((s, i) => <li key={i}>{s}</li>)}</ol></>}
      {r.kpi && <table className="kv"><tbody><tr><th>Piutang beredar</th><td>{juta(r.kpi.outstanding)}</td><th>Lewat &gt; 14 hari</th><td>{pct(r.kpi.overdueRatio)}</td></tr><tr><th>Cakupan kas</th><td>{times(r.kpi.cashCoverage)}</td><th>Zona</th><td>{r.kpi.overallZone}</td></tr><tr><th>Perkiraan kerugian</th><td>{juta(r.kpi.expectedLoss)}</td><th>Jatuh tempo 7 hari</th><td>{juta(r.kpi.dueNext7Days)}</td></tr></tbody></table>}
      <Section title="Tren batas mingguan" rows={r.weekly || (r.type === 'mingguan' ? r.rows : null)} cols={COLS.weekly} dataset={`laporan_${r.type}_batas`} summary={r.summary} reportTitle={r.title} />
      <Section title="Prioritas risiko" rows={r.risks} cols={COLS.risks} dataset={`laporan_${r.type}_risiko`} summary={r.summary} reportTitle={r.title} />
      {r.type === 'umur_piutang' && <Section title="Umur piutang" rows={r.rows} cols={COLS.aging} dataset="laporan_umur_piutang" reportTitle={r.title} />}
      {r.type === 'register' && <Section title="Register" rows={r.rows} cols={COLS.register} dataset="laporan_register" reportTitle={r.title} />}
      {r.type === 'pengawasan' && <Section title="Temuan" rows={r.rows} cols={COLS.findings} dataset="laporan_pengawasan" reportTitle={r.title} />}
      <Btn kind="ghost" onClick={() => window.print()}>Cetak</Btn>
    </div>
  );
}
