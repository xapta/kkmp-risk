import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, persistentLocalCache } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';

const env = import.meta.env;
const emu = env.VITE_USE_EMULATORS === 'true';
export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'localhost',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-kkmp',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});
export const auth = getAuth(app);
export const db = initializeFirestore(app, emu ? {} : { localCache: persistentLocalCache() });
export const functions = getFunctions(app, env.VITE_FUNCTIONS_REGION || 'asia-southeast2');
if (emu) {
  const host = location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
  connectFunctionsEmulator(functions, host, 5001);
}

const rpcFn = httpsCallable(functions, 'rpc', { timeout: 120000 });
/** Panggil aksi bisnis di server (RBAC & pemisahan fungsi ditegakkan di server). */
export async function rpc(action, data = {}) {
  try {
    const r = await rpcFn({ action, data });
    return r.data;
  } catch (e) {
    throw new Error(e.message?.replace(/^.*?: /, '') || 'Gagal');
  }
}
export const ensureProfile = httpsCallable(functions, 'ensureProfile');
