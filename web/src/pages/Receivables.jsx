import { useState } from 'react';
import { Link } from 'react-router-dom';
import { where, orderBy, limit } from 'firebase/firestore';
import { daysPastDue, outstandingOf } from '@domain';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, Btn, Modal, Tabs } from '../components/ui.jsx';
import { PaymentForm } from '../components/Forms.jsx';
import { rp, tgl } from '../lib/format.js';
import { useAuth, can } from '../lib/auth.jsx';

export default function Receivables() {
  const { role } = useAuth();
  const [tab, setTab] = useState('aktif');
  const inv = useCollection('invoices', () => [where('status', '==', tab), orderBy('dueAt', 'asc')], [tab]);
  const pays = useCollection('payments', () => [orderBy('paidAt', 'desc'), limit(200)]);
  const [pay, setPay] = useState(null);
  return (
    <div className="stack">
      <h1>Piutang & pembayaran</h1>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'aktif', label: 'Aktif' }, { id: 'lunas', label: 'Lunas' }, { id: 'dihapus', label: 'Dihapus' }, { id: 'bayar', label: 'Riwayat pembayaran' }]} />
      {tab !== 'bayar' ? (
        <Card>
          <DataTable dataset={`piutang_${tab}`} title={`Daftar Piutang ${tab}`} rows={inv.data} columns={[
            { label: 'Warung', key: 'debtorName', render: (r) => <Link to={`/debitur/${r.debtorId}`}>{r.debtorName}</Link> },
            { label: 'Jenis', key: 'kind' }, { label: 'Terbit', value: (r) => tgl(r.issuedAt) }, { label: 'Jatuh tempo', value: (r) => tgl(r.dueAt) },
            { label: 'Nilai', key: 'amount', align: 'right', render: (r) => rp(r.amount) },
            { label: 'Sisa', value: outstandingOf, align: 'right', render: (r) => rp(outstandingOf(r)) },
            { label: 'Hari lewat', value: (r) => (r.status === 'aktif' ? daysPastDue(r) : ''), align: 'right', render: (r) => { const x = r.status === 'aktif' ? daysPastDue(r) : 0; return <span className={x > 14 ? 'danger' : ''}>{x || ''}</span>; } },
            { label: 'Bersyarat', value: (r) => (r.conditional ? 'ya' : '') },
            { label: 'Cek riwayat', value: (r) => (r.historyChecked ? 'ya' : 'TIDAK') },
            { label: '', noExport: true, render: (r) => r.status === 'aktif' && can(role, ['petugas_admin', 'bendahara']) && <Btn kind="sm" onClick={() => setPay(r)}>Bayar</Btn> },
          ]} />
        </Card>
      ) : (
        <Card><DataTable dataset="pembayaran" title="Riwayat Pembayaran" rows={pays.data} columns={[
          { label: 'Tanggal', value: (r) => tgl(r.paidAt) }, { label: 'Warung', key: 'debtorName' },
          { label: 'Nilai', key: 'amount', align: 'right', render: (r) => rp(r.amount) }, { label: 'Metode', key: 'method' },
          { label: 'Sumber', key: 'source' }, { label: 'Ref eksternal', key: 'externalRef' },
        ]} /></Card>
      )}
      {pay && <Modal title="Catat pembayaran" onClose={() => setPay(null)}><PaymentForm invoice={pay} onDone={() => setPay(null)} /></Modal>}
    </div>
  );
}
