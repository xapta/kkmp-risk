import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FINDING_FIELDS, staleFinding } from '@domain';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, Modal, Field, Btn, useAction } from '../components/ui.jsx';
import { tgl, tglJam, ROLE_LABEL } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

const ST = { belum_ditindaklanjuti: 'Belum ditindaklanjuti', sedang_berjalan: 'Sedang berjalan', selesai: 'Selesai' };

export default function Oversight() {
  const { role } = useAuth();
  const [params] = useSearchParams();
  const findings = useCollection('findings');
  const [open, setOpen] = useState(null);
  const [add, setAdd] = useState(false);
  useEffect(() => { const id = params.get('id'); if (id) setOpen(id); }, [params]);
  const cur = findings.data.find((f) => f.id === open);
  return (
    <div className="stack">
      <div className="row between center"><div><h1>Pengawasan & temuan</h1><p className="muted">Lini ketiga (pengawas) memeriksa, tidak menjalankan. Temuan ditulis sebagai kelemahan sistem, bukan orang (Tabel V.4).</p></div>
        {can(role, ['pengawas']) && <Btn kind="primary" onClick={() => setAdd(true)}>+ Catatan temuan</Btn>}</div>
      <div className="alert info small"><b>Hal minimum yang diterima pengawas:</b> laporan batas mingguan, buku eskalasi (jarak merah → tindakan), daftar tempo bersyarat & pelampauan konsentrasi, register risiko tinggi & indikator merah, serta status tindak lanjut temuan.</div>
      <Card>
        <DataTable dataset="temuan_pengawas" title="Register Temuan Pengawas" rows={findings.data} onRow={(r) => setOpen(r.id)} columns={[
          { label: 'Tanggal', value: (r) => tgl(r.createdAt) }, { label: 'Judul', key: 'title' }, { label: 'Kondisi', key: 'kondisi' },
          { label: 'Rekomendasi', key: 'rekomendasi' }, { label: 'Penanggung jawab', value: (r) => ROLE_LABEL[r.responsibleRole] },
          { label: 'Batas waktu', value: (r) => tgl(r.deadline) }, { label: 'Status', value: (r) => ST[r.status] },
          { label: 'Laporan tanpa perubahan', key: 'unchangedReports', align: 'right', render: (r) => <span className={staleFinding(r) ? 'danger' : ''}>{r.unchangedReports || 0}</span> },
        ]} />
      </Card>
      {add && <Modal wide title="Catatan temuan baru" onClose={() => setAdd(false)}><FindingForm onDone={() => setAdd(false)} /></Modal>}
      {cur && <Modal wide title={cur.title} onClose={() => setOpen(null)}><FindingDetail f={cur} /></Modal>}
    </div>
  );
}

function FindingForm({ onDone }) {
  const [f, setF] = useState({ title: '', responsibleRole: 'manajer_unit', deadline: '' });
  const [run, busy] = useAction();
  return (
    <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await run(() => rpc('findings.create', f), 'Temuan dicatat & dikirim ke penanggung jawab')) onDone(); }}>
      <Field label="Judul"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required placeholder="mis. Tempo baru tanpa pemeriksaan riwayat bayar" /></Field>
      {FINDING_FIELDS.map((x) => <Field key={x.id} label={`${x.name} — ${x.q}`}><textarea rows="2" value={f[x.id] || ''} onChange={(e) => setF({ ...f, [x.id]: e.target.value })} required /></Field>)}
      <div className="grid two">
        <Field label="Penanggung jawab tindak lanjut"><select value={f.responsibleRole} onChange={(e) => setF({ ...f, responsibleRole: e.target.value })}>{['manajer_unit', 'pengurus_usaha', 'bendahara', 'ketua_pengurus', 'petugas_admin'].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
        <Field label="Batas waktu"><input type="date" value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} required /></Field>
      </div>
      <Btn kind="primary" disabled={busy}>Simpan temuan</Btn>
    </form>
  );
}

function FindingDetail({ f }) {
  const { role } = useAuth();
  const [note, setNote] = useState('');
  const [status, setStatus] = useState(f.status === 'belum_ditindaklanjuti' ? 'sedang_berjalan' : f.status);
  const [run, busy] = useAction();
  const can1 = can(role, ['pengawas', 'ketua_pengurus', 'pengurus_usaha', 'manajer_unit', 'bendahara']);
  return (
    <div className="stack">
      <table className="kv"><tbody>{FINDING_FIELDS.map((x) => <tr key={x.id}><th>{x.name}</th><td>{f[x.id]}</td></tr>)}<tr><th>Status</th><td>{ST[f.status]}{f.verifiedAt ? ` (diverifikasi pengawas ${tgl(f.verifiedAt)})` : ''}</td></tr></tbody></table>
      {staleFinding(f) && <div className="alert critical">Status tidak berubah selama dua kali laporan: masalahnya bukan lagi di lapangan, tetapi di meja pengambil keputusan.</div>}
      <h4>Tanggapan & tindak lanjut</h4>
      <ul className="list">{(f.responses || []).map((r, i) => <li key={i}>{r.note}<div className="small muted">{r.byName} ({ROLE_LABEL[r.role]}) · {ST[r.status]} · {tglJam(r.at)}</div></li>)}</ul>
      {can1 && f.status !== 'selesai' && (
        <form className="form" onSubmit={async (e) => { e.preventDefault(); await run(() => rpc('findings.update', { id: f.id, status, note }), 'Tercatat'); setNote(''); }}>
          <Field label="Tanggapan / kemajuan"><textarea rows="2" value={note} onChange={(e) => setNote(e.target.value)} required /></Field>
          <Field label="Status"><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="sedang_berjalan">Sedang berjalan</option><option value="selesai">{role === 'pengawas' ? 'Selesai (verifikasi pengawas)' : 'Usulkan selesai'}</option></select></Field>
          <Btn kind="primary" disabled={busy}>Kirim</Btn>
        </form>
      )}
    </div>
  );
}
