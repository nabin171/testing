export const PROVINCES = ["Koshi", "Madhesh", "Bagmati", "Gandaki", "Lumbini", "Karnali", "Sudurpashchim"];
export const PLANS = { "Nirogi Pulse": 1000, "Nirogi Fortress": 2500, "Nirogi Horizon": 4000 };

export function parseMapsLink(url) {
  const m = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(url || "");
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}

export function isValidPhone(v) {
  // Goal 1.3: exactly 10 digits AND starts with 9.
  return /^9\d{9}$/.test(String(v || "").trim());
}

export function isValidEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || "");
}

export function monthsToDays(months) {
  // Goal 1.5: billing is stored in days, 30 days per month.
  return months * 30;
}

export function amountFor(plan, months) {
  if (!(plan in PLANS)) return null;
  return PLANS[plan] * months;
}

export function wordCount(text) {
  return (text || "").trim().split(/\s+/).filter(Boolean).length;
}

const isWhole = (v, min) => /^\d+$/.test(String(v).trim()) && Number(v) >= min;

export function validate(d) {
  const errors = [];
  const add = (tab, field, label, msg) => errors.push({ tab, field, label, msg });
  const p = d.pharmacy, o = d.owner, s = d.subscription, docs = d.documents;

  if (!p.name.trim()) add("pharmacy", "name", "Pharmacy name", "Enter the pharmacy name");
  if (!p.province) add("pharmacy", "province", "Province", "Select a province");
  if (!p.city.trim()) add("pharmacy", "city", "City / Municipality", "Enter the city or municipality");
  if (!isWhole(p.ward, 1)) add("pharmacy", "ward", "Ward", "Enter a ward number, 1 or more");
  if (!p.address1.trim()) add("pharmacy", "address1", "Address line 1", "Enter the street, tole or landmark");
  // Goal 1.2: Address line 2 is optional, so it is not validated.
  if (!p.mapsLink.trim()) add("pharmacy", "mapsLink", "Google Maps link", "Paste the Google Maps link");
  else if (!parseMapsLink(p.mapsLink)) add("pharmacy", "mapsLink", "Google Maps link", "Could not read a location from this link");

  if (!o.name.trim()) add("owner", "name", "Owner name", "Enter the owner's full name");
  if (!o.phone.trim()) add("owner", "phone", "Mobile number", "Enter the mobile number");
  else if (!isValidPhone(o.phone)) add("owner", "phone", "Mobile number", "Must be 10 digits and start with 9");
  if (!o.email.trim()) add("owner", "email", "Email", "Enter the email");
  else if (!isValidEmail(o.email)) add("owner", "email", "Email", "Enter a valid email");
  if (!o.consent) add("owner", "consent", "SMS and email consent", "Consent is required");

  if (docs.pan.no && !/^\d{9}$/.test(docs.pan.no)) add("documents", "pan.no", "PAN no.", "PAN must be 9 digits");

  if (!s.plan) add("subscription", "plan", "Plan", "Select a plan");
  if (s.startAs === "Trial" && !isWhole(s.trialDays, 0)) add("subscription", "trialDays", "Trial days", "Enter 0 or more days");
  if (s.startAs === "Paid" && !isWhole(s.months, 1)) add("subscription", "months", "Number of months", "Enter a whole number, 1 or more");
  if (s.override) {
    if (!(Number(s.manualAmount) > 0)) add("subscription", "manualAmount", "Manual amount", "Enter the manual amount");
    if (!s.reason.trim()) add("subscription", "reason", "Reason for the override", "Give a reason for the override");
  }
  if (wordCount(s.notes) > 100) add("subscription", "notes", "Notes", "Notes can be at most 100 words");
  return errors;
}

export function documentStatus(docs) {
  // Goal 1.4: BOTH files are needed for Pending Verification; otherwise Lead.
  return docs.dda.file && docs.pan.file ? "Pending Verification" : "Lead";
}

export function documentNotes(docs) {
  const notes = [];
  if (!docs.dda.file) notes.push("DDA licence file not uploaded");
  if (!docs.pan.file) notes.push("PAN / VAT file not uploaded");
  return notes;
}
