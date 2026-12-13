// Tests for Goal 2 (Billing and payment) rules. Run from the project folder: node --test
import test from "node:test";
import assert from "node:assert/strict";
import {
  money, localISODate, isExpired, addLine, subtotal, discountAmount, netTotal, isValidDiscount,
  changeDue, balanceDue, paymentStatus, validatePayment, validateSale, scheduleDone, allSchedulesDone, confirmSale,
} from "../billing.mjs";

const TODAY = "2026-12-07";
const batch = (over = {}) => ({ id: "b1", name: "Paracetamol", manufacturer: "Sample Pharma", expiry: "2027-06-01", stock: 10, price: 2.5, tier: "OTC", ...over });
const line = (over = {}) => ({ batchId: "b1", name: "Paracetamol", manufacturer: "Sample Pharma", expiry: "2027-06-01", tier: "OTC", price: 2.5, qty: 1, schedule: null, ...over });

// ---------- Goal 2.1: lines, expiry, controlled, quantity vs stock ----------
test("selling the last unit is allowed (qty equal to stock)", () => {
  const cart = addLine([], batch({ stock: 1 }), 1, TODAY);
  assert.equal(cart[0].qty, 1);
  assert.equal(addLine([], batch({ stock: 5 }), 5, TODAY)[0].qty, 5);
});

test("quantity above stock is rejected, also when adding to an existing line", () => {
  assert.throws(() => addLine([], batch({ stock: 5 }), 6, TODAY), /Not enough stock/);
  const cart = addLine([], batch({ stock: 5 }), 3, TODAY);
  assert.equal(addLine(cart, batch({ stock: 5 }), 2, TODAY)[0].qty, 5);
  assert.throws(() => addLine(cart, batch({ stock: 5 }), 3, TODAY), /Not enough stock/);
});

test("quantity must be a whole number, 1 or more", () => {
  for (const q of [0, -1, 1.5, NaN]) assert.throws(() => addLine([], batch(), q, TODAY), /whole number/);
});

test("a batch can be sold up to and including its expiry date, not after", () => {
  assert.equal(isExpired({ expiry: TODAY }, TODAY), false, "expiry day itself is still sellable");
  assert.equal(isExpired({ expiry: "2026-12-06" }, TODAY), true);
  assert.doesNotThrow(() => addLine([], batch({ expiry: TODAY }), 1, TODAY));
  assert.throws(() => addLine([], batch({ expiry: "2026-12-06" }), 1, TODAY), /expired/);
});

test("controlled medicines cannot be sold", () => {
  assert.throws(() => addLine([], batch({ tier: "Controlled" }), 1, TODAY), /Controlled/);
});

test("each line keeps manufacturer and expiry", () => {
  const [l] = addLine([], batch(), 1, TODAY);
  assert.equal(l.manufacturer, "Sample Pharma");
  assert.equal(l.expiry, "2027-06-01");
});

test("localISODate uses the LOCAL calendar date, not UTC", () => {
  // 00:30 local time on 7 Dec. In Nepal (UTC+5:45) toISOString() would still say 6 Dec.
  const d = new Date(2026, 11, 7, 0, 30);
  assert.equal(localISODate(d), "2026-12-07");
  assert.equal(localISODate(new Date(2026, 0, 5)), "2026-01-05", "zero-padded month and day");
});

// ---------- Goal 2.2: discount and rounding ----------
test("discount must be 0..100 percent", () => {
  for (const ok of ["", "0", "10", "12.5", "100", 0, 100]) assert.equal(isValidDiscount(ok), true, `valid: ${ok}`);
  for (const bad of ["-1", "100.01", "150", "abc"]) assert.equal(isValidDiscount(bad), false, `invalid: ${bad}`);
  const cart = [line({ qty: 4 })]; // 10.00
  const cash = { method: "Cash", received: "1000" };
  assert.ok(validateSale(cart, "150", cash, false).some((e) => e.field === "discount"));
  assert.ok(validateSale(cart, "-5", cash, false).some((e) => e.field === "discount"));
  assert.equal(validateSale(cart, "100", cash, false).length, 0);
});

test("an invalid discount never produces a negative total on screen", () => {
  const cart = [line({ qty: 4 })]; // 10.00
  assert.equal(netTotal(cart, "150"), 0);
  assert.equal(netTotal(cart, "-20"), 10);
});

test("amounts are rounded to 2 decimals", () => {
  const cart = [line({ price: 3.75, qty: 3 })]; // 11.25
  assert.equal(subtotal(cart), 11.25);
  assert.equal(discountAmount(cart, "10"), 1.13); // 1.125 -> 1.13
  assert.equal(netTotal(cart, "10"), 10.12);
  assert.equal(money(0.1 + 0.2), 0.3);
});

// ---------- Goal 2.4: payment methods ----------
test("cash: change keeps the paisa (not floored)", () => {
  assert.equal(changeDue({ method: "Cash", received: "100" }, 89.75), 10.25);
  assert.equal(changeDue({ method: "Cash", received: "50.5" }, 50.25), 0.25);
});

