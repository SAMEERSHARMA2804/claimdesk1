// Plain-words labels for claim types, documents, statuses and audit events.
// Insurance jargon stays in the API; people get people words.

export const CLAIM_TYPES = [
  { value: "accident", label: "Accident", sub: "A crash, scrape or bump" },
  { value: "theft", label: "Theft", sub: "The car was stolen" },
  { value: "flood", label: "Flood", sub: "Water got into the car" },
  { value: "glass", label: "Broken glass", sub: "Windscreen or a window" },
];

export const CAUSES = [
  { value: "collision", label: "Crash or impact" },
  { value: "mechanical_breakdown", label: "Mechanical or electrical failure" },
  { value: "wear_and_tear", label: "Wear and tear" },
];

export const DOC_LABELS = {
  RC: "Car papers (RC)",
  DRIVING_LICENCE: "Driving licence",
  REPAIR_ESTIMATE: "Garage's repair estimate",
  PHOTOS: "Photos of the damage",
  FIR: "Police report (FIR)",
  BOTH_KEYS: "Both car keys",
};

// Display only: what's typically needed per claim type. The real decision
// about missing documents is the Level 2 engine's job, server-side.
export const REQUIRED_DOCS = {
  accident: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
  theft: ["RC", "DRIVING_LICENCE", "FIR", "BOTH_KEYS"],
  flood: ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
  glass: ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
};

export const PART_TYPES = [
  { value: "", label: "Not sure" },
  { value: "plastic", label: "Plastic part — bumper, trim" },
  { value: "metal", label: "Metal part — door, bonnet" },
  { value: "glass", label: "Glass" },
  { value: "paint", label: "Paint" },
  { value: "labour", label: "Labour / workmanship" },
  { value: "rubber", label: "Rubber part" },
  { value: "fibreglass", label: "Fibreglass part" },
];

export const STATUS_INFO = {
  MANUAL_REVIEW: { label: "With our claims team", tone: "amber", meaning: "A claims expert is reviewing your claim. This usually takes a day or two." },
  SENIOR_REVIEW: { label: "With our senior team", tone: "amber", meaning: "This one needs a senior expert because of its size or type. We'll be careful, and in touch." },
  DOCS_PENDING: { label: "Waiting for documents", tone: "amber", meaning: "We need a few things from you before we can decide — see the list below." },
  FAST_TRACK_APPROVED: { label: "Approved", tone: "green", meaning: "Good news — this claim is approved. The garage can start work." },
  APPROVED: { label: "Approved", tone: "green", meaning: "Good news — this claim is approved." },
  SETTLED: { label: "Finished — money sent", tone: "green", meaning: "This claim is settled and closed." },
  REJECTED: { label: "Can't be paid", tone: "red", meaning: "We're sorry — this claim can't be paid. Our team will explain why and what your options are." },
  REJECT_RECOMMENDED: { label: "In final checks", tone: "amber", meaning: "Our team is doing the final checks on this claim and will be in touch." },
  CUSTOMER_CONFIRMATION_PENDING: { label: "We need your OK", tone: "amber", meaning: "Before we go further, we need you to confirm this claim is worth making." },
  AUTO_CLOSED: { label: "Closed — we didn't hear back", tone: "gray", meaning: "We closed this claim because we didn't receive the documents. Call us and we can reopen it." },
};

export const AUDIT_LABELS = {
  CLAIM_FILED: "Claim received",
  CLAIM_SEEDED: "Claim opened",
  CLAIM_ID_MINTED: "Claim number assigned",
  STATUS_CHANGED: "Status updated",
  NOTE_ADDED: "Our team added a note",
  PHOTO_UPLOADED: "Photo added",
  TRIAGED: "We checked your claim against our rules",
  AMOUNT_CHANGED: "Our team reviewed the payout",
  REMINDER_SENT: "We sent you a reminder about the documents",
  AUTO_CLOSED: "We closed your claim — we didn't receive the documents",
  SLA_BREACH: "We've flagged your claim for priority attention",
};

export function statusInfo(status) {
  return STATUS_INFO[status] || { label: status || "", tone: "gray", meaning: "" };
}

export function partTypeLabel(v) {
  const p = PART_TYPES.find((x) => x.value === v);
  return p ? p.label : v || "";
}

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export function friendlyDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("T")[0].split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

export function friendlyDateTime(iso) {
  if (!iso) return "";
  const [datePart, timePart] = iso.split("T");
  const [y, m, d] = datePart.split("-");
  const [hh, mm] = (timePart || "00:00").split(":");
  const h = Number(hh);
  const ampm = h >= 12 ? "pm" : "am";
  const h12 = h % 12 || 12;
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}, ${h12}:${mm} ${ampm}`;
}

export function money(n) {
  if (n === null || n === undefined) return "";
  return "₹" + Number(n).toLocaleString("en-IN");
}

export function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
