import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { where, orderBy, limit } from 'firebase/firestore';
import { useAuth, can } from '../lib/auth.jsx';
import { useCollection, useDoc } from '../lib/hooks.js';
import { ROLE_LABEL, tglJam } from '../lib/format.js';
import { ZoneBadge } from './ui.jsx';

const BIZ = ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit', 'petugas_penjualan', 'petugas_admin', 'pengawas', 'auditor'];
const MGMT = ['ketua_pengurus', 'pengurus_usaha', 'bendahara', 'manajer_unit', 'pengawas', 'auditor'];
export const NAV = [
  { group: 'Pemantauan' },
  { to: '/', label: 'Dasbor operasional', roles: BIZ, end: true },
  { to: '/eksekutif', label: 'Dasbor eksekutif', roles: MGMT },
  { to: '/prediksi', label: 'Analisis prediktif (AI)', roles: MGMT },
  { group: 'Piutang' },
  { to: '/debitur', label: 'Debitur / warung', roles: BIZ },
  { to: '/piutang', label: 'Piutang & pembayaran', roles: BIZ },
  { to: '/keputusan', label: 'Usulan & keputusan', roles: BIZ },
  { group: 'Tata kelola risiko' },
  { to: '/tata-kelola/kewenangan', label: 'Kepemilikan & kewenangan', roles: BIZ },
  { to: '/tata-kelola/batas', label: 'Kapasitas, selera, toleransi', roles: MGMT },
  { to: '/tata-kelola/eskalasi', label: 'Buku eskalasi', roles: BIZ },
  { to: '/tata-kelola/pengawasan', label: 'Pengawasan & temuan', roles: BIZ },
  { group: 'Register risiko' },
  { to: '/register/konteks', label: 'Lingkup, konteks, kriteria', roles: BIZ },
  { to: '/register', label: 'Register & peta risiko', roles: BIZ, end: true },
  { to: '/register/kri', label: 'Indikator risiko utama', roles: BIZ },
  { group: 'Laporan & kepatuhan' },
  { to: '/laporan', label: 'Laporan & ekspor', roles: MGMT },
  { to: '/notifikasi', label: 'Notifikasi', roles: '*' },
  { to: '/audit', label: 'Log audit', roles: ['admin', 'pengawas', 'auditor', 'ketua_pengurus'] },
  { group: 'Administrasi' },
  { to: '/integrasi', label: 'Integrasi API & webhook', roles: ['admin'] },
  { to: '/pengguna', label: 'Pengguna & peran', roles: ['admin'] },
];

/** Penjaga rute: cocokkan prefiks terpanjang di NAV; halaman di luar NAV hanya untuk peran bisnis. */
export function allowedPath(path, role) {
  const items = NAV.filter((n) => n.to).sort((a, b) => b.to.length - a.to.length);
  const hit = items.find((n) => (n.to === '/' ? path === '/' : path === n.to || path.startsWith(`${n.to}/`)));
  if (!hit) return true;
  if (path === '/' && role === 'admin') return true; // diarahkan ke /pengguna
  return hit.roles === '*' || hit.roles.includes(role);
}

export default function Layout() {
  const { user, role, profile, logout } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const notif = useCollection('notifications', () => [where('targetRoles', 'array-contains', role || '-'), orderBy('createdAt', 'desc'), limit(30)], [role]);
  const unread = notif.data.filter((n) => !(n.readBy || []).includes(user.uid)).length;
  const metrics = useDoc(can(role, BIZ) ? 'metrics/current' : null);
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><span className="logo" aria-hidden>▲</span><div><b>KKMP Risiko</b><small>Piutang · Sadar Sejahtera</small></div></div>
        <nav>
          {NAV.map((n, i) => (n.group ? <div key={i} className="nav-g">{n.group}</div> : can(role, n.roles) && (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'on' : '')}>
              {n.label}{n.to === '/notifikasi' && unread > 0 && <span className="pill">{unread}</span>}
            </NavLink>
          )))}
        </nav>
      </aside>
      <div className="main">
        <header className="top">
          <div className="row gap center">
            {metrics.data && <><span className="muted small">Zona portofolio</span><ZoneBadge z={metrics.data.overallZone} /><span className="muted small">diperbarui {tglJam(metrics.data.updatedAt)}</span><span className="live" title="Tersambung real-time">● live</span></>}
          </div>
          <div className="row gap center">
            <button className="btn ghost" onClick={() => nav('/notifikasi')} aria-label="Notifikasi">🔔{unread > 0 && <span className="pill">{unread}</span>}</button>
            <div className="who"><b>{profile?.name || user.email}</b><small>{ROLE_LABEL[role] || 'Belum ada peran'}</small></div>
            <button className="btn ghost" onClick={logout}>Keluar</button>
          </div>
        </header>
        <main className="content">{allowedPath(location.pathname, role) ? <Outlet /> : <div className="card"><h3>Tidak berwenang</h3><p className="muted">Peran {ROLE_LABEL[role] || role} tidak memiliki akses ke halaman ini. Akses data dibatasi menurut peran (data nasabah bersifat sensitif).</p></div>}</main>
      </div>
    </div>
  );
}
