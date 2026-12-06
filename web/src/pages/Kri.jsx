import { useState } from 'react';
import { orderBy, limit } from 'firebase/firestore';
import { useCollection, useDoc } from '../lib/hooks.js';
import { Card, DataTable, Modal, Field, Btn, ZoneBadge, useAction } from '../components/ui.jsx';
import { ROLE_LABEL, tglJam, pct, times, juta } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

export default function Kri() {
  const { role } = useAuth();
  const kris = useCollection('kris');
  const m = useDoc('metrics/current');
  const [edit, setEdit] = useState(null);
  const [read, setRead] = useState(null);
  const [hist, setHist] = useState(null);
  const ed = can(role, ['ketua_pengurus', 'pengurus_usaha', 'manajer_unit', 'bendahara']);
  const z = m.data?.effectiveZones;
  return (
    <div className="stack">
      <div className="row between center"><div><h1>Indikator risiko utama (IRU/KRI)</h1><p className="muted">Batas aman, batas peringatan, dan batas atas — setiap indikator ditulis bersama tindakan pertamanya (Tabel IX.3, IX.6).</p></div>{ed && <Btn kind="primary" onClick={() => setEdit({})}>+ Indikator</Btn>}</div>
      {m.data && <Card title="KRI portofolio piutang (dihitung otomatis)">
        <table><thead><tr><th>Indikator</th><th>Jenis</th><th>Nilai</th><th>Zona efektif</th></tr></thead><tbody>
          <tr><td>Piutang beredar</td><td>tertinggal</td><td>{juta(m.data.limits.outstanding)}</td><td><ZoneBadge z={z.outstanding.effective} /></td></tr>
          <tr><td>Rasio lewat jatuh tempo &gt; 14 hari</td><td>tertinggal</td><td>{pct(m.data.limits.overdueRatio)}</td><td><ZoneBadge z={z.overdueRatio.effective} /></td></tr>
          <tr><td>Rasio cakupan kas</td><td>tertinggal</td><td>{times(m.data.limits.cashCoverage)}</td><td><ZoneBadge z={z.cashCoverage.effective} /></td></tr>
          <tr><td>Tempo baru tanpa cek riwayat bayar (30 hari)</td><td>mendahului</td><td>{m.data.leadingKri.tempoNoHistory30d}</td><td><ZoneBadge z={m.data.leadingKri.tempoNoHistory30d > 2 ? 'M' : m.data.leadingKri.tempoNoHistory30d > 0 ? 'K' : 'H'} /></td></tr>
        </tbody></table></Card>}
      <Card title="Indikator register">
        <DataTable dataset="indikator_risiko" title="Indikator Risiko Utama" rows={kris.data} columns={[
          { label: 'Risiko', key: 'riskCode' }, { label: 'Indikator', key: 'name' }, { label: 'Jenis', key: 'kind' },
          { label: 'Diukur oleh', value: (r) => ROLE_LABEL[r.measuredBy] }, { label: 'Frekuensi', key: 'frequency' },
          { label: 'Aman', value: (r) => `${r.direction === 'down' ? '≥' : '≤'} ${r.safe}` }, { label: 'Peringatan', value: (r) => `${r.direction === 'down' ? '≥' : '≤'} ${r.warning}` },
          { label: 'Nilai terakhir', key: 'lastValue', align: 'right' }, { label: 'Zona', key: 'lastZone', render: (r) => <ZoneBadge z={r.lastZone} small /> },
          { label: 'Tindakan pertama', key: 'firstAction' },
          { label: '', noExport: true, render: (r) => <div className="row gap-s">{ed && <Btn kind="sm" onClick={() => setRead(r)}>Catat nilai</Btn>}<Btn kind="ghost sm" onClick={() => setHist(r)}>Riwayat</Btn>{ed && <Btn kind="ghost sm" onClick={() => setEdit(r)}>Ubah</Btn>}</div> },
        ]} />
      </Card>
      {edit && <Modal title="Indikator" onClose={() => setEdit(null)}><KriForm init={edit} onDone={() => setEdit(null)} /></Modal>}
      {read && <Modal title={`Catat nilai: ${read.name}`} onClose={() => setRead(null)}><ReadingForm k={read} onDone={() => setRead(null)} /></Modal>}
      {hist && <Modal title={`Riwayat: ${hist.name}`} onClose={() => setHist(null)}><History id={hist.id} /></Modal>}
    </div>
  );
}

