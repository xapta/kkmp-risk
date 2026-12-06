import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { orderBy, limit } from 'firebase/firestore';
import { AUTHORITY_MATRIX, DEFAULT_LIMITS } from '@domain';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, Btn, Modal, Field, Tabs, useAction } from '../components/ui.jsx';
import { rp, tglJam, ROLE_LABEL } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

const STATUS = { diusulkan: 'Menunggu keputusan', disetujui: 'Disetujui – siap dicatat', bersyarat: 'Bersyarat – siap dicatat', ditolak: 'Ditolak', dicatat: 'Dicatat' };

export default function Decisions() {
  const { role, user } = useAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState('aktif');
  const all = useCollection('decisions', () => [orderBy('proposedAt', 'desc'), limit(300)]);
  const [open, setOpen] = useState(null);
  const [policy, setPolicy] = useState(false);
  useEffect(() => { const id = params.get('id'); if (id && all.data.length) setOpen(all.data.find((d) => d.id === id) || null); }, [params, all.data]);
  const rows = all.data.filter((d) => (tab === 'aktif' ? ['diusulkan', 'disetujui', 'bersyarat'].includes(d.status) : tab === 'saya' ? [d.proposedBy, d.decidedBy, d.recordedBy].includes(user.uid) : true));
  const current = open && all.data.find((d) => d.id === open.id);
  return (
    <div className="stack">
      <div className="row between center"><div><h1>Usulan & keputusan</h1><p className="muted">Setiap baris dibaca: siapa mengusulkan, memutuskan, mencatat, dan mengawasi (Tabel III.2). Satu orang tidak boleh memegang dua peran pada satu keputusan.</p></div>
        {can(role, ['ketua_pengurus', 'pengurus_usaha']) && <Btn onClick={() => setPolicy(true)}>Usulkan perubahan batas</Btn>}</div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'aktif', label: 'Perlu tindakan' }, { id: 'saya', label: 'Melibatkan saya' }, { id: 'semua', label: 'Semua' }]} />
      <Card>
        <DataTable dataset="keputusan" title="Register Keputusan Tempo & Kebijakan" rows={rows} onRow={setOpen} columns={[
          { label: 'Diusulkan', value: (r) => tglJam(r.proposedAt) }, { label: 'Jenis', value: (r) => AUTHORITY_MATRIX[r.kind]?.name || r.kind },
          { label: 'Warung', key: 'debtorName' }, { label: 'Nilai', key: 'amount', align: 'right', render: (r) => (r.amount ? rp(r.amount) : '-') },
          { label: 'Pengusul', value: (r) => `${r.proposedByName || ''} (${ROLE_LABEL[r.proposedByRole] || ''})` },
          { label: 'Pemutus', key: 'decidedByName' }, { label: 'Pencatat', key: 'recordedByName' },
          { label: 'Sesuai kebijakan', value: (r) => (r.classification ? (r.classification.withinPolicy ? 'ya' : 'TIDAK') : '-') },
          { label: 'Status', value: (r) => STATUS[r.status] || r.status },
        ]} />
      </Card>
      {current && <Modal wide title="Detail keputusan" onClose={() => setOpen(null)}><DecisionDetail d={current} onDone={() => setOpen(null)} /></Modal>}
      {policy && <Modal title="Usulan perubahan kebijakan & batas" onClose={() => setPolicy(false)}><PolicyForm onDone={() => setPolicy(false)} /></Modal>}
    </div>
  );
}

