// เงินเดือนพนักงาน (หน้าร้าน): รายชื่อ เงินเบิกล่วงหน้า คิดเงินตามงวด สลิป
// เจ้าของร้านเท่านั้น ไม่เก็บเลขบัตรประชาชนหรือเลขบัญชีธนาคาร

export const PAY_TYPES = { month: "รายเดือน", day: "รายวัน", hour: "รายชั่วโมง" };
const UNIT_LABEL = { month: "จำนวนเดือน (ครึ่งเดือน = 0.5)", day: "จำนวนวันที่ทำ", hour: "จำนวนชั่วโมงที่ทำ" };
// ค่าตั้งต้นตามกฎหมาย (แก้ได้ในหน้าตั้งค่า)
export const DEFAULTS = { ssoRate: 5, ssoCap: 17500, ssoMin: 1650, otMult: 1.5, hoursPerDay: 8, daysPerMonth: 30 };

const r2 = n => Math.round(n * 100) / 100;
const num = v => Math.max(0, Number(v) || 0);

// เงินสมทบของทั้งเดือนจากค่าจ้างรวมของเดือนนั้น
export function ssoOfMonth(wage, cfg) {
  if (!(wage > 0)) return 0;
  return Math.round(Math.min(Math.max(wage, cfg.ssoMin), cfg.ssoCap) * cfg.ssoRate / 100);
}

// คำนวณสลิป 1 งวด
// prior = สลิปที่จ่ายแล้วของคนเดียวกันในเดือนเดียวกัน (ใช้กันหักประกันสังคมเกินเพดานเมื่อจ่ายครึ่งเดือน)
export function calcSlip(st, v, cfg, prior = []) {
  const units = num(v.units), otHours = num(v.otHours);
  const base = r2(st.rate * units);
  const hourly = st.payType === "hour" ? st.rate
    : st.payType === "day" ? st.rate / cfg.hoursPerDay
    : st.rate / cfg.daysPerMonth / cfg.hoursPerDay;
  const otPay = r2(hourly * cfg.otMult * otHours);
  const bonus = r2(num(v.bonus)), tips = r2(num(v.tips)), advance = r2(num(v.advance)), otherDeduct = r2(num(v.otherDeduct));
  const gross = r2(base + otPay + bonus);
  // ฐานประกันสังคม = ค่าจ้างปกติ (ไม่รวม OT โบนัส ทิป)
  let autoSso = 0, autoEr = 0;
  if (st.sso) {
    const target = ssoOfMonth(base + prior.reduce((s, p) => s + p.base, 0), cfg);
    autoSso = Math.max(0, target - prior.reduce((s, p) => s + p.ssoEmp, 0));
    autoEr = Math.max(0, target - prior.reduce((s, p) => s + p.ssoEr, 0));
  }
  const ssoEmp = v.ssoEmp == null || v.ssoEmp === "" ? autoSso : r2(num(v.ssoEmp));
  const ssoEr = v.ssoEr == null || v.ssoEr === "" ? autoEr : r2(num(v.ssoEr));
  const net = r2(gross + tips - ssoEmp - advance - otherDeduct);
  // ค่าแรงของร้าน: ไม่รวมทิป (ทิปไม่ได้อยู่ในยอดขาย) และไม่หักเงินเบิก (เป็นค่าแรงที่จ่ายไปก่อน)
  const cost = r2(Math.max(0, gross - otherDeduct) + ssoEr);
  return { units, otHours, base, otPay, bonus, tips, advance, otherDeduct, gross, ssoEmp, ssoEr, autoSso, autoEr, net, cost };
}

const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const thDate = s => new Date(s + "T12:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
const periodText = (a, b) => `${thDate(a)} – ${thDate(b)}`;
const periodDays = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 86400000) + 1;
function preset(kind) {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth();
  const end = new Date(y, m + 1, 0);
  if (kind === "h1") return [ymd(new Date(y, m, 1)), ymd(new Date(y, m, 15))];
  if (kind === "h2") return [ymd(new Date(y, m, 16)), ymd(end)];
  return [ymd(new Date(y, m, 1)), ymd(end)];
}

