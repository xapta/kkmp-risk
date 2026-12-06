import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { where, orderBy, limit } from 'firebase/firestore';
import { aging, daysPastDue, outstandingOf, recommendation } from '@domain';
import { useDoc, useCollection } from '../lib/hooks.js';
import { Card, Kpi, BandBadge, DataTable, Btn, Modal, Field, Loading, useAction } from '../components/ui.jsx';
import { TempoForm, PaymentForm } from '../components/Forms.jsx';
import { juta, rp, tgl, tglJam } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

export default function DebtorDetail() {
  const { id } = useParams();
  const { role } = useAuth();
  const d = useDoc(`debtors/${id}`);
  const inv = useCollection('invoices', () => [where('debtorId', '==', id), orderBy('issuedAt', 'desc')], [id]);
  const pays = useCollection('payments', () => [where('debtorId', '==', id), orderBy('paidAt', 'desc')], [id]);
  const msgs = useCollection('outbox', () => [where('debtorId', '==', id), orderBy('createdAt', 'desc'), limit(20)], [id]);
  const promises = useCollection(`debtors/${id}/promises`, () => [orderBy('at', 'desc')], [id]);
  const [modal, setModal] = useState(null);
  const [pii, setPii] = useState(null);
  const [run, busy] = useAction();
  if (d.loading) return <Loading />;
  if (!d.data) return <p>Debitur tidak ditemukan.</p>;
  const debtor = d.data;
  const a = aging(inv.data);
  const reveal = async () => {
    const reason = prompt('Alasan membuka data sensitif (tercatat di log audit):');
    if (!reason) return;
    const r = await run(() => rpc('debtors.revealPII', { id, reason }));
    if (r) { setPii(r.pii); setTimeout(() => setPii(null), 60000); }
  };
  return (
    <div className="stack">
      <div className="row between center">
        <div><Link to="/debitur" className="small">← Debitur</Link><h1>{debtor.name} <span className="muted">{debtor.code}</span></h1>
          <p className="muted">Segmen {debtor.segment} · anggota sejak {tgl(debtor.memberSince)} · {debtor.blocked ? <b className="danger">diblokir: {debtor.blockedReason}</b> : 'aktif'}</p></div>
        <div className="row gap-s wrap">
          {can(role, ['petugas_penjualan', 'manajer_unit', 'ketua_pengurus', 'pengurus_usaha', 'bendahara']) && <Btn kind="primary" onClick={() => setModal({ t: 'tempo' })}>Usulkan tempo</Btn>}
          {can(role, ['petugas_penjualan', 'petugas_admin']) && <Btn onClick={() => run(() => rpc('debtors.cashPurchase', { id, amount: 0 }), 'Pembelian tunai dicatat')} disabled={busy}>+ Beli tunai</Btn>}
          {can(role, ['petugas_penjualan', 'manajer_unit', 'petugas_admin']) && <Btn onClick={() => setModal({ t: 'promise' })}>Catat janji bayar</Btn>}
          {can(role, ['ketua_pengurus', 'pengurus_usaha']) && <Btn kind="ghost" onClick={() => { const reason = prompt(debtor.blocked ? 'Alasan membuka blokir:' : 'Alasan memblokir tempo baru:'); if (reason) run(() => rpc('debtors.setBlocked', { id, blocked: !debtor.blocked, reason }), 'Status diperbarui'); }}>{debtor.blocked ? 'Buka blokir' : 'Blokir tempo'}</Btn>}
        </div>
      </div>
      <div className="grid kpis">
        <Kpi label="Eksposur" value={juta(a.total)} sub={`batas ${juta(debtor.limit)}`} zone={a.total > debtor.limit ? 'M' : a.total > 0.8 * debtor.limit ? 'K' : 'H'} />
        <Kpi label="Belum jatuh tempo" value={juta(a.notDue)} />
        <Kpi label="Lewat 1–14 hari" value={juta(a.overdue1_14)} />
        <Kpi label="Lewat > 14 hari" value={juta(a.overdue14)} zone={a.overdue14 > 0 ? 'M' : 'H'} />
        <Kpi label="Beli tunai" value={`${debtor.cashPurchases || 0}×`} sub="syarat warung baru: 3×" />
        <Kpi label="Janji diingkari" value={debtor.brokenPromises || 0} />
      </div>
      <div className="grid two">
        <Card title="Prediksi gagal bayar (AI)" subtitle={debtor.scoredAt ? `Dinilai ${tglJam(debtor.scoredAt)} · model ${debtor.modelVersion}` : 'Belum dinilai'}>
          <div className="row gap center"><BandBadge band={debtor.riskBand} pd={debtor.pd} /></div>
          {debtor.riskDrivers?.length > 0 && <><h4>Pemicu utama</h4><ul className="bars">{debtor.riskDrivers.map((x) => <li key={x.name}><span>{x.name}</span><i style={{ width: `${Math.min(100, x.contribution * 60)}%` }} /></li>)}</ul></>}
          {debtor.riskBand && <div className="alert info small"><b>Saran tindakan dini:</b> {recommendation(debtor.riskBand)} <i>Keputusan tetap pada pemilik risiko (lini pertama).</i></div>}
        </Card>
        <Card title="Data sensitif" subtitle="Terenkripsi AES-256-GCM; tersamar secara default">
          <dl className="dl">
            <dt>Pemilik</dt><dd>{pii ? pii.ownerName : debtor.ownerMasked}</dd>
            <dt>NIK</dt><dd>{pii ? pii.nik : debtor.nikMasked}</dd>
            <dt>Telepon</dt><dd>{pii ? pii.phone : debtor.phoneMasked}</dd>
            <dt>Alamat</dt><dd>{pii ? pii.address : '••••••'}</dd>
            <dt>Email</dt><dd>{pii ? pii.email : '••••••'}</dd>
          </dl>
          {can(role, ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit', 'petugas_admin', 'petugas_penjualan', 'pengawas']) && <Btn kind="ghost sm" disabled={busy} onClick={pii ? () => setPii(null) : reveal}>{pii ? 'Sembunyikan' : 'Buka data (dicatat)'}</Btn>}
          {pii && <p className="small muted">Otomatis tersembunyi kembali dalam 60 detik.</p>}
        </Card>
      </div>
      <Card title="Piutang">
        <DataTable dataset={`piutang_${debtor.code}`} title={`Piutang ${debtor.name}`} rows={inv.data} search={false} columns={[
          { label: 'Terbit', value: (r) => tgl(r.issuedAt) }, { label: 'Jatuh tempo', value: (r) => tgl(r.dueAt) },
          { label: 'Nilai', key: 'amount', align: 'right', render: (r) => rp(r.amount) },
          { label: 'Sisa', value: (r) => outstandingOf(r), align: 'right', render: (r) => rp(outstandingOf(r)) },
          { label: 'Hari lewat', value: (r) => (r.status === 'aktif' ? daysPastDue(r) : 0), align: 'right' },
          { label: 'Status', key: 'status' }, { label: 'Perpanjangan', key: 'extensions', align: 'right' },
          { label: 'Cek riwayat', value: (r) => (r.historyChecked ? 'ya' : 'TIDAK') },
          { label: '', noExport: true, render: (r) => r.status === 'aktif' && (
            <div className="row gap-s">
              {can(role, ['petugas_admin', 'bendahara']) && <Btn kind="sm" onClick={(e) => { e.stopPropagation(); setModal({ t: 'pay', inv: r }); }}>Bayar</Btn>}
              {can(role, ['manajer_unit']) && <Btn kind="ghost sm" onClick={(e) => { e.stopPropagation(); setModal({ t: 'ext', inv: r }); }}>Perpanjang</Btn>}
              {can(role, ['bendahara']) && daysPastDue(r) > 60 && <Btn kind="ghost sm" onClick={async (e) => { e.stopPropagation(); const reason = prompt('Alasan usulan penghapusan (diputuskan Rapat Anggota):'); if (reason) await run(() => rpc('decisions.propose', { type: 'penghapusan', invoiceId: r.id, reason }), 'Usulan penghapusan dikirim'); }}>Usul hapus</Btn>}
            </div>) },
        ]} />
      </Card>
      <div className="grid two">
        <Card title="Pembayaran"><DataTable search={false} pageSize={8} rows={pays.data} columns={[{ label: 'Tanggal', value: (r) => tgl(r.paidAt) }, { label: 'Nilai', key: 'amount', align: 'right', render: (r) => rp(r.amount) }, { label: 'Metode', key: 'method' }, { label: 'Sumber', key: 'source' }]} /></Card>
        <Card title="Notifikasi ke debitur"><DataTable search={false} pageSize={8} rows={msgs.data} columns={[{ label: 'Waktu', value: (r) => tglJam(r.createdAt) }, { label: 'Kanal', key: 'channel' }, { label: 'Jenis', key: 'template' }, { label: 'Status', key: 'status' }]} /></Card>
      </div>
      <Card title="Janji bayar"><DataTable search={false} pageSize={6} rows={promises.data} columns={[{ label: 'Tanggal janji', key: 'promiseDate' }, { label: 'Nilai', key: 'amount', align: 'right', render: (r) => rp(r.amount) }, { label: 'Catatan', key: 'note' }, { label: 'Status', key: 'status' }]} /></Card>
      {modal?.t === 'tempo' && <Modal title="Usulan tempo" onClose={() => setModal(null)}><TempoForm debtor={{ ...debtor, id }} invoices={inv.data} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'ext' && <Modal title="Usulan perpanjangan tempo" onClose={() => setModal(null)}><TempoForm debtor={{ ...debtor, id }} extension={modal.inv} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'pay' && <Modal title="Catat pembayaran" onClose={() => setModal(null)}><PaymentForm invoice={modal.inv} onDone={() => setModal(null)} /></Modal>}
      {modal?.t === 'promise' && <Modal title="Janji bayar" onClose={() => setModal(null)}><PromiseForm id={id} onDone={() => setModal(null)} /></Modal>}
    </div>
  );
}

function PromiseForm({ id, onDone }) {
  const [f, setF] = useState({ promiseDate: '', amount: '', note: '' });
  const [run, busy] = useAction();
  return (
    <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await run(() => rpc('debtors.promise', { id, ...f, amount: Number(f.amount || 0) }), 'Janji bayar dicatat; dipantau otomatis')) onDone(); }}>
      <Field label="Tanggal janji"><input type="date" value={f.promiseDate} onChange={(e) => setF({ ...f, promiseDate: e.target.value })} required /></Field>
      <Field label="Nilai (Rp)"><input type="number" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
      <Field label="Catatan"><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      <Btn kind="primary" disabled={busy}>Simpan</Btn>
    </form>
  );
}
