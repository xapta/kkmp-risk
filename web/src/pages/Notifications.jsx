import { useState } from 'react';
import { Link } from 'react-router-dom';
import { where, orderBy, limit } from 'firebase/firestore';
import { DEBTOR_TEMPLATES_INFO } from './templatesInfo.js';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, Tabs, Btn } from '../components/ui.jsx';
import { tglJam } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

const SEV = { info: 'ℹ️', warning: '⚠️', critical: '⛔' };
export default function Notifications() {
  const { role, user } = useAuth();
  const [tab, setTab] = useState('internal');
  const internal = useCollection('notifications', () => [where('targetRoles', 'array-contains', role), orderBy('createdAt', 'desc'), limit(100)], [role]);
  const outbox = useCollection(can(role, ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit', 'pengawas', 'auditor']) ? 'outbox' : null, () => [orderBy('createdAt', 'desc'), limit(300)]);
  return (
    <div className="stack">
      <h1>Notifikasi</h1>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'internal', label: 'Untuk saya' }, ...(outbox.data.length || can(role, ['manajer_unit', 'bendahara']) ? [{ id: 'debitur', label: 'Ke debitur (otomatis)' }] : []), { id: 'jadwal', label: 'Jadwal otomatis' }]} />
      {tab === 'internal' && <Card>
        <ul className="list notif">{internal.data.map((n) => {
          const read = (n.readBy || []).includes(user.uid);
          return <li key={n.id} className={read ? 'read' : ''}><span aria-hidden>{SEV[n.severity]}</span> <b>{n.title}</b><div>{n.body}</div>
            <div className="small muted row gap-s">{tglJam(n.createdAt)} {n.link && <Link to={n.link}>Buka →</Link>} {!read && <button className="linkbtn" onClick={() => rpc('notifications.read', { id: n.id })}>tandai dibaca</button>}</div></li>;
        })}</ul>
        {!internal.data.length && <p className="muted">Tidak ada notifikasi.</p>}
      </Card>}
      {tab === 'debitur' && <Card subtitle="Pesan dikirim melalui gerbang WhatsApp/SMS/email; nomor tujuan didekripsi hanya saat pengiriman.">
        <DataTable dataset="notifikasi_debitur" title="Log Notifikasi Debitur" rows={outbox.data} columns={[
          { label: 'Waktu', value: (r) => tglJam(r.createdAt) }, { label: 'Debitur', key: 'debtorId', render: (r) => <Link to={`/debitur/${r.debtorId}`}>lihat</Link> },
          { label: 'Kanal', key: 'channel' }, { label: 'Tujuan', key: 'toMasked' }, { label: 'Jenis', key: 'template' }, { label: 'Status', key: 'status' }, { label: 'Pesan', key: 'body' },
        ]} />
      </Card>}
      {tab === 'jadwal' && <Card title="Aturan notifikasi otomatis">
        <table><thead><tr><th>Pemicu</th><th>Penerima</th><th>Isi</th></tr></thead><tbody>{DEBTOR_TEMPLATES_INFO.map((t) => <tr key={t[0]}><td>{t[0]}</td><td>{t[1]}</td><td>{t[2]}</td></tr>)}</tbody></table>
      </Card>}
    </div>
  );
}
