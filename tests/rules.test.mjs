// Tests for Goal 1 (Register pharmacy) rules. Run from the project folder: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { isValidPhone, monthsToDays, amountFor, validate, documentStatus, documentNotes, parseMapsLink } from "../rules.mjs";

// A fully valid form; each test changes one thing.
const validData = () => ({
  pharmacy: { name: "Nirogi Pharmacy", registeredName: "", province: "Bagmati", city: "Kathmandu", ward: "4",
    address1: "New Road", address2: "", mapsLink: "https://www.google.com/maps/@27.7041,85.3076,17z" },
  owner: { name: "Ram Shrestha", phone: "9812345678", email: "ram@example.com", referral: "", consent: true },
  documents: { dda: { no: "", expiry: "", file: null }, pan: { no: "", file: null } },
  subscription: { startAs: "Trial", plan: "Nirogi Pulse", trialDays: "30", months: "1", override: false, manualAmount: "", reason: "", notes: "" },
});
const fields = (errors) => errors.map((e) => `${e.tab}.${e.field}`);

test("mobile: exactly 10 digits and must start with 9", () => {
  assert.equal(isValidPhone("9812345678"), true);
  assert.equal(isValidPhone("9700000000"), true);
  assert.equal(isValidPhone("8812345678"), false, "10 digits but starts with 8");
  assert.equal(isValidPhone("0123456789"), false, "10 digits but starts with 0");
  assert.equal(isValidPhone("981234567"), false, "9 digits");
  assert.equal(isValidPhone("98123456789"), false, "11 digits");
  assert.equal(isValidPhone("98123abc78"), false);
});

test("mobile not starting with 9 shows the 'start with 9' error in validate()", () => {
  const d = validData();
  d.owner.phone = "8812345678";
  const err = validate(d).find((e) => e.field === "phone");
  assert.ok(err, "expected a phone error");
  assert.match(err.msg, /start with 9/);
});

test("Address line 2 is optional; Address line 1 is required", () => {
  const d = validData();
  d.pharmacy.address2 = "";
  assert.deepEqual(validate(d), [], "a valid form with empty address line 2 has no errors");
  d.pharmacy.address1 = "  ";
  assert.deepEqual(fields(validate(d)), ["pharmacy.address1"]);
});

test("billing days use 30 days per month", () => {
  assert.equal(monthsToDays(1), 30);
  assert.equal(monthsToDays(3), 90);
  assert.equal(monthsToDays(12), 360);
});

test("amount is plan price x months", () => {
  assert.equal(amountFor("Nirogi Fortress", 3), 7500);
  assert.equal(amountFor("Unknown", 3), null);
});

test("status: Pending Verification only when BOTH DDA and PAN/VAT files are uploaded", () => {
  const f = { name: "x.pdf" };
  const docs = (dda, pan) => ({ dda: { file: dda }, pan: { file: pan } });
  assert.equal(documentStatus(docs(null, null)), "Lead");
  assert.equal(documentStatus(docs(f, null)), "Lead", "DDA only must stay Lead");
  assert.equal(documentStatus(docs(null, f)), "Lead", "PAN only must stay Lead");
  assert.equal(documentStatus(docs(f, f)), "Pending Verification");
});

test("missing document files never block registering (no validation errors)", () => {
  const d = validData();
  assert.deepEqual(validate(d), []);
  assert.deepEqual(documentNotes(d.documents), ["DDA licence file not uploaded", "PAN / VAT file not uploaded"]);
});

test("coordinates are read from the Google Maps link", () => {
  assert.deepEqual(parseMapsLink("https://www.google.com/maps/@27.7041,85.3076,17z"), { lat: 27.7041, lng: 85.3076 });
  assert.equal(parseMapsLink("https://example.com"), null);
});

test("override needs a manual amount and a reason; notes up to 100 words", () => {
  const d = validData();
  d.subscription.override = true;
  assert.deepEqual(fields(validate(d)), ["subscription.manualAmount", "subscription.reason"]);
  d.subscription.manualAmount = "500"; d.subscription.reason = "Promo";
  d.subscription.notes = Array(100).fill("w").join(" ");
  assert.deepEqual(validate(d), []);
  d.subscription.notes += " extra";
  assert.deepEqual(fields(validate(d)), ["subscription.notes"]);
});
