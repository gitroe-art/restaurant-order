// ชั้นกลางระหว่างหน้าเว็บกับฐานข้อมูล
// - โหมดจำลอง (DEMO): เก็บใน localStorage ของเบราว์เซอร์ ไม่ต้องมี Firebase
//   เปิดอัตโนมัติเมื่อ config.js ยังเป็นค่าตัวอย่าง หรือใส่ ?demo=1 ที่ท้าย URL
//   หน้าลูกค้าและหน้าร้านที่เปิดในเบราว์เซอร์เดียวกันจะเห็นข้อมูลตรงกัน
// - โหมดจริง: ใช้ Firestore + Firebase Auth
// เมนูเก็บที่คอลเลกชัน "menu" (แก้จากหน้าร้าน) ส่วน MENU ใน config.js ใช้เป็นเมนูตั้งต้นเท่านั้น
import { firebaseConfig, MENU as DEFAULT_MENU } from "./config.js";

export const DEMO =
  new URLSearchParams(location.search).get("demo") === "1" ||
  firebaseConfig.apiKey === "YOUR_API_KEY";

const V = "https://www.gstatic.com/firebasejs/10.12.2/";
const ms = t => (t && t.toMillis ? t.toMillis() : typeof t === "number" ? t : Date.now());
const norm = (id, d) => ({ id, ...d, createdAtMs: ms(d.createdAt) });
const clean = o => JSON.parse(JSON.stringify(o)); // ตัดค่า undefined ที่ Firestore ไม่รับ
const bySort = (a, b) => (a.sort ?? 0) - (b.sort ?? 0);
const seedList = () => DEFAULT_MENU.map((x, i) => ({ ...x, sort: i, available: true }));

// ---------- โหมดจำลอง ----------
const KEY = "demoOrders", MK = "demoMenu";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = o => { localStorage.setItem(KEY, JSON.stringify(o)); emit(); };
const readMenu = () => {
  let m = null;
  try { m = JSON.parse(localStorage.getItem(MK)); } catch {}
  if (!Array.isArray(m)) { m = seedList(); localStorage.setItem(MK, JSON.stringify(m)); }
  return m;
};
const writeMenu = m => { localStorage.setItem(MK, JSON.stringify(m)); memit(); };
const subs = new Set(), msubs = new Set();
const emit = () => subs.forEach(f => f());
const memit = () => msubs.forEach(f => f());
window.addEventListener("storage", e => { if (e.key === KEY) emit(); if (e.key === MK) memit(); });

const demo = {
  async addOrder(data) {
    const id = "demo" + Math.random().toString(36).slice(2, 10);
    const all = read();
    all[id] = { ...data, createdAt: Date.now() };
    write(all);
    return id;
  },
  watchOrder(id, cb) {
    const f = () => { const o = read()[id]; cb(o ? norm(id, o) : null); };
    subs.add(f); f();
    return () => subs.delete(f);
  },
  watchOrders(cb) {
    const f = () => cb(Object.entries(read()).map(([id, d]) => norm(id, d)).sort((a, b) => b.createdAtMs - a.createdAtMs));
    subs.add(f); f();
    return () => subs.delete(f);
  },
  async updateOrder(id, patch) {
    const all = read();
    if (all[id]) { all[id] = { ...all[id], ...patch }; write(all); }
  },
  async fetchPaid(fromMs, toMs) {
    return Object.entries(read()).map(([id, d]) => norm(id, d))
      .filter(o => o.paid && o.paidAt >= fromMs && o.paidAt < toMs)
      .sort((a, b) => a.paidAt - b.paidAt);
  },
  watchMenu(cb) {
    const f = () => cb(readMenu().slice().sort(bySort));
    msubs.add(f); f();
    return () => msubs.delete(f);
  },
  async saveMenuItem(item) {
    const m = readMenu();
    const id = item.id || "i" + Math.random().toString(36).slice(2, 9);
    const next = clean({ ...item, id });
    const i = m.findIndex(x => x.id === id);
    if (i >= 0) m[i] = next; else m.push(next);
    writeMenu(m);
    return id;
  },
  async deleteMenuItem(id) { writeMenu(readMenu().filter(x => x.id !== id)); },
  async seedMenu() { writeMenu(seedList()); },
  onUser(cb) { cb({ email: "demo" }); },
  async login() {},
  async logout() { location.reload(); },
};

