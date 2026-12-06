import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth.jsx';
import { ToastProvider, Loading } from './components/ui.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';

const P = {
  Dashboard: lazy(() => import('./pages/Dashboard.jsx')),
  Executive: lazy(() => import('./pages/Executive.jsx')),
  Prediction: lazy(() => import('./pages/Prediction.jsx')),
  Debtors: lazy(() => import('./pages/Debtors.jsx')),
  DebtorDetail: lazy(() => import('./pages/DebtorDetail.jsx')),
  Receivables: lazy(() => import('./pages/Receivables.jsx')),
  Decisions: lazy(() => import('./pages/Decisions.jsx')),
  Authority: lazy(() => import('./pages/Authority.jsx')),
  Limits: lazy(() => import('./pages/Limits.jsx')),
  Escalations: lazy(() => import('./pages/Escalations.jsx')),
  Oversight: lazy(() => import('./pages/Oversight.jsx')),
  Context: lazy(() => import('./pages/Context.jsx')),
  Register: lazy(() => import('./pages/Register.jsx')),
  Kri: lazy(() => import('./pages/Kri.jsx')),
  Reports: lazy(() => import('./pages/Reports.jsx')),
  Notifications: lazy(() => import('./pages/Notifications.jsx')),
  Audit: lazy(() => import('./pages/Audit.jsx')),
  Integrations: lazy(() => import('./pages/Integrations.jsx')),
  Users: lazy(() => import('./pages/Users.jsx')),
};

function Gate() {
  const { loading, user, role } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Login />;
  if (!role) return <div className="center-page"><div className="card"><h3>Menunggu peran</h3><p>Akun <b>{user.email}</b> sudah terdaftar, tetapi administrator belum menetapkan peran Anda. Hubungi administrator koperasi.</p></div></div>;
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={role === 'admin' ? <Navigate to="/pengguna" /> : <P.Dashboard />} />
          <Route path="eksekutif" element={<P.Executive />} />
          <Route path="prediksi" element={<P.Prediction />} />
          <Route path="debitur" element={<P.Debtors />} />
          <Route path="debitur/:id" element={<P.DebtorDetail />} />
          <Route path="piutang" element={<P.Receivables />} />
          <Route path="keputusan" element={<P.Decisions />} />
          <Route path="tata-kelola/kewenangan" element={<P.Authority />} />
          <Route path="tata-kelola/batas" element={<P.Limits />} />
          <Route path="tata-kelola/eskalasi" element={<P.Escalations />} />
          <Route path="tata-kelola/pengawasan" element={<P.Oversight />} />
          <Route path="register" element={<P.Register />} />
          <Route path="register/konteks" element={<P.Context />} />
          <Route path="register/kri" element={<P.Kri />} />
          <Route path="laporan" element={<P.Reports />} />
          <Route path="notifikasi" element={<P.Notifications />} />
          <Route path="audit" element={<P.Audit />} />
          <Route path="integrasi" element={<P.Integrations />} />
          <Route path="pengguna" element={<P.Users />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return <BrowserRouter><AuthProvider><ToastProvider><Gate /></ToastProvider></AuthProvider></BrowserRouter>;
}