test("cash: change is never negative, and received must cover the total", () => {
  assert.equal(changeDue({ method: "Cash", received: "" }, 89.75), 0);
  assert.equal(changeDue({ method: "Cash", received: "50" }, 89.75), 0);
  assert.deepEqual(validatePayment({ method: "Cash", received: "50" }, 89.75).map((e) => e.field), ["received"]);
  assert.deepEqual(validatePayment({ method: "Cash", received: "" }, 89.75).map((e) => e.field), ["received"]);
  assert.deepEqual(validatePayment({ method: "Cash", received: "89.75" }, 89.75), []);
});

test("Fonepay QR needs a transaction reference", () => {
  assert.deepEqual(validatePayment({ method: "Fonepay QR", reference: " " }, 10).map((e) => e.field), ["reference"]);
  assert.deepEqual(validatePayment({ method: "Fonepay QR", reference: "TX123" }, 10), []);
});

test("credit: status is Paid, Partial or Unpaid", () => {
  const credit = (paidNow) => ({ method: "Credit", paidNow });
  assert.equal(paymentStatus(credit("0"), 100), "Unpaid");
  assert.equal(paymentStatus(credit(""), 100), "Unpaid");
  assert.equal(paymentStatus(credit("40"), 100), "Partial");
  assert.equal(paymentStatus(credit("99.99"), 100), "Partial");
  assert.equal(paymentStatus(credit("100"), 100), "Paid");
  assert.equal(paymentStatus({ method: "Cash" }, 100), "Paid");
});

test("credit: balance due, name, phone and paid-now range", () => {
  assert.equal(balanceDue({ method: "Credit", paidNow: "40.25" }, 100), 59.75);
  const ok = { method: "Credit", customerName: "Sita", customerPhone: "9812345678", paidNow: "40" };
  assert.deepEqual(validatePayment(ok, 100), []);
  assert.deepEqual(validatePayment({ ...ok, customerName: "", customerPhone: "8812345678", paidNow: "150" }, 100).map((e) => e.field),
    ["customerName", "customerPhone", "paidNow"]);
});

// ---------- Goal 2.3: prescription ----------
test("prescription medicines need 'Prescription checked'", () => {
  const cart = [line({ tier: "Rx Required", price: 12, qty: 1 })];
  const cash = { method: "Cash", received: "12" };
  assert.ok(validateSale(cart, "0", cash, false).some((e) => e.field === "rx"));
  assert.equal(validateSale(cart, "0", cash, true).length, 0);
});

// ---------- Goal 2.5: confirm sale ----------
test("confirming a sale deducts stock", () => {
  const batches = [batch({ id: "b1", stock: 10 }), batch({ id: "b2", stock: 3 })];
  const out = confirmSale(batches, [line({ batchId: "b1", qty: 4 }), line({ batchId: "b2", qty: 3 })]);
  assert.deepEqual(out.map((b) => b.stock), [6, 0]);
});

test("confirmSale does not edit the caller's stock data in place", () => {
  const batches = [batch({ id: "b1", stock: 10 })];
  const snapshot = structuredClone(batches);
  const out = confirmSale(batches, [line({ batchId: "b1", qty: 4 })]);
  assert.deepEqual(batches, snapshot, "input array and objects unchanged");
  assert.notEqual(out, batches, "a new array is returned");
  assert.equal(out[0].stock, 6);
});

test("confirmSale is all-or-nothing: one bad line means no stock changes", () => {
  const batches = [batch({ id: "b1", stock: 10 }), batch({ id: "b2", stock: 2 })];
  const snapshot = structuredClone(batches);
  const cart = [line({ batchId: "b1", qty: 4 }), line({ batchId: "b2", qty: 5, name: "Amoxicillin" })];
  assert.throws(() => confirmSale(batches, cart), /Not enough stock for Amoxicillin/);
  assert.deepEqual(batches, snapshot, "first line must NOT have been deducted");
});

test("confirmSale fails when a batch no longer exists", () => {
  assert.throws(() => confirmSale([batch({ id: "b1" })], [line({ batchId: "gone", name: "X" })]), /Not enough stock for X/);
});

// ---------- Goal 2.6: dosage schedules ----------
test("a schedule needs a frequency and whole days, 1 or more", () => {
  assert.equal(scheduleDone(line({ schedule: { frequency: "Once daily", days: "5" } })), true);
  assert.equal(scheduleDone(line({ schedule: { frequency: "Once daily", days: "0" } })), false);
  assert.equal(scheduleDone(line({ schedule: { frequency: "Once daily", days: "" } })), false);
  assert.equal(scheduleDone(line({ schedule: { frequency: "Once daily", days: "1.5" } })), false);
  assert.equal(scheduleDone(line({ schedule: { frequency: "", days: "5" } })), false);
  assert.equal(scheduleDone(line({ schedule: null })), false);
});

test("the invoice can print only when EVERY medicine has a schedule", () => {
  const done = { frequency: "Twice daily", days: "3" };
  assert.equal(allSchedulesDone([]), false);
  assert.equal(allSchedulesDone([line({ schedule: done }), line({ batchId: "b2", schedule: null })]), false);
  assert.equal(allSchedulesDone([line({ schedule: done }), line({ batchId: "b2", schedule: done })]), true);
});
