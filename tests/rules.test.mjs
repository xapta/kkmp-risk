// Uji aturan keamanan Firestore (RBAC) dengan @firebase/rules-unit-testing.
// Jalankan: npm run test:rules  (menyalakan emulator Firestore lalu menjalankan berkas ini)
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, collection, getDocs, query, where } from 'firebase/firestore';

let env;
const as = (role, uid = `u-${role}`) => env.authenticatedContext(uid, { role }).firestore();

before(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  env = await initializeTestEnvironment({
    projectId: 'demo-kkmp-rules',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host, port: Number(port) },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'debtors/d1'), { name: 'Warung A', pii: { ct: 'x' } });
    await setDoc(doc(db, 'invoices/i1'), { debtorId: 'd1', amount: 1000000 });
    await setDoc(doc(db, 'auditLogs/a1'), { action: 'x' });
    await setDoc(doc(db, 'capacity/c1'), { liquidity: 1 });
    await setDoc(doc(db, 'apiKeys/k1'), { hash: 'h' });
    await setDoc(doc(db, 'notifications/n1'), { targetRoles: ['bendahara'], title: 't' });
    await setDoc(doc(db, 'users/u-bendahara'), { name: 'B' });
  });
});

test('pengguna tanpa login tidak dapat membaca apa pun', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'debtors/d1')));
  await assertFails(getDoc(doc(db, 'invoices/i1')));
});

test('akun tanpa peran ditolak', async () => {
  const db = env.authenticatedContext('nobody').firestore();
  await assertFails(getDoc(doc(db, 'debtors/d1')));
});

test('peran bisnis dapat membaca debitur & piutang', async () => {
  for (const r of ['ketua_pengurus', 'bendahara', 'manajer_unit', 'petugas_penjualan', 'pengawas']) {
    await assertSucceeds(getDoc(doc(as(r), 'debtors/d1')));
    await assertSucceeds(getDoc(doc(as(r), 'invoices/i1')));
  }
});

test('admin TI tidak dapat membaca data nasabah (least privilege)', async () => {
  await assertFails(getDoc(doc(as('admin'), 'debtors/d1')));
  await assertFails(getDoc(doc(as('admin'), 'invoices/i1')));
});

test('tidak ada peran yang dapat menulis langsung dari klien', async () => {
  for (const r of ['ketua_pengurus', 'bendahara', 'admin', 'pengawas']) {
    await assertFails(setDoc(doc(as(r), 'invoices/i2'), { amount: 1 }));
    await assertFails(setDoc(doc(as(r), 'auditLogs/a2'), { action: 'forge' }));
    await assertFails(setDoc(doc(as(r), 'debtors/d1'), { name: 'ubah' }, { merge: true }));
  }
});

test('log audit hanya untuk pengawas, auditor, admin, ketua', async () => {
  for (const r of ['pengawas', 'auditor', 'admin', 'ketua_pengurus']) await assertSucceeds(getDoc(doc(as(r), 'auditLogs/a1')));
  for (const r of ['bendahara', 'petugas_penjualan', 'manajer_unit']) await assertFails(getDoc(doc(as(r), 'auditLogs/a1')));
});

test('kapasitas risiko hanya untuk manajemen', async () => {
  await assertSucceeds(getDoc(doc(as('bendahara'), 'capacity/c1')));
  await assertFails(getDoc(doc(as('petugas_penjualan'), 'capacity/c1')));
});

test('kunci API hanya untuk admin', async () => {
  await assertSucceeds(getDoc(doc(as('admin'), 'apiKeys/k1')));
  await assertFails(getDoc(doc(as('ketua_pengurus'), 'apiKeys/k1')));
});

test('notifikasi hanya untuk peran yang dituju', async () => {
  await assertSucceeds(getDocs(query(collection(as('bendahara'), 'notifications'), where('targetRoles', 'array-contains', 'bendahara'))));
  await assertFails(getDoc(doc(as('petugas_penjualan'), 'notifications/n1')));
});

test('koleksi tak dikenal ditolak', async () => {
  await assertFails(getDoc(doc(as('ketua_pengurus'), 'rahasia/x')));
});
