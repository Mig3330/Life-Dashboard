// Sign-in and storage. Everything is kept on the device first and synced by Firestore when online.
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, deleteDoc, onSnapshot, getDocsFromCache, writeBatch, waitForPendingWrites, terminate, clearIndexedDbPersistence } from 'firebase/firestore';
let fs, auth, uid;
const listeners = { error: () => {} };
const col = () => collection(fs, 'users', uid, 'items');
const guard = p => { p.catch(e => listeners.error(e)); return Promise.resolve(); };
// Firestore cannot hold a list inside a list, so inner lists are wrapped on the way in and unwrapped on the way out.
const pack = (v, inList) => Array.isArray(v) ? (inList ? { _list: v.map(x => pack(x, true)) } : v.map(x => pack(x, true))) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)])) : v;
const unpack = v => Array.isArray(v) ? v.map(unpack) : v && typeof v === 'object' ? (Array.isArray(v._list) ? v._list.map(unpack) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x)]))) : v;
const read = s => ({ empty: s.empty, metadata: s.metadata, docs: s.docs.map(d => ({ id: d.id, data: () => unpack(d.data()) })) });
export const backend = {
  start(cfg, onUser) {
    const app = initializeApp(cfg);
    fs = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    auth = getAuth(app);
    onAuthStateChanged(auth, u => { uid = u?.uid; onUser(u ? { email: u.email, id: u.uid } : null); });
  },
  onError(f) { listeners.error = f; },
  signIn() { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return signInWithPopup(auth, p); },
  // Copies on this device are removed at sign-out, but only once every change has reached the server.
  async signOut() { await waitForPendingWrites(fs); await signOut(auth); await terminate(fs); await clearIndexedDbPersistence(fs).catch(() => {}); },
  synced: () => waitForPendingWrites(fs),
  // Not awaiting the server is deliberate: offline, these promises stay pending until reconnection.
  db: {
    doc: p => { const id = p.split('/')[1]; return { set: d => guard(setDoc(doc(col(), id), pack(d))), delete: () => guard(deleteDoc(doc(col(), id))) }; },
    // The device copy is shown at once; the live listener can take 10 s to give up on a bad connection.
    watch: (next, err) => { let live = false; getDocsFromCache(col()).then(s => { if (!live) next(read(s)); }, () => {}); return onSnapshot(col(), { includeMetadataChanges: true }, s => { live = true; next(read(s)); }, err); },
    fromDevice: () => getDocsFromCache(col()).then(read),
  },
  async importAll(items) {
    const e = Object.entries(items);
    for (let i = 0; i < e.length; i += 400) { const b = writeBatch(fs); e.slice(i, i + 400).forEach(([id, v]) => b.set(doc(col(), id), pack(v))); guard(b.commit()); }
  },
};
