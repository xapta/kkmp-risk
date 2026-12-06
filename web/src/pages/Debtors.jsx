import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { where } from 'firebase/firestore';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, BandBadge, Btn, Modal, Field, useAction } from '../components/ui.jsx';
import { juta, pct } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

export function DebtorForm({ onDone }) {
  const [f, setF] = useState({ name: '', segment: 'baru', ownerName: '', nik: '', phone: '', address: '', email: '', kelurahan: '', rw: '', cashPurchases: 0, preferredChannel: 'whatsapp' });
  const [run, busy] = useAction();
  const s = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="form" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => rpc('debtors.create', { ...f, cashPurchases: Number(f.cashPurchases) }), 'Debitur tersimpan (data sensitif terenkripsi)'); if (r) onDone(r.id); }}>
      <div className="grid two">
        <Field label="Nama warung"><input value={f.name} onChange={s('name')} required /></Field>
        <Field label="Segmen" hint="Warung lama: batas konsentrasi Rp10 jt; baru: Rp5 jt"><select value={f.segment} onChange={s('segment')}><option value="baru">Baru</option><option value="lama">Lama</option></select></Field>
        <Field label="Nama pemilik 🔒"><input value={f.ownerName} onChange={s('ownerName')} /></Field>
        <Field label="NIK 🔒"><input value={f.nik} onChange={s('nik')} inputMode="numeric" pattern="\d{16}" title="16 digit" /></Field>
        <Field label="No. WhatsApp/HP 🔒"><input value={f.phone} onChange={s('phone')} inputMode="tel" /></Field>
        <Field label="Email 🔒"><input type="email" value={f.email} onChange={s('email')} /></Field>
        <Field label="Alamat 🔒"><input value={f.address} onChange={s('address')} /></Field>
        <Field label="RW"><input value={f.rw} onChange={s('rw')} /></Field>
        <Field label="Jumlah pembelian tunai sebelumnya" hint="Syarat tempo warung baru: 3× beli tunai"><input type="number" min="0" value={f.cashPurchases} onChange={s('cashPurchases')} /></Field>
        <Field label="Kanal notifikasi"><select value={f.preferredChannel} onChange={s('preferredChannel')}><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option><option value="email">Email</option></select></Field>
      </div>
      <p className="small muted">🔒 Dienkripsi AES-256-GCM di server sebelum disimpan; hanya tampil tersamar. Membuka data asli memerlukan alasan dan tercatat di log audit.</p>
      <Btn kind="primary" disabled={busy}>Simpan debitur</Btn>
    </form>
  );
}

export default function Debtors() {
  const { role } = useAuth();
  const nav = useNavigate();
  const debtors = useCollection('debtors', () => [where('archived', '==', false)]);
  const [adding, setAdding] = useState(false);
  return (
    <div className="stack">
      <div className="row between center"><div><h1>Debitur / warung</h1><p className="muted">Eksposur, umur piutang, batas konsentrasi, dan skor risiko AI — real-time.</p></div>
        {can(role, ['petugas_admin', 'manajer_unit', 'pengurus_usaha']) && <Btn kind="primary" onClick={() => setAdding(true)}>+ Debitur baru</Btn>}</div>
      <Card>
        <DataTable dataset="debitur" title="Daftar Debitur KKMP" rows={debtors.data} onRow={(r) => nav(`/debitur/${r.id}`)} columns={[
          { label: 'Kode', key: 'code' }, { label: 'Warung', key: 'name' }, { label: 'Segmen', key: 'segment' },
          { label: 'Pemilik', key: 'ownerMasked' }, { label: 'Telepon', key: 'phoneMasked' },
          { label: 'Eksposur', key: 'exposure', align: 'right', render: (r) => juta(r.exposure) },
          { label: 'Batas', key: 'limit', align: 'right', render: (r) => juta(r.limit) },
          { label: 'Pemakaian', value: (r) => (r.limit ? r.exposure / r.limit : 0), align: 'right', render: (r) => <span className={r.exposure > r.limit ? 'danger' : ''}>{pct(r.limit ? r.exposure / r.limit : 0, 0)}</span> },
          { label: 'Lewat >14 hr', key: 'overdue14', align: 'right', render: (r) => juta(r.overdue14) },
          { label: 'Hari lewat maks', key: 'maxDpd', align: 'right' },
          { label: 'Beli tunai', key: 'cashPurchases', align: 'right' },
          { label: 'Risiko AI', value: (r) => r.pd ?? -1, render: (r) => <BandBadge band={r.riskBand} pd={r.pd} /> },
          { label: 'Status', value: (r) => (r.blocked ? 'Diblokir' : 'Aktif') },
        ]} />
      </Card>
      {adding && <Modal title="Debitur baru" wide onClose={() => setAdding(false)}><DebtorForm onDone={(id) => { setAdding(false); nav(`/debitur/${id}`); }} /></Modal>}
    </div>
  );
}
