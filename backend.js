// ชั้นกลางระหว่างหน้าเว็บกับฐานข้อมูล (หลายร้าน: ทุกอย่างอยู่ใต้ shops/{รหัสร้าน}/...)
// - โหมดจำลอง (DEMO): เก็บใน localStorage ของเบราว์เซอร์ ไม่ต้องมี Firebase
//   เปิดอัตโนมัติเมื่อ config.js ยังเป็นค่าตัวอย่าง หรือใส่ ?demo=1 ที่ท้าย URL
// - โหมดจริง: Firestore + Firebase Auth (อีเมล/รหัสผ่าน)
// รหัสร้าน (shopId) = uid ของบัญชีเจ้าของร้าน
import * as CFG from "./config.js";
const { firebaseConfig, MENU: DEFAULT_MENU } = CFG;
const APPCHECK_SITE_KEY = CFG.APPCHECK_SITE_KEY || ""; // เว้นว่าง = ไม่เปิด App Check

export const DEMO =
  new URLSearchParams(location.search).get("demo") === "1" ||
  firebaseConfig.apiKey === "YOUR_API_KEY";

const V = "https://www.gstatic.com/firebasejs/10.12.2/";
const ms = t => (t && t.toMillis ? t.toMillis() : typeof t === "number" ? t : Date.now());
const norm = (id, d) => ({ id, ...d, createdAtMs: ms(d.createdAt) });
const clean = o => JSON.parse(JSON.stringify(o)); // ตัดค่า undefined ที่ Firestore ไม่รับ
// ไฟล์สำรอง: แปลง Timestamp เป็น {__ts: มิลลิวินาที} ให้รูปแบบชัดเจน
const BK_COLS = ["menu", "orders", "expenses", "staff", "advances", "payslips", "config"];
const bkVal = v => {
  if (v && typeof v === "object") {
    if (typeof v.toMillis === "function") return { __ts: v.toMillis() };
    if (Array.isArray(v)) return v.map(bkVal);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, bkVal(x)]));
  }
  return v;
};
const bkFile = (shopId, shop, cols) => ({
  format: "restaurant-order-backup", v: 1, shopId, exportedAt: Date.now(),
  counts: Object.fromEntries(Object.entries(cols).map(([k, a]) => [k, a.length])),
  shop, collections: cols,
});
const bySort = (a, b) => (a.sort ?? 0) - (b.sort ?? 0);
const seedList = () => DEFAULT_MENU.map((x, i) => ({ ...x, sort: i, available: true }));
const err = (code, message = code) => Object.assign(new Error(message), { code });

// ---------- โหมดจำลอง ----------
const subs = new Set();
const emit = key => subs.forEach(s => s.key === key && s.f());
const sub = (key, f) => { const s = { key, f }; subs.add(s); f(); return () => subs.delete(s); };
window.addEventListener("storage", e => emit(e.key));
const jget = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const jset = (k, v) => { localStorage.setItem(k, JSON.stringify(v)); emit(k); };
const DEMO_ADMIN = "admin@demo.com";
const rid = () => Math.random().toString(36).slice(2, 10);

