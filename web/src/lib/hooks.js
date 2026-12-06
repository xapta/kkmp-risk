import { useEffect, useState } from 'react';
import { doc, onSnapshot, collection, query } from 'firebase/firestore';
import { db } from './firebase.js';

/** Dokumen real-time. */
export function useDoc(path) {
  const [s, set] = useState({ data: null, loading: true, error: null });
  useEffect(() => {
    if (!path) return undefined;
    return onSnapshot(doc(db, path), (d) => set({ data: d.exists() ? { id: d.id, ...d.data() } : null, loading: false, error: null }),
      (error) => set({ data: null, loading: false, error }));
  }, [path]);
  return s;
}

/** Koleksi real-time. `build` = (collectionRef) => [constraints...] ; deps mengontrol langganan ulang. */
export function useCollection(path, build = () => [], deps = []) {
  const [s, set] = useState({ data: [], loading: true, error: null });
  useEffect(() => {
    if (!path) return undefined;
    const q = query(collection(db, path), ...build());
    return onSnapshot(q, (snap) => set({ data: snap.docs.map((d) => ({ id: d.id, ...d.data() })), loading: false, error: null }),
      (error) => set({ data: [], loading: false, error }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  return s;
}
