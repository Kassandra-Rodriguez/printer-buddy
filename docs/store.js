// Everything that talks to Firebase. The rest of the app doesn't know about it.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signOut as firebaseSignOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc,
  onSnapshot, setDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

export const configured = !firebaseConfig.apiKey.startsWith("PASTE");

let auth, db, uid, stops = [];
if (configured) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  // Keeps a copy on the device, so taps survive weak garage Wi-Fi.
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
}

export const onUser = callback => onAuthStateChanged(auth, user => { uid = user?.uid; callback(user); });
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const signUp = (email, password) => createUserWithEmailAndPassword(auth, email, password);
export const resetPassword = email => sendPasswordResetEmail(auth, email);
export const signOut = () => { stop(); return firebaseSignOut(auth); };

// Firestore can't hold a list inside a list, so each AMS is wrapped in an object.
const toCloud = p => ({ ...p, units: p.units.map(slots => ({ slots })) });
const fromCloud = p => ({ ...p, units: p.units.map(u => u.slots) });

export function watch({ printers, colors, todo, problem }) {
  stop();
  stops = [
    onSnapshot(collection(db, "users", uid, "printers"), { includeMetadataChanges: true },
      snap => printers(snap.docs.map(d => fromCloud(d.data())),
        { waiting: snap.metadata.hasPendingWrites, fromCache: snap.metadata.fromCache }), problem),
    onSnapshot(collection(db, "users", uid, "colors"), snap => colors(snap.docs.map(d => d.data())), problem),
    onSnapshot(collection(db, "users", uid, "todo"), snap => todo(snap.docs.map(d => d.data())), problem),
  ];
}
function stop() { stops.forEach(s => s()); stops = []; }

export const savePrinter = p => setDoc(doc(db, "users", uid, "printers", p.id), toCloud(p));
export const saveColor = c => setDoc(doc(db, "users", uid, "colors", c.id), c);
export const deleteColor = id => deleteDoc(doc(db, "users", uid, "colors", id));
export const saveTodo = t => setDoc(doc(db, "users", uid, "todo", t.id), t);
export const deleteTodo = id => deleteDoc(doc(db, "users", uid, "todo", id));