const demo = {
  // บัญชี (ในโหมดจำลองเก็บรหัสผ่านในเบราว์เซอร์ ใช้ทดลองเท่านั้น)
  async register(email, pw, name, phone) {
    email = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw err("auth/invalid-email");
    if (pw.length < 6) throw err("auth/weak-password");
    const users = jget("demoUsers", {});
    if (users[email]) throw err("auth/email-already-in-use");
    const uid = "demo" + rid() + rid();
    users[email] = { pw, uid };
    jset("demoUsers", users);
    await demo.saveShop(uid, { name, phone, createdAt: Date.now(), status: "pending" });
    jset("demoSession", { uid, email });
  },
  async login(email, pw) {
    const em = email.trim().toLowerCase();
    // บัญชีแอดมินสำหรับทดลองในโหมดจำลองเท่านั้น: admin@demo.com / admin1234
    if (em === DEMO_ADMIN && pw === "admin1234") {
      const users = jget("demoUsers", {});
      if (!users[em]) { users[em] = { pw, uid: "demoadmin" }; jset("demoUsers", users); }
    }
    const u = jget("demoUsers", {})[em];
    if (!u || u.pw !== pw) throw err("auth/invalid-credential");
    jset("demoSession", { uid: u.uid, email: email.trim().toLowerCase() });
  },
  async logout() { jset("demoSession", null); },
  async resetPassword() {},
  onUser(cb) { return sub("demoSession", () => cb(jget("demoSession", null))); },

  // ข้อมูลร้าน
  async getShop(id) { const s = jget("demoShops", {})[id]; return s ? { id, ...s } : null; },
  async saveShop(uid, data) {
    const all = jget("demoShops", {});
    all[uid] = { ...all[uid], ...data };
    jset("demoShops", all);
  },

  // แอดมิน (โหมดจำลอง: อีเมล admin@demo.com เท่านั้น)
  async isAdmin() { const s = jget("demoSession", null); return !!s && s.email === DEMO_ADMIN; },
  async listShops() { return Object.entries(jget("demoShops", {})).map(([id, d]) => ({ id, ...d })); },
  async setShopStatus(id, status) { await demo.saveShop(id, { status }); },
  async listOrders(shop, n = 20) {
    return Object.entries(jget("demoOrders:" + shop, {})).map(([id, d]) => norm(id, d))
      .sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, n);
  },
  async listMenu(shop) { return jget("demoMenu:" + shop, []); },

  // ออเดอร์
  async addOrder(shop, data) {
    const id = "demo" + rid() + rid();
    const k = "demoOrders:" + shop, all = jget(k, {});
    all[id] = { ...data, createdAt: Date.now() };
    jset(k, all);
    return id;
  },
  watchOrder(shop, id, cb) {
    const k = "demoOrders:" + shop;
    return sub(k, () => { const o = jget(k, {})[id]; cb(o ? norm(id, o) : null); });
  },
  watchOrders(shop, cb) {
    const k = "demoOrders:" + shop;
    return sub(k, () => cb(Object.entries(jget(k, {})).map(([id, d]) => norm(id, d)).sort((a, b) => b.createdAtMs - a.createdAtMs)));
  },
  async updateOrder(shop, id, patch) {
    const k = "demoOrders:" + shop, all = jget(k, {});
    if (all[id]) { all[id] = { ...all[id], ...patch }; jset(k, all); }
  },
  // ค่าใช้จ่ายของร้าน
  async fetchExpenses(shop, fromMs, toMs) {
    return Object.entries(jget("demoExpenses:" + shop, {})).map(([id, d]) => ({ ...d, id }))
      .filter(e => e.at >= fromMs && e.at < toMs).sort((a, b) => a.at - b.at);
  },
  async addExpense(shop, e) {
    const k = "demoExpenses:" + shop, all = jget(k, {});
    const id = "e" + rid(); all[id] = { ...e, createdAt: Date.now() }; jset(k, all);
    return id;
  },
  // เงินเดือน
  async getPayroll(shop) {
    const list = k => Object.entries(jget(k + shop, {})).map(([id, d]) => ({ ...d, id }));
    return {
      staff: list("demoStaff:"),
      advances: list("demoAdvances:").filter(a => a.settledBy === ""),
      slips: list("demoPayslips:").sort((a, b) => b.to.localeCompare(a.to)),
      settings: jget("demoPayConfig:" + shop, {}),
    };
  },
  async saveStaff(shop, st) {
    const k = "demoStaff:" + shop, all = jget(k, {}), { id, ...data } = st;
    all[id || "s" + rid()] = data; jset(k, all);
  },
  async addAdvance(shop, a) {
    const k = "demoAdvances:" + shop, all = jget(k, {});
    all["a" + rid()] = { ...a, settledBy: "", createdAt: Date.now() }; jset(k, all);
  },
  async deleteAdvance(shop, id) {
    const k = "demoAdvances:" + shop, all = jget(k, {}); delete all[id]; jset(k, all);
  },
  async savePaySettings(shop, cfg) { jset("demoPayConfig:" + shop, cfg); },
  async savePayslip(shop, pid, slip, expense) {
    const k = "demoPayslips:" + shop, all = jget(k, {});
    if (all[pid]) throw err("already-paid");
    const expId = expense ? await demo.addExpense(shop, expense) : "";
    all[pid] = { ...slip, expId, createdAt: Date.now() }; jset(k, all);
    const ak = "demoAdvances:" + shop, adv = jget(ak, {});
    slip.advIds.forEach(id => { if (adv[id]) adv[id].settledBy = pid; }); jset(ak, adv);
  },
  async voidPayslip(shop, slip) {
    if (slip.expId) await demo.deleteExpense(shop, slip.expId);
    const ak = "demoAdvances:" + shop, adv = jget(ak, {});
    (slip.advIds || []).forEach(id => { if (adv[id]) adv[id].settledBy = ""; }); jset(ak, adv);
    const k = "demoPayslips:" + shop, all = jget(k, {}); delete all[slip.id]; jset(k, all);
  },
  async deleteExpense(shop, id) {
    const k = "demoExpenses:" + shop, all = jget(k, {}); delete all[id]; jset(k, all);
  },
  async fetchPaid(shop, fromMs, toMs) {
    return Object.entries(jget("demoOrders:" + shop, {})).map(([id, d]) => norm(id, d))
      .filter(o => o.paid && o.paidAt >= fromMs && o.paidAt < toMs)
      .sort((a, b) => a.paidAt - b.paidAt);
  },

  // เมนู
  watchMenu(shop, cb) {
    const k = "demoMenu:" + shop;
    return sub(k, () => cb(jget(k, []).slice().sort(bySort)));
  },
  async exportShop(shop) {
    const toList = v => Array.isArray(v) ? v.map(x => ({ id: x.id, data: bkVal(x) }))
      : Object.entries(v || {}).map(([id, d]) => ({ id, data: bkVal(d) }));
    const cols = {
      menu: toList(jget("demoMenu:" + shop, [])), orders: toList(jget("demoOrders:" + shop, {})),
      expenses: toList(jget("demoExpenses:" + shop, {})), staff: toList(jget("demoStaff:" + shop, {})),
      advances: toList(jget("demoAdvances:" + shop, {})), payslips: toList(jget("demoPayslips:" + shop, {})),
      config: jget("demoPayConfig:" + shop, null) ? [{ id: "payroll", data: bkVal(jget("demoPayConfig:" + shop, {})) }] : [],
    };
    const s = jget("demoShops", {})[shop];
    return { file: bkFile(shop, s ? bkVal(s) : null, cols), reads: 0 };
  },
  // เมนูรวม (สำเนาสาธารณะที่ลูกค้าอ่านแทนการอ่านทีละรายการ)
  watchMenuPub(shop, cb) {
    const k = "demoMenuPub:" + shop;
    return sub(k, () => cb(jget(k, [])));
  },
  async readMenuPub(shop) { return jget("demoMenuPub:" + shop, []); },
  async saveMenuPub(shop, chunks) { jset("demoMenuPub:" + shop, chunks); },
  async saveMenuItem(shop, item) {
    const k = "demoMenu:" + shop, m = jget(k, []);
    const id = item.id || "i" + rid();
    const next = clean({ ...item, id });
    const i = m.findIndex(x => x.id === id);
    if (i >= 0) m[i] = next; else m.push(next);
    jset(k, m);
    return id;
  },
  async deleteMenuItem(shop, id) { const k = "demoMenu:" + shop; jset(k, jget(k, []).filter(x => x.id !== id)); },
  async seedMenu(shop) { jset("demoMenu:" + shop, seedList().map(x => ({ ...x, id: "i" + rid() }))); },
};