// ---------- โหมดจริง (Firebase) ----------
let fbP = null;
function fb() {
  return fbP || (fbP = (async () => {
    const [a, f, au] = await Promise.all([
      import(V + "firebase-app.js"), import(V + "firebase-firestore.js"), import(V + "firebase-auth.js"),
    ]);
    const app = a.initializeApp(firebaseConfig);
    return { f, au, db: f.getFirestore(app), auth: au.getAuth(app) };
  })());
}
function lazyUnsub(p) { let off = false, u = null; p.then(x => { u = x; if (off) u(); }); return () => { off = true; u && u(); }; }

const real = {
  async addOrder(data) {
    const { f, db } = await fb();
    const ref = await f.addDoc(f.collection(db, "orders"), { ...data, createdAt: f.serverTimestamp() });
    return ref.id;
  },
  watchOrder(id, cb) {
    return lazyUnsub(fb().then(({ f, db }) =>
      f.onSnapshot(f.doc(db, "orders", id), s => cb(s.exists() ? norm(s.id, s.data({ serverTimestamps: "estimate" })) : null))));
  },
  watchOrders(cb, onErr) {
    return lazyUnsub(fb().then(({ f, db }) =>
      f.onSnapshot(f.query(f.collection(db, "orders"), f.orderBy("createdAt", "desc"), f.limit(100)),
        s => cb(s.docs.map(d => norm(d.id, d.data({ serverTimestamps: "estimate" })))), onErr)));
  },
  async updateOrder(id, patch) {
    const { f, db } = await fb();
    await f.updateDoc(f.doc(db, "orders", id), patch);
  },
  // ออเดอร์ที่ชำระแล้วในช่วงเวลา (ค้นด้วยฟิลด์ paidAt ฟิลด์เดียว จึงไม่ต้องสร้าง index)
  async fetchPaid(fromMs, toMs) {
    const { f, db } = await fb();
    const s = await f.getDocs(f.query(f.collection(db, "orders"),
      f.where("paidAt", ">=", fromMs), f.where("paidAt", "<", toMs), f.orderBy("paidAt")));
    return s.docs.map(d => norm(d.id, d.data({ serverTimestamps: "estimate" }))).filter(o => o.paid);
  },
  watchMenu(cb, onErr) {
    return lazyUnsub(fb().then(({ f, db }) =>
      f.onSnapshot(f.collection(db, "menu"), s => cb(s.docs.map(d => ({ ...d.data(), id: d.id })).sort(bySort)), onErr)));
  },
  async saveMenuItem(item) {
    const { f, db } = await fb();
    const id = item.id || f.doc(f.collection(db, "menu")).id;
    const { id: _drop, ...data } = clean(item);
    await f.setDoc(f.doc(db, "menu", id), data);
    return id;
  },
  async deleteMenuItem(id) {
    const { f, db } = await fb();
    await f.deleteDoc(f.doc(db, "menu", id));
  },
  async seedMenu() {
    for (const m of seedList()) await real.saveMenuItem({ ...m, id: undefined });
  },
  onUser(cb) {
    return lazyUnsub(fb().then(({ au, auth }) => au.onAuthStateChanged(auth, cb)));
  },
  async login(email, pw) {
    const { au, auth } = await fb();
    await au.signInWithEmailAndPassword(auth, email, pw);
  },
  async logout() {
    const { au, auth } = await fb();
    await au.signOut(auth);
  },
};

export const {
  addOrder, watchOrder, watchOrders, updateOrder, fetchPaid,
  watchMenu, saveMenuItem, deleteMenuItem, seedMenu,
  onUser, login, logout,
} = DEMO ? demo : real;
