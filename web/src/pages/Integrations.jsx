import { useState } from 'react';
import { orderBy, limit } from 'firebase/firestore';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, Btn, Modal, Field, useAction } from '../components/ui.jsx';
import { tglJam } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';

const SCOPES = ['read:metrics', 'read:debtors', 'read:receivables', 'read:risks', 'read:reports', 'write:payments'];
const EVENTS = ['limit.zone_changed', 'escalation.created', 'escalation.overdue', 'debtor.risk_band_changed', 'payment.recorded', 'invoice.overdue', 'decision.recorded', 'risk.updated', 'report.generated'];

export default function Integrations() {
  const keys = useCollection('apiKeys', () => [orderBy('createdAt', 'desc')]);
  const hooks = useCollection('webhooks');
  const logs = useCollection('apiLogs', () => [orderBy('at', 'desc'), limit(100)]);
  const [modal, setModal] = useState(null);
  const [secret, setSecret] = useState(null);
  const [run, busy] = useAction();
  const base = `${location.origin}/api/v1`;
  return (
    <div className="stack">
      <h1>Integrasi API & webhook</h1>
      <Card title="REST API v1" subtitle="Untuk bank, payment gateway, dinas pembina, dan alat BI. Data sensitif debitur tidak pernah dikirim melalui API.">
        <pre className="code">{`# Spesifikasi OpenAPI\ncurl ${base}/openapi.json\n\n# Metrik & zona batas\ncurl -H "X-API-Key: kkmp_xxx" ${base}/metrics\n\n# Catat pembayaran dari bank (idempoten per externalRef)\ncurl -X POST -H "X-API-Key: kkmp_xxx" -H "content-type: application/json" \\\n  -d '{"invoiceId":"...","amount":250000,"externalRef":"TRX-001","method":"transfer"}' ${base}/payments`}</pre>
      </Card>
      <Card title="Kunci API" actions={<Btn kind="primary" onClick={() => setModal('key')}>+ Kunci</Btn>}>
        <DataTable search={false} rows={keys.data} columns={[
          { label: 'Nama', key: 'name' }, { label: 'Awalan', key: 'prefix' }, { label: 'Scope', value: (r) => r.scopes.join(', ') },
          { label: 'Dibuat', value: (r) => tglJam(r.createdAt) }, { label: 'Terakhir dipakai', value: (r) => tglJam(r.lastUsedAt) }, { label: 'Pemakaian', key: 'uses', align: 'right' },
          { label: 'Status', value: (r) => (r.active ? 'aktif' : 'dicabut') },
          { label: '', render: (r) => r.active && <Btn kind="danger sm" disabled={busy} onClick={() => confirm('Cabut kunci ini?') && run(() => rpc('apiKeys.revoke', { id: r.id }), 'Kunci dicabut')}>Cabut</Btn> },
        ]} />
      </Card>
      <Card title="Webhook keluar" subtitle="Ditandatangani HMAC-SHA256: header X-KKMP-Signature = sha256=HMAC(secret, `${X-KKMP-Timestamp}.${body}`)" actions={<Btn kind="primary" onClick={() => setModal('hook')}>+ Webhook</Btn>}>
        <DataTable search={false} rows={hooks.data} columns={[
          { label: 'Nama', key: 'name' }, { label: 'URL', key: 'url' }, { label: 'Event', value: (r) => r.events.join(', ') },
          { label: 'Status terakhir', key: 'lastStatus' }, { label: 'Kirim terakhir', value: (r) => tglJam(r.lastDeliveryAt) },
          { label: '', render: (r) => <Btn kind="danger sm" onClick={() => confirm('Hapus webhook?') && run(() => rpc('webhooks.delete', { id: r.id }), 'Dihapus')}>Hapus</Btn> },
        ]} />
      </Card>
      <Card title="Log akses API (100 terakhir)"><DataTable search={false} rows={logs.data} columns={[{ label: 'Waktu', value: (r) => tglJam(r.at) }, { label: 'Kunci', key: 'keyId' }, { label: 'Metode', key: 'method' }, { label: 'Path', key: 'path' }, { label: 'IP', key: 'ip' }]} /></Card>
      {modal === 'key' && <Modal title="Kunci API baru" onClose={() => setModal(null)}><KeyForm onDone={(t) => { setModal(null); setSecret({ label: 'Kunci API', value: t }); }} /></Modal>}
      {modal === 'hook' && <Modal title="Webhook baru" onClose={() => setModal(null)}><HookForm onDone={(s) => { setModal(null); setSecret({ label: 'Rahasia penandatangan webhook', value: s }); }} /></Modal>}
      {secret && <Modal title={secret.label} onClose={() => setSecret(null)}><p>Salin sekarang — nilai ini <b>tidak akan ditampilkan lagi</b> (hanya hash/ciphertext yang disimpan).</p><pre className="code">{secret.value}</pre><Btn onClick={() => navigator.clipboard.writeText(secret.value)}>Salin</Btn></Modal>}
    </div>
  );
}

function KeyForm({ onDone }) {
  const [name, setName] = useState(''); const [scopes, setScopes] = useState(['read:metrics']); const [exp, setExp] = useState('');
  const [run, busy] = useAction();
  return <form className="form" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => rpc('apiKeys.create', { name, scopes, expiresAt: exp || null })); if (r) onDone(r.token); }}>
    <Field label="Nama integrasi"><input value={name} onChange={(e) => setName(e.target.value)} required placeholder="mis. Bank Mitra — mutasi rekening" /></Field>
    <fieldset><legend>Scope (prinsip hak minimum)</legend>{SCOPES.map((s) => <label key={s} className="check"><input type="checkbox" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} /> {s}</label>)}</fieldset>
    <Field label="Kedaluwarsa (opsional)"><input type="date" value={exp} onChange={(e) => setExp(e.target.value)} /></Field>
    <Btn kind="primary" disabled={busy}>Buat kunci</Btn></form>;
}

function HookForm({ onDone }) {
  const [f, setF] = useState({ name: '', url: 'https://', events: ['limit.zone_changed', 'escalation.created'] });
  const [run, busy] = useAction();
  return <form className="form" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => rpc('webhooks.upsert', f)); if (r) onDone(r.secret); }}>
    <Field label="Nama"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <Field label="URL HTTPS"><input type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} required /></Field>
    <fieldset><legend>Event</legend>{EVENTS.map((s) => <label key={s} className="check"><input type="checkbox" checked={f.events.includes(s)} onChange={(e) => setF({ ...f, events: e.target.checked ? [...f.events, s] : f.events.filter((x) => x !== s) })} /> {s}</label>)}</fieldset>
    <Btn kind="primary" disabled={busy}>Simpan</Btn></form>;
}