let from = "", to = "", tipPool = 0, token = 0, shownShop = null;

export async function renderPayroll(root, ctx) {
  const { B, shopId, h, money, showSheet, sheetBody } = ctx;
  const tok = ++token;
  if (shownShop !== shopId) { shownShop = shopId; from = to = ""; tipPool = 0; }
  if (!from) [from, to] = preset(new Date().getDate() <= 15 ? "h1" : "h2");
  root.textContent = "";
  const out = h("div", { text: "กำลังโหลด...", style: "color:#777;margin:16px 0" });
  root.append(out);
  let data;
  try { data = await B.getPayroll(shopId); }
  catch (e) { if (tok === token) out.textContent = "โหลดข้อมูลเงินเดือนไม่ได้: " + (e.code || e.message); return; }
  if (tok !== token) return;
  out.remove();
  const cfg = { ...DEFAULTS, ...data.settings };
  const reload = () => renderPayroll(root, ctx);
  const staff = data.staff.slice().sort((a, b) => a.name.localeCompare(b.name, "th"));
  const active = staff.filter(s => s.active !== false);
  const advOf = id => data.advances.filter(a => a.staffId === id);
  const errText = e => "บันทึกไม่ได้: " + (e.code || e.message);
  const field = (label, el) => h("div", {}, h("label", { class: "f", text: label }), el);
  const input = (value, attrs = {}) => h("input", { class: "in", type: "number", min: "0", step: "any", inputmode: "decimal", value: String(value), ...attrs });
  const line = (a, b, style = "") => h("div", { style: "display:flex;justify-content:space-between;gap:10px;padding:3px 0;" + style }, h("span", { text: a }), h("span", { text: b, style: "white-space:nowrap" }));
  const row = (title, sub, ...btns) => h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid #eee" },
    h("div", { style: "flex:1;min-width:150px" }, h("b", { text: title }), h("div", { text: sub, style: "font-size:13px;color:#777" })), ...btns);
  const sheet = (title, ...els) => { sheetBody.textContent = ""; sheetBody.append(h("h3", { text: title }), ...els); showSheet(true); };
  const cancelBtn = () => h("button", { class: "sbtn", text: "ปิด", onclick: () => showSheet(false) });

  // ---------- งวดจ่าย ----------
  const run = h("div", { class: "panel" }, h("h3", { text: "คิดเงินเดือน" }));
  const rng = h("div", { class: "rng" });
  [["h1", "วันที่ 1–15"], ["h2", "16–สิ้นเดือน"], ["m", "ทั้งเดือน"]].forEach(([k, t]) => {
    const [a, b] = preset(k);
    rng.append(h("button", { class: a === from && b === to ? "on" : "", text: t, onclick: () => { [from, to] = [a, b]; reload(); } }));
  });
  const d1 = h("input", { type: "date", value: from }), d2 = h("input", { type: "date", value: to });
  d1.onchange = () => { if (d1.value) { from = d1.value; if (to < from) to = from; reload(); } };
  d2.onchange = () => { if (d2.value) { to = d2.value; if (from > to) from = to; reload(); } };
  rng.append(d1, "ถึง", d2);
  const pool = input(tipPool || "", { placeholder: "ไม่บังคับ" });
  pool.onchange = () => { tipPool = num(pool.value); };
  run.append(rng, field("ทิป/เซอร์วิสชาร์จรวมของงวดนี้ (ระบบแบ่งเท่ากันทุกคนให้ในช่องทิป)", pool));
  if (!active.length) run.append(h("p", { text: "ยังไม่มีพนักงาน เพิ่มที่หัวข้อ “พนักงาน” ด้านล่าง", style: "color:#999" }));
  for (const st of active) {
    const paid = data.slips.find(s => s.staffId === st.id && s.from === from && s.to === to);
    const sub = `${PAY_TYPES[st.payType]} ${money(st.rate)} ฿` + (advOf(st.id).length ? ` · เบิกค้าง ${money(advOf(st.id).reduce((s, a) => s + a.amount, 0))} ฿` : "");
    run.append(paid
      ? row(st.name, `จ่ายแล้ว ${money(paid.net)} ฿`, h("button", { class: "sbtn", text: "สลิป", onclick: () => printSlip(ctx, paid) }),
        h("button", { class: "sbtn danger", text: "ยกเลิกจ่าย", onclick: () => voidSlip(paid) }))
      : row(st.name, sub, h("button", { class: "pbtn", text: "คิดเงิน", onclick: () => payDialog(st) })));
  }
  root.append(run);

  async function voidSlip(s) {
    if (!confirm(`ยกเลิกการจ่ายเงินเดือน ${s.name} ${periodText(s.from, s.to)} ?\nระบบจะลบรายการค่าแรงออกจากค่าใช้จ่าย และคืนรายการเบิกเป็นค้าง`)) return;
    try { await B.voidPayslip(shopId, s); reload(); } catch (e) { alert("ยกเลิกไม่ได้: " + (e.code || e.message)); }
  }

  function payDialog(st) {
    const overlap = data.slips.find(s => s.staffId === st.id && s.from <= to && s.to >= from);
    const prior = data.slips.filter(s => s.staffId === st.id && s.to.slice(0, 7) === to.slice(0, 7));
    const advs = advOf(st.id), use = new Set(advs.map(a => a.id));
    const days = periodDays(from, to);
    const v = {
      units: st.payType === "month" ? (days <= 16 ? 0.5 : 1) : "", otHours: "", bonus: "",
      tips: tipPool ? Math.floor(tipPool / active.length * 100) / 100 : "", otherDeduct: "", ssoEmp: null, ssoEr: null,
    };
    const result = h("div", { style: "margin-top:10px" });
    const ssoE = input("", {}), ssoR = input("", {});
    const paidOn = h("input", { class: "in", type: "date", value: ymd(new Date()) });
    const note = h("input", { class: "in", maxlength: "100", placeholder: "เช่น หักมาสาย" });
    const msg = h("div", { class: "msg" });
    const ok = h("button", { class: "pbtn", text: "จ่ายแล้ว (บันทึก)", style: "flex:1;padding:14px" });
    const compute = () => calcSlip(st, { ...v, advance: advs.filter(a => use.has(a.id)).reduce((s, a) => s + a.amount, 0) }, cfg, prior);
    const update = () => {
      const c = compute();
      ssoE.placeholder = `อัตโนมัติ ${money(c.autoSso)}`; ssoR.placeholder = `อัตโนมัติ ${money(c.autoEr)}`;
      result.textContent = "";
      result.append(line("ค่าจ้าง", money(c.base)), line("OT", money(c.otPay)), line("โบนัส", money(c.bonus)), line("ทิป/เซอร์วิสชาร์จ", money(c.tips)),
        line("หักประกันสังคม", "-" + money(c.ssoEmp)), line("หักเงินเบิกล่วงหน้า", "-" + money(c.advance)), line("หักอื่น ๆ", "-" + money(c.otherDeduct)),
        h("div", { class: "change" + (c.net < 0 ? " bad" : ""), text: c.net < 0 ? `ยอดหักเกินรายได้ ${money(-c.net)} บาท` : `จ่ายสุทธิ ${money(c.net)} บาท` }),
        h("div", { text: `บันทึกเป็นค่าแรงของร้าน ${money(c.cost)} บาท (รวมประกันสังคมส่วนนายจ้าง ${money(c.ssoEr)} ไม่รวมทิป)`, style: "font-size:13px;color:#777" }));
      ok.disabled = c.net < 0 || !(c.gross + c.tips > 0);
    };
    const bind = (key, el) => { el.oninput = () => { v[key] = el.value; update(); }; return el; };
    const els = [h("div", { text: `${PAY_TYPES[st.payType]} ${money(st.rate)} ฿ · งวด ${periodText(from, to)}`, style: "color:#777;font-size:14px" })];
    if (overlap) els.push(h("p", { text: `ระวัง: มีสลิปที่จ่ายแล้วช่วง ${periodText(overlap.from, overlap.to)} ซ้อนกับงวดนี้`, style: "color:#c92a2a;font-size:14px" }));
    els.push(field(UNIT_LABEL[st.payType], bind("units", input(v.units))),
      h("div", { class: "row2" }, field("ชั่วโมง OT", bind("otHours", input(""))), field("โบนัส", bind("bonus", input("")))),
      h("div", { class: "row2" }, field("ทิป/เซอร์วิสชาร์จ", bind("tips", input(v.tips))), field("หักอื่น ๆ", bind("otherDeduct", input("")))));
    if (advs.length) {
      els.push(h("label", { class: "f", text: "เงินเบิกล่วงหน้าที่จะหักงวดนี้" }));
      advs.forEach(a => {
        const cb = h("input", { type: "checkbox", checked: true });
        cb.onchange = () => { cb.checked ? use.add(a.id) : use.delete(a.id); update(); };
        els.push(h("label", { style: "display:flex;gap:8px;align-items:center;padding:3px 0" }, cb, `${thDate(ymd(new Date(a.at)))} · ${money(a.amount)} ฿${a.note ? " · " + a.note : ""}`));
      });
    }
    if (st.sso) els.push(h("div", { class: "row2" }, field("ประกันสังคม (พนักงาน)", bind("ssoEmp", ssoE)), field("ประกันสังคม (นายจ้าง)", bind("ssoEr", ssoR))));
    els.push(field("หมายเหตุบนสลิป", note), field("วันที่จ่าย", paidOn), result, msg,
      h("div", { class: "toolbar", style: "margin-top:8px" }, ok, cancelBtn()));
    ok.onclick = async () => {
      const c = compute();
      if (!paidOn.value) return (msg.textContent = "กรุณาเลือกวันที่จ่าย");
      ok.disabled = true; ok.textContent = "กำลังบันทึก...";
      const paidAt = new Date(paidOn.value + "T12:00").getTime();
      const slip = {
        staffId: st.id, name: st.name, payType: st.payType, rate: st.rate, from, to,
        units: c.units, otHours: c.otHours, base: c.base, otPay: c.otPay, bonus: c.bonus, tips: c.tips,
        advance: c.advance, advIds: [...use], otherDeduct: c.otherDeduct, note: note.value.trim().slice(0, 100),
        ssoEmp: c.ssoEmp, ssoEr: c.ssoEr, gross: c.gross, net: c.net, paidAt,
      };
      const expense = c.cost > 0 ? { at: paidAt, cat: "ค่าแรง", amount: c.cost, note: `เงินเดือน ${st.name} ${periodText(from, to)}`.slice(0, 100) } : null;
      try { await B.savePayslip(shopId, `${st.id}_${from}_${to}`, slip, expense); }
      catch (e) { msg.textContent = errText(e); ok.disabled = false; ok.textContent = "จ่ายแล้ว (บันทึก)"; return; }
      reload();
      sheet("บันทึกการจ่ายแล้ว", h("div", { class: "big", text: `${st.name} · ${money(slip.net)} บาท` }),
        h("div", { class: "toolbar" }, h("button", { class: "pbtn", text: "พิมพ์สลิป", onclick: () => printSlip(ctx, slip) }), cancelBtn()));
    };
    sheet(`คิดเงิน · ${st.name}`, ...els);
    update();
  }

  // ---------- พนักงาน ----------
  const people = h("div", { class: "panel" }, h("h3", { text: "พนักงาน" }),
    h("button", { class: "pbtn", text: "+ เพิ่มพนักงาน", onclick: () => staffDialog(null) }));
  for (const st of staff) {
    const off = st.active === false;
    people.append(row(st.name + (off ? " (พักงาน/ลาออก)" : ""), `${st.role ? st.role + " · " : ""}${PAY_TYPES[st.payType]} ${money(st.rate)} ฿${st.sso ? " · ประกันสังคม" : ""}`,
      off ? "" : h("button", { class: "sbtn", text: "เบิกล่วงหน้า", onclick: () => advanceDialog(st) }),
      h("button", { class: "sbtn", text: "แก้ไข", onclick: () => staffDialog(st) })));
  }
  root.append(people);

  function staffDialog(st) {
    const name = h("input", { class: "in", maxlength: "40", value: st ? st.name : "" });
    const role = h("input", { class: "in", maxlength: "30", value: st ? st.role || "" : "", placeholder: "เช่น พนักงานเสิร์ฟ" });
    const type = h("select", { class: "in" }, ...Object.entries(PAY_TYPES).map(([k, t]) => h("option", { value: k, text: t, selected: !!st && st.payType === k })));
    const rate = input(st ? st.rate : "", { placeholder: "บาท ต่อเดือน / วัน / ชั่วโมง" });
    const sso = h("input", { type: "checkbox", checked: st ? !!st.sso : true });
    const act = h("input", { type: "checkbox", checked: st ? st.active !== false : true });
    const msg = h("div", { class: "msg" });
    const save = h("button", { class: "pbtn", text: "บันทึก" });
    save.onclick = async () => {
      const n = name.value.trim(), r = num(rate.value);
      if (!n) return (msg.textContent = "กรุณาใส่ชื่อ");
      if (!(r > 0) || r >= 1000000) return (msg.textContent = "กรุณาใส่ค่าจ้างให้ถูกต้อง");
      save.disabled = true;
      try {
        await B.saveStaff(shopId, { ...(st ? { id: st.id } : {}), name: n, role: role.value.trim(), payType: type.value, rate: r, sso: sso.checked, active: act.checked });
        showSheet(false); reload();
      } catch (e) { msg.textContent = errText(e); save.disabled = false; }
    };
    const check = (el, t) => h("label", { style: "display:flex;gap:8px;align-items:center;margin-top:10px" }, el, t);
    sheet(st ? "แก้ไขพนักงาน" : "เพิ่มพนักงาน", field("ชื่อ", name), field("ตำแหน่ง", role), field("ประเภทการจ้าง", type), field("ค่าจ้าง", rate),
      check(sso, "หักประกันสังคม"), check(act, "ยังทำงานอยู่"), msg, h("div", { class: "toolbar" }, save, cancelBtn()));
  }

  function advanceDialog(st) {
    const amt = input("", {}), dt = h("input", { class: "in", type: "date", value: ymd(new Date()) });
    const note = h("input", { class: "in", maxlength: "100", placeholder: "ไม่บังคับ" });
    const msg = h("div", { class: "msg" });
    const add = h("button", { class: "pbtn", text: "บันทึกการเบิก" });
    add.onclick = async () => {
      const a = r2(num(amt.value));
      if (!(a > 0) || a >= 1000000 || !dt.value) return (msg.textContent = "กรุณาใส่จำนวนเงินและวันที่");
      add.disabled = true;
      try { await B.addAdvance(shopId, { staffId: st.id, amount: a, at: new Date(dt.value + "T12:00").getTime(), note: note.value.trim() }); showSheet(false); reload(); }
      catch (e) { msg.textContent = errText(e); add.disabled = false; }
    };
    const list = advOf(st.id).map(a => row(`${money(a.amount)} ฿`, `${thDate(ymd(new Date(a.at)))}${a.note ? " · " + a.note : ""}`,
      h("button", { class: "sbtn danger", text: "ลบ", onclick: async () => {
        if (!confirm(`ลบรายการเบิก ${money(a.amount)} ฿ ?`)) return;
        try { await B.deleteAdvance(shopId, a.id); showSheet(false); reload(); } catch (e) { alert("ลบไม่ได้: " + (e.code || e.message)); }
      } })));
    sheet(`เบิกล่วงหน้า · ${st.name}`, field("จำนวนเงิน", amt), field("วันที่", dt), field("หมายเหตุ", note), msg,
      h("div", { class: "toolbar" }, add, cancelBtn()),
      list.length ? h("label", { class: "f", text: "ค้างหักอยู่" }) : "", ...list);
  }

  // ---------- ประวัติ ----------
  const hist = h("div", { class: "panel" }, h("h3", { text: "ประวัติการจ่าย (ล่าสุด)" }));
  if (!data.slips.length) hist.append(h("p", { text: "ยังไม่มีการจ่าย", style: "color:#999;margin:0" }));
  for (const s of data.slips.slice(0, 30)) {
    hist.append(row(`${s.name} · ${money(s.net)} ฿`, periodText(s.from, s.to),
      h("button", { class: "sbtn", text: "สลิป", onclick: () => printSlip(ctx, s) }),
      h("button", { class: "sbtn danger", text: "ยกเลิกจ่าย", onclick: () => voidSlip(s) })));
  }
  root.append(hist);

  // ---------- ตั้งค่า ----------
  const det = h("details", { class: "panel" }, h("summary", { text: "ตั้งค่าการคำนวณ (ประกันสังคม / OT)" }));
  const names = { ssoRate: "อัตราประกันสังคม (%)", ssoCap: "เพดานค่าจ้างต่อเดือน", ssoMin: "ฐานค่าจ้างขั้นต่ำต่อเดือน", otMult: "ตัวคูณ OT", hoursPerDay: "ชั่วโมงทำงานต่อวัน", daysPerMonth: "จำนวนวันต่อเดือน (คิด OT รายเดือน)" };
  const ins = {};
  Object.entries(names).forEach(([k, t]) => { ins[k] = input(cfg[k]); det.append(field(t, ins[k])); });
  const smsg = h("div", { class: "msg" });
  det.append(smsg, h("button", { class: "pbtn", text: "บันทึกการตั้งค่า", onclick: async () => {
    const next = {};
    for (const k in ins) next[k] = num(ins[k].value);
    if (!next.hoursPerDay || !next.daysPerMonth) return (smsg.textContent = "ชั่วโมงและจำนวนวันต้องมากกว่า 0");
    try { await B.savePaySettings(shopId, next); reload(); } catch (e) { smsg.textContent = errText(e); }
  } }), h("p", { text: "ระบบช่วยคำนวณเท่านั้น โปรดตรวจอัตราล่าสุดกับสำนักงานประกันสังคมหรือนักบัญชี และยังไม่คิดภาษีหัก ณ ที่จ่าย", style: "color:#999;font-size:12px" }));
  root.append(det);
}

