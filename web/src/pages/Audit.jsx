import { useEffect, useState } from 'react';
import { orderBy, limit } from 'firebase/firestore';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, Btn, useAction } from '../components/ui.jsx';
import { tglJam, ROLE_LABEL } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';

export default function Audit() {
  const [n, setN] = useState(500);
  const logs = useCollection('auditLogs', () => [orderBy('seq', 'desc'), limit(n)], [n]);
  const [run, busy] = useAction();
  const [ver, setVer] = useState(null);
  useEffect(() => { rpc('audit.log', { action: 'view.audit' }).catch(() => {}); }, []);
  return (
    <div className="stack">
      <div className="row between center"><div><h1>Log audit</h1><p className="muted">Setiap aksi (siapa, apa, kapan, dari mana) dan setiap perubahan data dicatat. Entri dirantai dengan hash SHA-256 sehingga penyuntingan atau penghapusan dapat dideteksi; klien tidak dapat mengubah log.</p></div>
        <Btn kind="primary" disabled={busy} onClick={async () => setVer(await run(() => rpc('audit.verify')))}>Verifikasi keutuhan rantai</Btn></div>
      {ver && <div className={`alert ${ver.ok ? 'ok' : 'critical'}`}>{ver.ok ? `Rantai utuh — ${ver.checked} entri diperiksa.` : `Rantai RUSAK pada entri #${ver.brokenAt}. Segera laporkan ke pengawas.`}</div>}
      <Card>
        <DataTable dataset="log_audit" title="Log Audit" rows={logs.data} pageSize={50} columns={[
          { label: '#', key: 'seq', align: 'right' }, { label: 'Waktu', value: (r) => tglJam(r.at) }, { label: 'Pelaku', value: (r) => r.actorEmail || r.actorUid },
          { label: 'Peran', value: (r) => ROLE_LABEL[r.actorRole] || r.actorRole }, { label: 'Aksi', key: 'action' }, { label: 'Objek', key: 'target' },
          { label: 'Rincian', value: (r) => JSON.stringify(r.details || {}), render: (r) => <code className="small">{JSON.stringify(r.details || {}).slice(0, 140)}</code> },
          { label: 'Sumber', key: 'source' }, { label: 'IP', key: 'ip' }, { label: 'Hash', value: (r) => r.hash, render: (r) => <code className="small">{r.hash?.slice(0, 12)}…</code> },
        ]} />
        {logs.data.length >= n && <Btn kind="ghost" onClick={() => setN(n + 500)}>Muat lebih banyak</Btn>}
      </Card>
    </div>
  );
}
