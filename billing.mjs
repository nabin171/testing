export const METHODS = ["Cash", "Fonepay QR", "Credit"];
export const FREQUENCIES = ["Once daily", "Twice daily", "Three times daily", "Every 6 hours"];

export const money = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

// "YYYY-MM-DD" in the device's LOCAL time zone. toISOString() is UTC, which in Nepal
// (UTC+5:45) still gives yesterday's date between 00:00 and 05:45.
export function localISODate(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Goal 2.1: sellable up to AND including the expiry date (ISO date strings compare correctly).
export function isExpired(batch, today) {
  return batch.expiry < today;
}

export function addLine(cart, batch, qty, today) {
  if (!Number.isInteger(qty) || qty < 1) throw new Error("Quantity must be a whole number, 1 or more");
  if (batch.tier === "Controlled") throw new Error("Controlled medicines cannot be sold");
  if (isExpired(batch, today)) throw new Error("This batch is expired");
  const existing = cart.find((l) => l.batchId === batch.id);
  const total = (existing ? existing.qty : 0) + qty;
  // Goal 2.1: quantity may EQUAL stock (selling the last unit is allowed).
  if (total > batch.stock) throw new Error("Not enough stock");
  if (existing) return cart.map((l) => (l.batchId === batch.id ? { ...l, qty: total } : l));
  return [...cart, { batchId: batch.id, name: batch.name, manufacturer: batch.manufacturer, expiry: batch.expiry, tier: batch.tier, price: batch.price, qty, schedule: null }];
}

export const subtotal = (cart) => money(cart.reduce((sum, l) => sum + l.price * l.qty, 0));

// Goal 2.2: discount is a percentage from 0 to 100 (empty means 0).
export function isValidDiscount(pct) {
  if (String(pct ?? "").trim() === "") return true;
  const p = Number(pct);
  return Number.isFinite(p) && p >= 0 && p <= 100;
}

export function discountAmount(cart, pct) {
  // Clamped so the screen never shows a negative total while an invalid value is typed;
  // validateSale() still blocks the sale until the value is fixed.
  const p = Math.min(100, Math.max(0, Number(pct) || 0));
  return money((subtotal(cart) * p) / 100);
}

export const netTotal = (cart, pct) => money(subtotal(cart) - discountAmount(cart, pct));

export function changeDue(pay, net) {
  // Goal 2.2/2.4: keep the paisa (Math.floor dropped them) and never show negative change.
  if (pay.method !== "Cash") return 0;
  return Math.max(0, money((Number(pay.received) || 0) - net));
}

export function balanceDue(pay, net) {
  return pay.method === "Credit" ? money(net - (Number(pay.paidNow) || 0)) : 0;
}

export function paymentStatus(pay, net) {
  if (pay.method !== "Credit") return "Paid";
  // Goal 2.4: Paid (covers the total), Partial (something paid) or Unpaid (nothing paid).
  const paid = Number(pay.paidNow) || 0;
  if (paid >= net) return "Paid";
  return paid > 0 ? "Partial" : "Unpaid";
}

export function validatePayment(pay, net) {
  const errors = [];
  const add = (field, msg) => errors.push({ field, msg });
  if (pay.method === "Cash") {
    if (pay.received === "" || Number(pay.received) < net) add("received", "Amount received is less than the total");
  } else if (pay.method === "Fonepay QR") {
    if (!String(pay.reference || "").trim()) add("reference", "Enter the Fonepay transaction reference");
  } else if (pay.method === "Credit") {
    if (!String(pay.customerName || "").trim()) add("customerName", "Enter the customer name");
    if (!/^9\d{9}$/.test(pay.customerPhone || "")) add("customerPhone", "Phone must be 10 digits and start with 9");
    const paid = Number(pay.paidNow) || 0;
    if (paid < 0 || paid > net) add("paidNow", "Paid now must be between 0 and the total");
  } else add("method", "Choose a payment method");
  return errors;
}

export function validateSale(cart, pct, pay, rxChecked) {
  const errors = [];
  if (cart.length === 0) errors.push({ field: "cart", msg: "Add at least one medicine" });
  if (!isValidDiscount(pct)) errors.push({ field: "discount", msg: "Discount must be between 0 and 100%" });
  if (cart.some((l) => l.tier === "Rx Required") && !rxChecked) errors.push({ field: "rx", msg: "Confirm the prescription was checked" });
  return errors.concat(validatePayment(pay, netTotal(cart, pct)));
}

export function scheduleDone(line) {
  const days = line.schedule ? String(line.schedule.days ?? "").trim() : "";
  return Boolean(line.schedule && line.schedule.frequency && /^\d+$/.test(days) && Number(days) >= 1);
}

// Goal 2.6: EVERY medicine needs a schedule (.some let one schedule unlock printing).
export const allSchedulesDone = (cart) => cart.length > 0 && cart.every(scheduleDone);

// Goal 2.5: all-or-nothing, and the caller's data is never edited in place.
// Pass 1 checks every line (quantities summed per batch). Only if all pass does
// pass 2 build a NEW array, with new objects for the batches whose stock changes.
export function confirmSale(batches, cart) {
  const need = new Map();
  for (const l of cart) need.set(l.batchId, (need.get(l.batchId) || 0) + l.qty);
  for (const l of cart) {
    const b = batches.find((x) => x.id === l.batchId);
    if (!b || need.get(l.batchId) > b.stock) throw new Error("Not enough stock for " + l.name);
  }
  return batches.map((b) => (need.has(b.id) ? { ...b, stock: b.stock - need.get(b.id) } : b));
}