function printSlip(ctx, s) {
  const { h, money, receipt: r } = ctx;
  r.textContent = "";
  const line = (a, b) => h("div", { class: "r" }, h("span", { text: a }), h("span", { text: b }));
  const unit = s.payType === "month" ? "เดือน" : s.payType === "day" ? "วัน" : "ชม.";
  r.append(h("div", { text: ctx.shopName || "", style: "text-align:center;font-weight:bold" }),
    h("div", { text: "สลิปเงินเดือน", style: "text-align:center" }), h("hr"),
    line("ชื่อ", s.name), h("div", { text: "งวด " + periodText(s.from, s.to) }), line("วันที่จ่าย", thDate(ymd(new Date(s.paidAt)))), h("hr"),
    line(`ค่าจ้าง (${s.units} ${unit} × ${money(s.rate)})`, money(s.base)));
  if (s.otPay) r.append(line(`OT ${s.otHours} ชม.`, money(s.otPay)));
  if (s.bonus) r.append(line("โบนัส", money(s.bonus)));
  if (s.tips) r.append(line("ทิป/เซอร์วิสชาร์จ", money(s.tips)));
  if (s.ssoEmp) r.append(line("หักประกันสังคม", "-" + money(s.ssoEmp)));
  if (s.advance) r.append(line("หักเงินเบิก", "-" + money(s.advance)));
  if (s.otherDeduct) r.append(line("หักอื่น ๆ", "-" + money(s.otherDeduct)));
  r.append(h("hr"), line("รับสุทธิ", money(s.net)));
  if (s.note) r.append(h("div", { text: s.note }));
  r.append(h("div", { text: "ลงชื่อผู้รับ ....................", style: "margin-top:24px" }));
  window.print();
}