function DecisionDetail({ d, onDone }) {
  const { role, user } = useAuth();
  const rule = AUTHORITY_MATRIX[d.kind];
  const [run, busy] = useAction();
  const [note, setNote] = useState('');
  const [minutes, setMinutes] = useState('');
  const [conds, setConds] = useState([{ text: '', consequence: 'Tempo otomatis dicabut' }]);
  const [met, setMet] = useState([]);
  const [evidence, setEvidence] = useState('');
  const involved = [d.proposedBy, d.decidedBy].includes(user.uid);
  const canDecide = d.status === 'diusulkan' && rule.decide.includes(role) && !involved;
  const canRecord = ['disetujui', 'bersyarat'].includes(d.status) && rule.record.includes(role) && !(involved && d.kind !== 'penghapusan');
  const decide = (decision) => run(() => rpc('decisions.decide', { id: d.id, decision, note, minutesRef: minutes || null, conditions: decision === 'bersyarat' ? conds.filter((c) => c.text) : [] }), `Keputusan: ${decision}`).then((r) => r && onDone());
  return (
    <div className="stack">
      <table className="kv"><tbody>
        <tr><th>Jenis</th><td>{rule.name}</td></tr>
        {d.debtorName && <tr><th>Warung</th><td>{d.debtorName} ({d.debtorSegment})</td></tr>}
        {d.amount > 0 && <tr><th>Nilai</th><td>{rp(d.amount)}{d.tempoDays ? ` · ${d.tempoDays} hari` : ''}</td></tr>}
        {d.limits && <tr><th>Batas baru</th><td><code>{JSON.stringify(d.limits)}</code></td></tr>}
        <tr><th>Alasan</th><td>{d.reason || '-'}</td></tr>
        <tr><th>Riwayat bayar</th><td>{d.type === 'tempo' ? (d.historyChecked ? `diperiksa — ${d.historyNote}` : <b className="danger">tidak diperiksa</b>) : '-'}</td></tr>
        <tr><th>Mengusulkan</th><td>{d.proposedByName} · {ROLE_LABEL[d.proposedByRole]} · {tglJam(d.proposedAt)}</td></tr>
        <tr><th>Memutuskan</th><td>{d.decidedByName ? `${d.decidedByName} · ${ROLE_LABEL[d.decidedByRole]} · ${d.status} · ${tglJam(d.decidedAt)}${d.minutesRef ? ` · notulen ${d.minutesRef}` : ''}` : `menunggu ${rule.decideBody || rule.decide.map((r) => ROLE_LABEL[r]).join('/')}`}</td></tr>
        <tr><th>Mencatat</th><td>{d.recordedByName ? `${d.recordedByName} · ${tglJam(d.recordedAt)}` : rule.record.map((r) => ROLE_LABEL[r]).join('/')}</td></tr>
        <tr><th>Mengawasi</th><td>{rule.oversee.map((r) => ROLE_LABEL[r]).join('/')} {rule.oversight ? `(${rule.oversight})` : ''}</td></tr>
      </tbody></table>
      {d.classification && !d.classification.withinPolicy && <div className="alert warning"><b>Catatan kebijakan:</b><ul>{d.classification.issues.map((i) => <li key={i}>{i}</li>)}</ul></div>}
      {d.conditions?.length > 0 && <div className="alert info"><b>Syarat:</b><ul>{d.conditions.map((c, i) => <li key={i}>{c.text} — bila tidak dipenuhi: {c.consequence}{c.met ? ' ✓' : ''}</li>)}</ul></div>}
      {canDecide && (
        <div className="stack">
          <Field label="Catatan keputusan"><textarea rows="2" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {rule.requiresMinutes && <Field label={`Nomor notulen ${rule.decideBody}`}><input value={minutes} onChange={(e) => setMinutes(e.target.value)} required /></Field>}
          <details><summary>Syarat untuk keputusan bersyarat</summary>
            {conds.map((c, i) => (
              <div className="grid two" key={i}>
                <Field label={`Syarat ${i + 1} (dapat diperiksa)`}><input value={c.text} onChange={(e) => setConds(conds.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} placeholder="mis. bayar Rp2 jt dari piutang lama lebih dulu" /></Field>
                <Field label="Bila tidak dipenuhi"><input value={c.consequence} onChange={(e) => setConds(conds.map((x, j) => (j === i ? { ...x, consequence: e.target.value } : x)))} /></Field>
              </div>))}
            <Btn kind="ghost sm" onClick={() => setConds([...conds, { text: '', consequence: 'Tempo otomatis dicabut' }])}>+ syarat</Btn>
          </details>
          <div className="row gap-s"><Btn kind="primary" disabled={busy} onClick={() => decide('disetujui')}>Setujui</Btn><Btn disabled={busy} onClick={() => decide('bersyarat')}>Setujui bersyarat</Btn><Btn kind="danger" disabled={busy} onClick={() => decide('ditolak')}>Tolak</Btn></div>
        </div>
      )}
      {canRecord && (
        <div className="stack">
          {d.status === 'bersyarat' && d.conditions.map((c, i) => <label key={i} className="check"><input type="checkbox" checked={!!met[i]} onChange={(e) => { const x = [...met]; x[i] = e.target.checked; setMet(x); }} /> Terpenuhi: {c.text}</label>)}
          {d.status === 'bersyarat' && <Field label="Bukti pemenuhan syarat"><input value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="mis. kuitansi no. 123" /></Field>}
          <Btn kind="primary" disabled={busy} onClick={() => run(() => rpc('decisions.record', { id: d.id, conditionsMet: met, evidence }), 'Keputusan dicatat').then((r) => r && onDone())}>Catat ke buku</Btn>
        </div>
      )}
      {involved && d.status !== 'dicatat' && d.status !== 'ditolak' && <p className="small muted">Anda sudah terlibat pada keputusan ini, sehingga tidak dapat mengambil langkah berikutnya (pemisahan fungsi).</p>}
    </div>
  );
}

function PolicyForm({ onDone }) {
  const [vals, setVals] = useState({ appetite: DEFAULT_LIMITS.appetite, tolerance: DEFAULT_LIMITS.tolerance, concentrationNew: DEFAULT_LIMITS.concentrationNew, concentrationOld: DEFAULT_LIMITS.concentrationOld, maxTempoDays: DEFAULT_LIMITS.maxTempoDays });
  const [reason, setReason] = useState('');
  const [run, busy] = useAction();
  return (
    <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await run(() => rpc('decisions.propose', { type: 'kebijakan', limits: Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number(v)])), reason }), 'Usulan dikirim; keputusan oleh Rapat Anggota')) onDone(); }}>
      <p className="small muted">Perubahan batas diputuskan Rapat Anggota dengan perhitungan kapasitas baru (Tabel III.2 & IV.7).</p>
      <div className="grid two">{Object.keys(vals).map((k) => <Field key={k} label={k}><input type="number" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} /></Field>)}</div>
      <Field label="Alasan & perhitungan kapasitas"><textarea rows="3" value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>
      <Btn kind="primary" disabled={busy}>Kirim usulan</Btn>
    </form>
  );
}
