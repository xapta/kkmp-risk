import { createContext, useContext, useEffect, useState } from 'react';
import { onIdTokenChanged, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, rpc, ensureProfile } from './firebase.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, role: null, profile: null });
  useEffect(() => onIdTokenChanged(auth, async (user) => {
    if (!user) return setState({ loading: false, user: null, role: null, profile: null });
    const tok = await user.getIdTokenResult();
    let profile = null;
    try { await ensureProfile(); profile = (await getDoc(doc(db, 'users', user.uid))).data() || null; } catch { /* abaikan */ }
    setState({ loading: false, user, role: tok.claims.role || null, profile });
  }), []);
  const logout = async () => { await rpc('audit.log', { action: 'auth.logout' }).catch(() => {}); await signOut(auth); };
  return <Ctx.Provider value={{ ...state, logout }}>{children}</Ctx.Provider>;
}

export const can = (role, roles) => roles === '*' || (role && roles.includes(role));