function History({ id }) {
  const r = useCollection(`kris/${id}/readings`, () => [orderBy('at', 'desc'), limit(52)], [id]);
  return <DataTable search={false} rows={r.data} columns={[{ label: 'Periode', key: 'period' }, { label: 'Nilai', key: 'value', align: 'right' }, { label: 'Zona', key: 'zone', render: (x) => <ZoneBadge z={x.zone} small /> }, { label: 'Catatan', key: 'note' }, { label: 'Dicatat', value: (x) => tglJam(x.at) }]} />;
}

function ReadingForm({ k, onDone }) {
  const [v, setV] = useState(''); const [note, setNote] = useState('');
  const [run, busy] = useAction();
  return <form className="form" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => rpc('kris.reading', { kriId: k.id, value: Number(v), note })); if (r) onDone(); }}>
    <Field label={`Nilai (${k.unit || ''})`} hint={`Aman ${k.safe} · peringatan ${k.warning} · arah ${k.direction === 'up' ? 'makin besar makin buruk' : 'makin kecil makin buruk'}`}><input type="number" step="any" value={v} onChange={(e) => setV(e.target.value)} required /></Field>
    <Field label="Catatan"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field><Btn kind="primary" disabled={busy}>Simpan</Btn></form>;
}

function KriForm({ init, onDone }) {
  const risks = useCollection('risks');
  const [f, setF] = useState({ name: '', riskId: '', riskCode: '', measuredBy: 'manajer_unit', unit: '', direction: 'up', safe: 0, warning: 2, kind: 'mendahului', frequency: 'mingguan', firstAction: '', reportTo: ['ketua_pengurus'], redReportTo: ['pengawas'], ...init });
  const [run, busy] = useAction();
  const s = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await run(() => rpc('kris.upsert', { ...f, safe: Number(f.safe), warning: Number(f.warning) }), 'Indikator disimpan')) onDone(); }}>
      <Field label="Risiko"><select value={f.riskId} onChange={(e) => { const r = risks.data.find((x) => x.id === e.target.value); setF({ ...f, riskId: e.target.value, riskCode: r?.code || '' }); }}><option value="">—</option>{risks.data.map((r) => <option key={r.id} value={r.id}>{r.code} {r.event}</option>)}</select></Field>
      <Field label="Nama indikator (lahir dari penyebab)"><input value={f.name} onChange={s('name')} required /></Field>
      <div className="grid three">
        <Field label="Diukur oleh"><select value={f.measuredBy} onChange={s('measuredBy')}>{['manajer_unit', 'bendahara', 'pengurus_usaha', 'ketua_pengurus', 'petugas_admin'].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
        <Field label="Jenis"><select value={f.kind} onChange={s('kind')}><option value="mendahului">Mendahului</option><option value="tertinggal">Tertinggal</option></select></Field>
        <Field label="Frekuensi"><select value={f.frequency} onChange={s('frequency')}><option>harian</option><option>mingguan</option><option>bulanan</option></select></Field>
        <Field label="Arah"><select value={f.direction} onChange={s('direction')}><option value="up">Makin besar makin buruk</option><option value="down">Makin kecil makin buruk</option></select></Field>
        <Field label="Batas aman"><input type="number" step="any" value={f.safe} onChange={s('safe')} /></Field>
        <Field label="Batas peringatan (di luar ini = batas atas)"><input type="number" step="any" value={f.warning} onChange={s('warning')} /></Field>
        <Field label="Satuan"><input value={f.unit} onChange={s('unit')} /></Field>
      </div>
      <Field label="Tindakan pertama bila kuning/merah"><input value={f.firstAction} onChange={s('firstAction')} /></Field>
      <Btn kind="primary" disabled={busy}>Simpan</Btn>
    </form>
  );
}
