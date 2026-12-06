import { Link } from 'react-router-dom';
import { where, orderBy, limit } from 'firebase/firestore';
import { FEATURES, PRIOR_MODEL, recommendation } from '@domain';
import { useCollection, useDoc } from '../lib/hooks.js';
import { Card, DataTable, BandBadge, Btn, Kpi, useAction } from '../components/ui.jsx';
import { BandBars } from '../components/charts.jsx';
import { juta, tglJam, pct } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

export default function Prediction() {
  const { role } = useAuth();
  const debtors = useCollection('debtors', () => [where('archived', '==', false)]);
  const model = useDoc('models/defaultRisk');
  const runs = useCollection('predictionRuns', () => [orderBy('at', 'desc'), limit(1)]);
  const m = useDoc('metrics/current');
  const [run, busy] = useAction();
  const mdl = model.data || PRIOR_MODEL;
  const rows = [...debtors.data].sort((a, b) => (b.pd || 0) - (a.pd || 0));
  return (
    <div className="stack">
      <div className="row between center">
        <div><h1>Analisis prediktif gagal bayar</h1><p className="muted">Peringatan dini berbasis model pembelajaran mesin (regresi logistik) yang dilatih dari riwayat piutang koperasi sendiri. Model memberi sinyal <b>kapan</b> intervensi perlu — keputusan tetap pada pemilik risiko.</p></div>
        <div className="row gap-s">
          {can(role, ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit', 'pengawas']) && <Btn disabled={busy} onClick={() => run(() => rpc('prediction.run'), 'Seluruh debitur dinilai ulang')}>Nilai ulang sekarang</Btn>}
          {can(role, ['ketua_pengurus', 'bendahara']) && <Btn kind="primary" disabled={busy} onClick={() => run(() => rpc('prediction.train'), (r) => (r.trained ? `Model baru diadopsi. AUC holdout ${r.holdout.auc?.toFixed(3)} (sebelumnya ${r.previous.auc?.toFixed(3) ?? '-'}), ${r.samples} sampel.` : r.reason || `Model baru tidak lebih baik (AUC ${r.holdout?.auc?.toFixed(3)}); model lama dipertahankan.`))}>Latih ulang model</Btn>}
        </div>
      </div>
      <div className="grid kpis">
        <Kpi label="Model aktif" value={mdl.version} sub={mdl.trainedAt ? `dilatih ${tglJam(mdl.trainedAt)} · ${mdl.samples} sampel` : 'prior pakar (data berlabel belum cukup)'} />
        <Kpi label="AUC holdout" value={mdl.holdout?.auc != null ? mdl.holdout.auc.toFixed(3) : '-'} sub="0,5 = acak · 1 = sempurna" />
        <Kpi label="Brier score" value={mdl.holdout?.brier != null ? mdl.holdout.brier.toFixed(3) : '-'} sub="makin kecil makin terkalibrasi" />
        <Kpi label="Perkiraan kerugian" value={juta(m.data?.portfolio?.expectedLoss)} sub="Σ PD × eksposur" />
        <Kpi label="Penilaian terakhir" value={runs.data[0] ? tglJam(runs.data[0].at) : '-'} sub={runs.data[0] ? `${runs.data[0].escalated} peringatan baru` : 'otomatis setiap 06.00 WIB'} />
      </div>
      <div className="grid two">
        <Card title="Distribusi tingkat risiko"><BandBars bands={m.data?.pdBands} /></Card>
        <Card title="Bobot fitur model" subtitle="Bobot positif menaikkan probabilitas gagal bayar">
          <ul className="bars">{FEATURES.map((f) => ({ ...f, w: mdl.weights[f.id] || 0 })).sort((a, b) => b.w - a.w).map((f) => <li key={f.id}><span>{f.name}</span><i style={{ width: `${Math.min(100, Math.abs(f.w) * 40)}%`, background: f.w < 0 ? '#9c9c9c' : undefined }} /><b className="small">{f.w.toFixed(2)}</b></li>)}</ul>
        </Card>
      </div>
      <Card title="Skor per debitur">
        <DataTable dataset="prediksi_gagal_bayar" title="Prediksi Gagal Bayar per Debitur" rows={rows} columns={[
          { label: 'Warung', key: 'name', render: (r) => <Link to={`/debitur/${r.id}`}>{r.name}</Link> },
          { label: 'Eksposur', key: 'exposure', align: 'right', render: (r) => juta(r.exposure) },
          { label: 'PD', key: 'pd', align: 'right', render: (r) => pct(r.pd, 0) },
          { label: 'Tingkat', key: 'riskBand', render: (r) => <BandBadge band={r.riskBand} /> },
          { label: 'Pemicu utama', value: (r) => (r.riskDrivers || []).map((d) => d.name).join(', ') },
          { label: 'Saran', value: (r) => (r.riskBand ? recommendation(r.riskBand) : '') },
        ]} />
      </Card>
      <Card title="Metodologi & tata kelola model">
        <ul className="small">
          <li>Fitur: KRI tertinggal (porsi lewat jatuh tempo, hari lewat, pemakaian batas konsentrasi) dan KRI mendahului (tempo tanpa cek riwayat bayar, warung baru &lt; 3× beli tunai, janji bayar diingkari, pertumbuhan eksposur, riwayat keterlambatan).</li>
          <li>Label gagal bayar: piutang dihapus, atau terlambat &gt; 30 hari. Fitur dihitung dari riwayat <i>sebelum</i> piutang terbit (tanpa kebocoran informasi).</li>
          <li>Validasi 80/20; model baru hanya diadopsi bila AUC holdout tidak lebih buruk dari model aktif. Pelatihan ulang otomatis setiap bulan; setiap pelatihan tercatat di log audit.</li>
          <li>Sesuai model tiga lini: sinyal prediktif boleh dibaca lebih awal oleh pengawas, tetapi tidak menjalankan keputusan — tempo tidak pernah diblokir otomatis oleh model.</li>
        </ul>
      </Card>
    </div>
  );
}