// ---------- โหมดจริง (Firebase) ----------
let fbP = null;
function fb() {
  return fbP || (fbP = (async () => {
    const [a, f, au] = await Promise.all([
      import(V + "firebase-app.js"), import(V + "firebase-firestore.js"), import(V + "firebase-auth.js"),
    ]);
    const app = a.initializeApp(firebaseConfig);
    if (APPCHECK_SITE_KEY) {
      const ac = await import(V + "firebase-app-check.js");
      ac.initializeAppCheck(app, { provider: new ac.ReCaptchaV3Provider(APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
    }
    return { f, au, db: f.getFirestore(app), auth: au.getAuth(app) };
  })());
}
function lazyUnsub(p) { let off = false, u = null; p.then(x => { u = x; if (off) u(); }); return () => { off = true; u && u(); }; }
const col = (f, db, shop, name) => f.collection(db, "shops", shop, name);

const real = {
  async register(email, pw, name, phone) {
    const { au, auth } = await fb();
    const cred = await au.createUserWithEmailAndPassword(auth, email.trim(), pw);
    await real.saveShop(cred.user.uid, { name, phone, createdAt: Date.now(), status: "pending" });
  },
  async login(email, pw) {
    const { au, auth } = await fb();
    await au.signInWithEmailAndPassword(auth, email.trim(), pw);
  },
  async logout() {
    const { au, auth } = await fb();
    await au.signOut(auth);
  },
  async resetPassword(email) {
    const { au, auth } = await fb();
    await au.sendPasswordResetEmail(auth, email.trim());
  },
  onUser(cb) {
    return lazyUnsub(fb().then(({ au, auth }) => au.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email } : null))));
  },

  async getShop(id) {
    const { f, db } = await fb();
    const s = await f.getDoc(f.doc(db, "shops", id));
    return s.exists() ? { id, ...s.data() } : null;
  },
  async saveShop(uid, data) {
    const { f, db } = await fb();
    await f.setDoc(f.doc(db, "shops", uid), clean(data), { merge: true });
  },

  async isAdmin(uid) {
    try { const { f, db } = await fb(); return (await f.getDoc(f.doc(db, "admins", uid))).exists(); }
    catch { return false; }
  },
  async listShops() {
    const { f, db } = await fb();
    const s = await f.getDocs(f.collection(db, "shops"));
    return s.docs.map(d => ({ id: d.id, ...d.data() }));
  },
  async setShopStatus(id, status) {
    const { f, db } = await fb();
    await f.updateDoc(f.doc(db, "shops", id), { status });
  },
  async listOrders(shop, n = 20) {
    const { f, db } = await fb();
    const s = await f.getDocs(f.query(col(f, db, shop, "orders"), f.orderBy("createdAt", "desc"), f.limit(n)));
    return s.docs.map(d => norm(d.id, d.data({ serverTimestamps: "estimate" })));
  },
  async listMenu(shop) {
    const { f, db } = await fb();
    const s = await f.getDocs(col(f, db, shop, "menu"));
    return s.docs.map(d => ({ ...d.data(), id: d.id }));
  },

  async addOrder(shop, data) {
    const { f, db } = await fb();
    const ref = await f.addDoc(col(f, db, shop, "orders"), { ...data, createdAt: f.serverTimestamp() });
    return ref.id;
  },
  watchOrder(shop, id, cb) {
    return lazyUnsub(fb().then(({ f, db }) =>
      f.onSnapshot(f.doc(db, "shops", shop, "orders", id), s => cb(s.exists() ? norm(s.id, s.data({ serverTimestamps: "estimate" })) : null))));
  },
  watchOrders(shop, cb, onErr) {
    return lazyUnsub(fb().then(({ f, db }) =>
      f.onSnapshot(f.query(col(f, db, shop, "orders"), f.orderBy("createdAt", "desc"), f.limit(100)),
        s => cb(s.docs.map(d => norm(d.id, d.data({ serverTimestamps: "estimate" })))), onErr)));
  },
  async updateOrder(shop, id, patch) {
    const { f, db } = await fb();
    await f.updateDoc(f.doc(db, "shops", shop, "orders", id), patch);
  },
  // ค่าใช้จ่าย: ค้นด้วยฟิลด์ at ฟิลด์เดียว (ไม่ต้องสร้าง index)
  async fetchExpenses(shop, fromMs, toMs) {
    const { f, db } = await fb();
    const s = await f.getDocs(f.query(col(f, db, shop, "expenses"),
      f.where("at", ">=", fromMs), f.where("at", "<", toMs), f.orderBy("at")));
    return s.docs.map(d => ({ ...d.data(), id: d.id }));
  },
  async addExpense(shop, e) {
    const { f, db } = await fb();
    const ref = await f.addDoc(col(f, db, shop, "expenses"), { ...e, createdAt: Date.now() });
    return ref.id;
  },
  // เงินเดือน (เจ้าของร้านเท่านั้น)
  async getPayroll(shop) {
    const { f, db } = await fb();
    const rows = s => s.docs.map(d => ({ ...d.data(), id: d.id }));
    const [st, adv, sl, cfg] = await Promise.all([
      f.getDocs(col(f, db, shop, "staff")),
      f.getDocs(f.query(col(f, db, shop, "advances"), f.where("settledBy", "==", ""))),
      f.getDocs(f.query(col(f, db, shop, "payslips"), f.orderBy("to", "desc"), f.limit(300))),
      f.getDoc(f.doc(db, "shops", shop, "config", "payroll")),
    ]);
    return { staff: rows(st), advances: rows(adv), slips: rows(sl), settings: cfg.exists() ? cfg.data() : {} };
  },
  async saveStaff(shop, st) {
    const { f, db } = await fb();
    const { id, ...data } = st;
    const ref = id ? f.doc(db, "shops", shop, "staff", id) : f.doc(col(f, db, shop, "staff"));
    await f.setDoc(ref, data);
  },
  async addAdvance(shop, a) {
    const { f, db } = await fb();
    await f.addDoc(col(f, db, shop, "advances"), { ...a, settledBy: "", createdAt: Date.now() });
  },
  async deleteAdvance(shop, id) {
    const { f, db } = await fb();
    await f.deleteDoc(f.doc(db, "shops", shop, "advances", id));
  },
  async savePaySettings(shop, cfg) {
    const { f, db } = await fb();
    await f.setDoc(f.doc(db, "shops", shop, "config", "payroll"), cfg);
  },
  // บันทึกสลิป + ค่าใช้จ่าย + ปิดรายการเบิก ในชุดเดียว (สำเร็จหรือล้มเหลวพร้อมกัน)
  // สลิปมีรหัสตามพนักงาน+งวด และกฎห้ามแก้ไข จึงจ่ายซ้ำงวดเดิมไม่ได้
  async savePayslip(shop, pid, slip, expense) {
    const { f, db } = await fb();
    const batch = f.writeBatch(db);
    let expId = "";
    if (expense) {
      const ref = f.doc(col(f, db, shop, "expenses"));
      expId = ref.id;
      batch.set(ref, { ...expense, createdAt: Date.now() });
    }
    batch.set(f.doc(db, "shops", shop, "payslips", pid), { ...slip, expId, createdAt: Date.now() });
    slip.advIds.forEach(id => batch.update(f.doc(db, "shops", shop, "advances", id), { settledBy: pid }));
    await batch.commit();
  },
  async voidPayslip(shop, slip) {
    const { f, db } = await fb();
    const batch = f.writeBatch(db);
    if (slip.expId) batch.delete(f.doc(db, "shops", shop, "expenses", slip.expId));
    (slip.advIds || []).forEach(id => batch.update(f.doc(db, "shops", shop, "advances", id), { settledBy: "" }));
    batch.delete(f.doc(db, "shops", shop, "payslips", slip.id));
    await batch.commit();
  },
  async deleteExpense(shop, id) {
    const { f, db } = await fb();
    await f.deleteDoc(f.doc(db, "shops", shop, "expenses", id));
  },
  // ออเดอร์ที่ชำระแล้วในช่วงเวลา (ค้นด้วยฟิลด์ paidAt ฟิลด์เดียว จึงไม่ต้องสร้าง index)
  async fetchPaid(shop, fromMs, toMs) {
    const { f, db } = await fb();
    const s = await f.getDocs(f.query(col(f, db, shop, "orders"),
      f.where("paidAt", ">=", fromMs), f.where("paidAt", "<", toMs), f.orderBy("paidAt")));
    return s.docs.map(d => norm(d.id, d.data({ serverTimestamps: "estimate" }))).filter(o => o.paid);
  },

  watchMenu(shop, cb, onErr) {
    return lazyUnsub(fb().then(({ f, db }) =>
      f.onSnapshot(col(f, db, shop, "menu"), s => cb(s.docs.map(d => ({ ...d.data(), id: d.id })).sort(bySort)), onErr)));
  },
  async exportShop(shop) {
    const { f, db } = await fb();
    let reads = 0;
    const sd = await f.getDoc(f.doc(db, "shops", shop)); reads++;
    const cols = {};
    for (const name of BK_COLS) {
      const out = []; let last = null;
      for (;;) {
        const q = f.query(col(f, db, shop, name), f.orderBy(f.documentId()), ...(last ? [f.startAfter(last)] : []), f.limit(500));
        const s = await f.getDocs(q); reads += s.size;
        s.docs.forEach(d => out.push({ id: d.id, data: bkVal(d.data({ serverTimestamps: "estimate" })) }));
        if (s.size < 500) break;
        last = s.docs[s.docs.length - 1];
      }
      cols[name] = out;
    }
    return { file: bkFile(shop, sd.exists() ? bkVal(sd.data()) : null, cols), reads };
  },
  watchMenuPub(shop, cb, onErr) {
    return lazyUnsub(fb().then(({ f, db }) =>
      f.onSnapshot(col(f, db, shop, "menuPub"), s => cb(s.docs.map(d => d.data())), onErr)));
  },
  async readMenuPub(shop) {
    const { f, db } = await fb();
    return (await f.getDocs(col(f, db, shop, "menuPub"))).docs.map(d => d.data());
  },
  async saveMenuPub(shop, chunks) {
    const { f, db } = await fb();
    const cur = await f.getDocs(col(f, db, shop, "menuPub"));
    const b = f.writeBatch(db);
    chunks.forEach(c => b.set(f.doc(db, "shops", shop, "menuPub", String(c.i)), c));
    cur.docs.forEach(d => { if (Number(d.id) >= chunks.length || isNaN(Number(d.id))) b.delete(d.ref); });
    await b.commit();
  },
  async saveMenuItem(shop, item) {
    const { f, db } = await fb();
    const id = item.id || f.doc(col(f, db, shop, "menu")).id;
    const { id: _drop, ...data } = clean(item);
    await f.setDoc(f.doc(db, "shops", shop, "menu", id), data);
    return id;
  },
  async deleteMenuItem(shop, id) {
    const { f, db } = await fb();
    await f.deleteDoc(f.doc(db, "shops", shop, "menu", id));
  },
  async seedMenu(shop) {
    for (const m of seedList()) await real.saveMenuItem(shop, { ...m, id: undefined });
  },
};

export const {
  register, login, logout, resetPassword, onUser, getShop, saveShop,
  isAdmin, listShops, setShopStatus, listOrders, listMenu,
  addOrder, watchOrder, watchOrders, updateOrder, fetchPaid, fetchExpenses, addExpense, deleteExpense,
  watchMenu, watchMenuPub, readMenuPub, saveMenuPub, exportShop, saveMenuItem, deleteMenuItem, seedMenu,
  getPayroll, saveStaff, addAdvance, deleteAdvance, savePaySettings, savePayslip, voidPayslip,
} = DEMO ? demo : real;
