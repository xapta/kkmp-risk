import { db, auth } from '../lib/firebase.js';
import { writeAudit } from '../lib/audit.js';
import { ROLES } from '../domain/index.js';
import { need, str } from './_util.js';

export async function setRole(ctx, input) {
  const uid = str(input.uid, 'uid');
  const role = input.role;
  need(ROLES[role], 'Peran tidak dikenal');
  need(uid !== ctx.uid || role === 'admin', 'Admin tidak dapat menurunkan perannya sendiri.');
  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { role });
  await db.doc(`users/${uid}`).set({
    email: user.email || null, name: input.name || user.displayName || user.email, role, active: input.active !== false,
    updatedBy: ctx.uid, updatedAt: new Date().toISOString(),
  }, { merge: true });
  if (input.active === false) await auth.updateUser(uid, { disabled: true });
  await auth.revokeRefreshTokens(uid);
  await writeAudit({ actor: ctx, action: 'user.set_role', target: `users/${uid}`, details: { role, active: input.active !== false } });
  return { ok: true };
}

export async function inviteUser(ctx, input) {
  const email = str(input.email, 'Email', { max: 200 }).toLowerCase();
  need(ROLES[input.role], 'Peran tidak dikenal');
  let user;
  try { user = await auth.getUserByEmail(email); } catch { user = await auth.createUser({ email, displayName: input.name || email, emailVerified: false }); }
  await setRole(ctx, { uid: user.uid, role: input.role, name: input.name });
  const link = await auth.generatePasswordResetLink(email).catch(() => null);
  if (link) await db.collection('mail').add({ to: [email], message: { subject: 'Undangan Sistem Risiko Piutang KKMP', text: `Anda diundang sebagai ${ROLES[input.role]}. Atur kata sandi: ${link}` } });
  return { uid: user.uid };
}
