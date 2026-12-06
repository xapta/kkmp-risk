import { AUTHORITY_MATRIX, THREE_LINES, ROLES } from '@domain';
import { useCollection } from '../lib/hooks.js';
import { Card } from '../components/ui.jsx';
import { ROLE_LABEL } from '../lib/format.js';

export default function Authority() {
  const users = useCollection('users');
  const byRole = (r) => users.data.filter((u) => u.role === r && u.active !== false).map((u) => u.name).join(', ') || <i className="muted">belum ada</i>;
  const R = (list) => list.map((r) => ROLE_LABEL[r] || r).join(' / ');
  return (
    <div className="stack">
      <h1>Kepemilikan risiko & kewenangan</h1>
      <Card title="Matriks kewenangan pemberian tempo (Tabel III.2)" subtitle="Disusun dengan kolom peran, bukan nama orang, agar tetap berlaku ketika pengurus berganti. Sistem menolak langkah yang dijalankan peran yang tidak berwenang, dan menolak satu orang memegang dua peran pada satu keputusan.">
        <div className="scroll-x"><table><thead><tr><th>Keputusan</th><th>Mengusulkan</th><th>Memutuskan</th><th>Mencatat</th><th>Mengawasi</th></tr></thead>
          <tbody>{Object.entries(AUTHORITY_MATRIX).map(([k, r]) => (
            <tr key={k}><td><b>{r.name}</b></td><td>{R(r.propose)}</td><td>{r.decideBody ? <>{r.decideBody}<div className="small muted">dicatat oleh {R(r.decide)} + no. notulen</div></> : R(r.decide)}</td><td>{R(r.record)}</td><td>{R(r.oversee)}{r.oversight ? <div className="small muted">{r.oversight}</div> : null}</td></tr>
          ))}</tbody></table></div>
      </Card>
      <Card title="Model tiga lini pada koperasi (Tabel V.2)" subtitle="Lini ketiga ditentukan oleh siapa yang paling bebas dari pekerjaan yang diperiksanya — teliti tidak sama dengan independen.">
        <div className="grid three">
          {Object.entries(THREE_LINES).map(([k, l]) => (
            <div key={k} className="line-box"><h4>{l.name}</h4>{l.who && <p>{l.who}</p>}{l.note && <p className="small muted">{l.note}</p>}
              {l.roles && <ul>{l.roles.map((r) => <li key={r}><b>{ROLE_LABEL[r]}</b>: {byRole(r)}</li>)}</ul>}</div>
          ))}
        </div>
      </Card>
      <Card title="Pemilik risiko per proses" subtitle="Langkah proses koperasi: pembelian, penyimpanan, penjualan, penagihan">
        <table><thead><tr><th>Proses</th><th>Pemilik risiko</th><th>Pemegang peran</th></tr></thead><tbody>
          {[['Pembelian stok', 'manajer_unit'], ['Penyimpanan & pengiriman', 'manajer_unit'], ['Penjualan & pemberian tempo', 'pengurus_usaha'], ['Penagihan piutang', 'manajer_unit'], ['Kas & pelaporan', 'bendahara'], ['Kebijakan & batas', 'ketua_pengurus']].map(([p, r]) => <tr key={p}><td>{p}</td><td>{ROLE_LABEL[r]}</td><td>{byRole(r)}</td></tr>)}
        </tbody></table>
        <p className="small muted">Peran yang tersedia: {Object.values(ROLES).join(' · ')}</p>
      </Card>
    </div>
  );
}
