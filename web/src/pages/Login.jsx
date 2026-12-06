import { useState } from 'react';
import { signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, sendPasswordResetEmail } from 'firebase/auth';
import { auth, rpc } from '../lib/firebase.js';

export default function Login() {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const done = () => rpc('audit.log', { action: 'auth.login' }).catch(() => {});
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await signInWithEmailAndPassword(auth, email, pw); await done(); } catch (x) { setErr('Email atau kata sandi salah.'); } finally { setBusy(false); }
  };
  return (
    <div className="center-page login">
      <form className="card" onSubmit={submit}>
        <div className="brand big"><span className="logo">▲</span><div><b>KKMP Risiko Piutang</b><small>Koperasi Kelurahan Merah Putih</small></div></div>
        <p className="muted small">Sistem pengelolaan risiko piutang: tata kelola, register risiko, pemantauan batas, dan peringatan dini gagal bayar.</p>
        <label className="field"><span>Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></label>
        <label className="field"><span>Kata sandi</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="current-password" /></label>
        {err && <div className="alert critical">{err}</div>}
        <button className="btn primary" disabled={busy}>Masuk</button>
        <button type="button" className="btn" onClick={async () => { try { await signInWithPopup(auth, new GoogleAuthProvider()); await done(); } catch (x) { setErr(x.message); } }}>Masuk dengan Google</button>
        <button type="button" className="btn ghost sm" onClick={async () => { if (!email) return setErr('Isi email dulu.'); await sendPasswordResetEmail(auth, email).catch(() => {}); setErr('Jika email terdaftar, tautan atur ulang telah dikirim.'); }}>Lupa kata sandi?</button>
        {import.meta.env.VITE_USE_EMULATORS === 'true' && <p className="small muted">Mode emulator — akun demo: <code>ketua@kkmp.test</code>, <code>bendahara@kkmp.test</code>, <code>manajer@kkmp.test</code>, <code>pengawas@kkmp.test</code>, <code>admin@kkmp.test</code> … kata sandi <code>kkmp12345</code></p>}
      </form>
    </div>
  );
}
