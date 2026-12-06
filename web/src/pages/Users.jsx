import { useState } from 'react';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, Btn, Modal, Field, useAction } from '../components/ui.jsx';
import { ROLE_LABEL } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';

export default function Users() {
  const users = useCollection('users');
  const [edit, setEdit] = useState(null);
  return (
    <div className="stack">
      <div className="row between center"><div><h1>Pengguna & peran</h1><p className="muted">Akses berbasis peran: peran disimpan sebagai custom claim token Firebase Auth dan ditegakkan di aturan Firestore serta di server. Administrator TI tidak dapat membaca data debitur (hak minimum).</p></div><Btn kind="primary" onClick={() => setEdit({})}>+ Undang pengguna</Btn></div>
      <Card>
        <DataTable dataset="pengguna" title="Daftar Pengguna" rows={users.data} onRow={setEdit} columns={[{ label: 'Nama', key: 'name' }, { label: 'Email', key: 'email' }, { label: 'Peran', value: (r) => ROLE_LABEL[r.role] || '— belum ada —' }, { label: 'Status', value: (r) => (r.active === false ? 'nonaktif' : 'aktif') }]} />
      </Card>
      <Card title="Hak akses per peran">
        <table className="small"><thead><tr><th>Peran</th><th>Lini</th><th>Hak utama</th></tr></thead><tbody>
          <tr><td>Ketua pengurus</td><td>1</td><td>Memutuskan atas nama rapat pengurus/RA (dengan notulen), blokir debitur, register, eskalasi merah, log audit</td></tr>
          <tr><td>Pengurus bidang usaha</td><td>1</td><td>Memutuskan tempo pelanggan baru, kebijakan, register, eskalasi kuning</td></tr>
          <tr><td>Manajer unit distribusi</td><td>1</td><td>Memutuskan tempo standar, mengusulkan tempo baru/perpanjangan, pemilik risiko proses, IRU</td></tr>
          <tr><td>Petugas penjualan</td><td>1</td><td>Mengusulkan tempo standar, mencatat beli tunai & janji bayar</td></tr>
          <tr><td>Petugas administrasi</td><td>1</td><td>Mencatat tempo yang diputuskan, mencatat pembayaran, data debitur</td></tr>
          <tr><td>Bendahara</td><td>2</td><td>Rekap batas & eskalasi, posisi kas, kapasitas, mencatat keputusan rapat, latih model</td></tr>
          <tr><td>Pengawas</td><td>3</td><td>Membaca semua, temuan & verifikasi, reviu register; tidak menjalankan keputusan</td></tr>
          <tr><td>Auditor eksternal</td><td>eksternal</td><td>Baca saja + log audit</td></tr>
          <tr><td>Administrator TI</td><td>-</td><td>Pengguna, kunci API, webhook; tanpa akses data debitur</td></tr>
        </tbody></table>
      </Card>
      {edit && <Modal title={edit.id ? `Peran ${edit.name}` : 'Undang pengguna'} onClose={() => setEdit(null)}><UserForm u={edit} onDone={() => setEdit(null)} /></Modal>}
    </div>
  );
}

function UserForm({ u, onDone }) {
  const [f, setF] = useState({ email: u.email || '', name: u.name || '', role: u.role || 'petugas_penjualan', active: u.active !== false });
  const [run, busy] = useAction();
  return <form className="form" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => (u.id ? rpc('users.setRole', { uid: u.id, role: f.role, name: f.name, active: f.active }) : rpc('users.invite', f)), 'Tersimpan; sesi pengguna diperbarui'); if (r) onDone(); }}>
    {!u.id && <Field label="Email"><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>}
    <Field label="Nama"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <Field label="Peran"><select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    {u.id && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Aktif</label>}
    <Btn kind="primary" disabled={busy}>Simpan</Btn></form>;
}
