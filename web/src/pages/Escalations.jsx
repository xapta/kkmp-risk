import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { orderBy, limit } from 'firebase/firestore';
import { ESCALATION_MATRIX, escalationLag } from '@domain';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, ZoneBadge, Modal, Field, Btn, useAction, Tabs } from '../components/ui.jsx';
import { tgl, tglJam, ROLE_LABEL, juta, pct, times } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth } from '../lib/auth.jsx';

const val = (e) => (e.indicator === 'outstanding' || e.indicator === 'konsentrasi' ? juta(e.value) : e.indicator === 'overdueRatio' ? pct(e.value) : e.indicator === 'cashCoverage' ? times(e.value) : e.value);

export default function Escalations() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState('open');
  const all = useCollection('escalations', () => [orderBy('createdAt', 'desc'), limit(300)]);
  const [open, setOpen] = useState(null);
  useEffect(() => { const id = params.get('id'); if (id) setOpen(id); }, [params]);
  const rows = all.data.filter((e) => (tab === 'open' ? e.status !== 'selesai' : true)).map((e) => ({ ...e, lag: escalationLag(e) }));
  const cur = all.data.find((e) => e.id === open);
  return (
    <div className="stack">
      <h1>Buku eskalasi</h1>
      <Card title="Matriks eskalasi (Tabel IV.7)">
        <table><thead><tr><th>Zona</th><th>Siapa diberi tahu</th><th>Batas waktu</th><th>Tindakan wajib</th><th>Selesai jika</th></tr></thead>
          <tbody>{Object.entries(ESCALATION_MATRIX).map(([z, r]) => <tr key={z}><td>{z.length === 1 ? <ZoneBadge z={z} /> : r.label}</td><td>{[...r.notify, ...(r.cc || []).map((c) => `salinan ${c}`)].map((x) => ROLE_LABEL[x] || x).join('; ')}</td><td>{r.deadlineDays ? `≤ ${r.deadlineDays} hari` : 'akhir minggu / RA berikutnya'}</td><td>{r.action}</td><td>{r.closeWhen}</td></tr>)}</tbody></table>
        <p className="small muted">Eskalasi bukan menyalahkan: laporan kuning yang datang tepat waktu seharusnya dipuji. Pengawas membaca <b>jarak</b> antara warna merah pertama dan tindakan pertama.</p>
      </Card>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'open', label: 'Terbuka' }, { id: 'all', label: 'Semua' }]} />
      <Card>
        <DataTable dataset="buku_eskalasi" title="Buku Eskalasi" rows={rows} onRow={(r) => setOpen(r.id)} columns={[
          { label: 'Tanggal', value: (r) => tgl(r.createdAt) }, { label: 'Minggu', key: 'weekId' },
          { label: 'Indikator', value: (r) => r.indicatorName || r.indicator }, { label: 'Zona', key: 'zone', render: (r) => <ZoneBadge z={r.zone} small /> },
          { label: 'Nilai', value: (r) => val(r) }, { label: 'Tindakan wajib', key: 'requiredAction' },
          { label: 'Tenggat', value: (r) => tgl(r.deadline) },
          { label: 'Tindakan pertama', value: (r) => (r.firstActionAt ? tgl(r.firstActionAt) : '-') },
          { label: 'Jarak (hari)', value: (r) => r.lag.lagDays, align: 'right', render: (r) => <span className={r.lag.late ? 'danger' : ''}>{r.lag.lagDays}{r.lag.late ? ' ⚠' : ''}</span> },
          { label: 'Status', key: 'status' },
        ]} />
      </Card>
      {cur && <Modal wide title={`Eskalasi: ${cur.indicatorName || cur.indicator}`} onClose={() => setOpen(null)}><EscDetail e={cur} onDone={() => setOpen(null)} /></Modal>}
    </div>
  );
}

function EscDetail({ e, onDone }) {
  const { role } = useAuth();
  const [kind, setKind] = useState('tindakan');
  const [note, setNote] = useState('');
  const [minutes, setMinutes] = useState('');
  const [run, busy] = useAction();
  const allowed = [...(e.notify || []), 'ketua_pengurus', 'bendahara'].includes(role);
  return (
    <div className="stack">
      <p><ZoneBadge z={e.zone} /> Nilai {val(e)} · minggu {e.weekId} · tenggat {tglJam(e.deadline)} {e.durationBreach && <b className="danger">(kuning lebih dari 2 minggu → merah)</b>}</p>
      <p><b>Tindakan wajib:</b> {e.requiredAction}. <b>Selesai jika:</b> {e.closeWhen}.</p>
      <h4>Jejak tindakan</h4>
      {(e.actions || []).length ? <ul className="list">{e.actions.map((a, i) => <li key={i}><b>{a.kind}</b> — {a.note}<div className="small muted">{a.byName} ({ROLE_LABEL[a.role]}) · {tglJam(a.at)}{a.minutesRef ? ` · notulen ${a.minutesRef}` : ''}</div></li>)}</ul> : <p className="muted">Belum ada tindakan tercatat.</p>}
      {allowed && e.status !== 'selesai' && (
        <form className="form" onSubmit={async (ev) => { ev.preventDefault(); if (await run(() => rpc('escalations.act', { id: e.id, kind, note, minutesRef: minutes || null }), 'Tercatat di buku eskalasi')) onDone(); }}>
          <Field label="Jenis"><select value={kind} onChange={(x) => setKind(x.target.value)}><option value="tindakan">Tindakan / rencana perbaikan</option><option value="keputusan">Keputusan rapat</option><option value="tutup">Nyatakan selesai</option></select></Field>
          <Field label="Uraian (angka, penyebab, usulan tindakan)"><textarea rows="3" value={note} onChange={(x) => setNote(x.target.value)} required /></Field>
          {(kind !== 'tindakan' || e.zone === 'M') && <Field label="No. notulen rapat"><input value={minutes} onChange={(x) => setMinutes(x.target.value)} /></Field>}
          <Btn kind="primary" disabled={busy}>Simpan</Btn>
        </form>
      )}
    </div>
  );
}
