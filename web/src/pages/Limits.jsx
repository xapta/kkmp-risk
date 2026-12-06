import { useState } from 'react';
import { orderBy, limit } from 'firebase/firestore';
import { computeCapacity, INDICATORS, DEFAULT_LIMITS } from '@domain';
import { useDoc, useCollection } from '../lib/hooks.js';
import { Card, Btn, Field, DataTable, useAction, Kpi } from '../components/ui.jsx';
import { juta, pct, times, tglJam } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

const J = 1e6;
export default function Limits() {
  const { role } = useAuth();
  const m = useDoc('metrics/current');
  const settings = useDoc('settings/limits');
  const cap = useCollection('capacity', () => [orderBy('period', 'desc'), limit(12)]);
  const L = { ...DEFAULT_LIMITS, ...(settings.data?.values || {}) };
  const last = cap.data[0];
  const [inp, setInp] = useState(null);
  const form = inp || (last ? Object.fromEntries(Object.entries(last.inputs).map(([k, v]) => [k, v / J])) : { cash: 95, monthlyOpex: 9, monthlyInstallment: 14, unusedFacility: 60, equity: 210, simpananPokok: 60 });
  const preview = computeCapacity(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v) * J])), L);
  const [cash, setCash] = useState(null);
  const cashForm = cash || { cash: (m.data?.cash?.cash || 0) / J, stockPurchases2w: (m.data?.cash?.stockPurchases2w || 0) / J, installmentMonth: (m.data?.cash?.installmentMonth || 0) / J };
  const [run, busy] = useAction();
  const isB = can(role, ['bendahara']);
  return (
    <div className="stack">
      <h1>Kapasitas, selera, dan toleransi risiko</h1>
      <div className="grid two">
        <Card title="Kapasitas risiko piutang (Tabel IV.2)" subtitle="Dihitung ulang setiap bulan dari keadaan cukup buruk namun masih mungkin terjadi (Rp juta)">
          <div className="grid two">
            {[['cash', 'Kas dan setara kas'], ['monthlyOpex', 'Biaya operasional sebulan'], ['monthlyInstallment', 'Angsuran sebulan'], ['unusedFacility', 'Sisa fasilitas modal kerja'], ['equity', 'Modal sendiri'], ['simpananPokok', 'Simpanan pokok (harus utuh)']].map(([k, l]) => (
              <Field key={k} label={l}><input type="number" step="0.1" disabled={!isB} value={form[k]} onChange={(e) => setInp({ ...form, [k]: e.target.value })} /></Field>))}
          </div>
          <table className="kv"><tbody>
            <tr><th>Kas minimum (opex + angsuran)</th><td className="r">({juta(preview.minimumCash)})</td></tr>
            <tr><th>Kas yang dapat menahan piutang</th><td className="r">{juta(preview.usableCash)}</td></tr>
            <tr><th><b>Kapasitas likuiditas</b></th><td className="r"><b>{juta(preview.liquidityCapacity)}</b></td></tr>
            <tr><th><b>Kapasitas modal</b></th><td className="r"><b>{juta(preview.capitalCapacity)}</b></td></tr>
            <tr><th>Selera / kapasitas likuiditas</th><td className="r">{pct(preview.appetiteShare, 0)}</td></tr>
            <tr><th>Bantalan di atas toleransi</th><td className="r">{juta(preview.buffer)}</td></tr>
          </tbody></table>
          <ul className="checks">{preview.checks.map((c) => <li key={c.id} className={c.ok ? 'ok' : 'bad'}>{c.ok ? '✓' : '✗'} {c.text}</li>)}</ul>
          {isB && <Btn kind="primary" disabled={busy} onClick={() => run(() => rpc('capacity.compute', Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v) * J]))), 'Kapasitas bulan ini disimpan')}>Simpan perhitungan bulan ini</Btn>}
        </Card>
        <Card title="Posisi kas mingguan" subtitle="Penyebut rasio cakupan kas = pembelian stok dua minggu + angsuran bulan berjalan (Rp juta)">
          <Field label="Kas dan setara kas"><input type="number" step="0.1" disabled={!isB} value={cashForm.cash} onChange={(e) => setCash({ ...cashForm, cash: e.target.value })} /></Field>
          <Field label="Pembelian stok dua minggu ke depan"><input type="number" step="0.1" disabled={!isB} value={cashForm.stockPurchases2w} onChange={(e) => setCash({ ...cashForm, stockPurchases2w: e.target.value })} /></Field>
          <Field label="Angsuran bulan berjalan"><input type="number" step="0.1" disabled={!isB} value={cashForm.installmentMonth} onChange={(e) => setCash({ ...cashForm, installmentMonth: e.target.value })} /></Field>
          <div className="row gap"><Kpi label="Rasio cakupan kas" value={times(m.data?.limits?.cashCoverage)} zone={m.data?.effectiveZones?.cashCoverage?.effective} /></div>
          {isB && <Btn kind="primary" disabled={busy} onClick={() => run(() => rpc('cash.update', Object.fromEntries(Object.entries(cashForm).map(([k, v]) => [k, Number(v) * J]))), 'Posisi kas diperbarui; dasbor menghitung ulang')}>Perbarui posisi kas</Btn>}
          <p className="small muted">Terakhir: {tglJam(m.data?.cash?.updatedAt)}</p>
        </Card>
      </div>
      <Card title="Kalibrasi selera & toleransi (Tabel IV.5)" subtitle={settings.data?.minutesRef ? `Berlaku berdasarkan notulen ${settings.data.minutesRef}` : 'Nilai bawaan buku ajar (rekaan) — ubah melalui Usulan perubahan batas → Rapat Anggota'}>
        <table><thead><tr><th>Dimensi</th><th>Kapasitas</th><th>Selera</th><th>Toleransi</th><th>Durasi</th></tr></thead><tbody>
          <tr><td>Piutang beredar</td><td>{juta(last?.result?.liquidityCapacity)} (likuiditas)</td><td>s.d. {juta(L.appetite, 0)}</td><td>{juta(L.appetite, 0)}–{juta(L.tolerance, 0)}</td><td>kuning ≤ {L.yellowMaxConsecutiveWeeks} minggu</td></tr>
          <tr><td>Konsentrasi per warung</td><td>bantalan {juta(last ? last.result.liquidityCapacity - L.tolerance : null)}</td><td>{juta(L.concentrationNew, 0)} (baru); {juta(L.concentrationOld, 0)} (lama)</td><td>kelebihan hanya dengan keputusan bersyarat pengurus</td><td>-</td></tr>
          <tr><td>Kualitas piutang</td><td>{juta(last?.result?.capitalCapacity)} (modal)</td><td>&lt; {pct(L.overdueGreenBelow, 0)} lewat &gt; 14 hari</td><td>{pct(L.overdueGreenBelow, 0)}–{pct(L.overdueRedAbove, 0)}</td><td>kuning ≤ {L.yellowMaxConsecutiveWeeks} minggu</td></tr>
          <tr><td>Ketahanan kas</td><td>kas minimum + fasilitas</td><td>cakupan ≥ {L.cashGreenAtLeast}×</td><td>{L.cashRedBelow}–{L.cashGreenAtLeast}×</td><td>kuning ≤ {L.yellowMaxConsecutiveWeeks} minggu</td></tr>
          <tr><td>Jangka tempo</td><td>-</td><td>≤ {L.maxTempoDays} hari</td><td>di atasnya: rapat pengurus</td><td>-</td></tr>
        </tbody></table>
      </Card>
      <Card title="Anatomi definisi batas (Tabel IV.4)">
        <table><thead><tr><th>Indikator</th><th>Jenis KRI</th><th>Pembilang</th><th>Penyebut</th><th>Periode</th></tr></thead>
          <tbody>{INDICATORS.map((i) => <tr key={i.id}><td>{i.name}</td><td>{i.kind}</td><td>{i.numerator}</td><td>{i.denominator}</td><td>{i.period}</td></tr>)}</tbody></table>
      </Card>
      <Card title="Riwayat kapasitas bulanan">
        <DataTable dataset="kapasitas" title="Riwayat Kapasitas Risiko" search={false} rows={cap.data} columns={[
          { label: 'Periode', key: 'period' }, { label: 'Likuiditas', value: (r) => r.result.liquidityCapacity, align: 'right', render: (r) => juta(r.result.liquidityCapacity) },
          { label: 'Modal', value: (r) => r.result.capitalCapacity, align: 'right', render: (r) => juta(r.result.capitalCapacity) },
          { label: 'Selera', value: (r) => r.limits.appetite, align: 'right', render: (r) => juta(r.limits.appetite) },
          { label: 'Sehat', value: (r) => (r.result.healthy ? 'ya' : 'TIDAK') }, { label: 'Dihitung', value: (r) => tglJam(r.computedAt) },
        ]} />
      </Card>
    </div>
  );
}
