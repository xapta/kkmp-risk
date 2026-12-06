// Menjadikan satu akun sebagai Administrator TI (dipakai workflow "2 - Jadikan admin").
// Akun harus sudah pernah masuk ke aplikasi minimal sekali.
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const projectId = process.env.PROJECT_ID;
if (!email || !projectId) { console.error('ADMIN_EMAIL dan PROJECT_ID wajib diisi.'); process.exit(1); }

initializeApp({ credential: applicationDefault(), projectId });
let user;
try { user = await getAuth().getUserByEmail(email); } catch {
  console.error('Akun belum ditemukan. Buka aplikasi, masuk sekali dengan akun tersebut, lalu jalankan ulang workflow ini.');
  process.exit(1);
}
await getAuth().setCustomUserClaims(user.uid, { ...(user.customClaims || {}), role: 'admin' });
await getAuth().revokeRefreshTokens(user.uid);
await getFirestore().doc(`users/${user.uid}`).set({ email, role: 'admin', active: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
console.log('Berhasil: akun tersebut sekarang Administrator. Keluar lalu masuk lagi di aplikasi.');
