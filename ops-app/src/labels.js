// Officer-facing labels: statuses, claim types, documents, audit events.

export const STATUSES = [
  "MANUAL_REVIEW",
  "SENIOR_REVIEW",
  "DOCS_PENDING",
  "CUSTOMER_CONFIRMATION_PENDING",
  "REJECT_RECOMMENDED",
  "FAST_TRACK_APPROVED",
  "APPROVED",
  "SETTLED",
  "REJECTED",
  "AUTO_CLOSED",
];

// Which queue bucket a status belongs to (display-only; decisions stay in the API).
export const NEEDS_ACTION = new Set([
  "MANUAL_REVIEW",
  "SENIOR_REVIEW",
  "REJECT_RECOMMENDED",
]);
export const WAITING_CUSTOMER = new Set(["DOCS_PENDING", "CUSTOMER_CONFIRMATION_PENDING"]);
export const DECIDED = new Set([
  "FAST_TRACK_APPROVED",
  "APPROVED",
  "SETTLED",
  "REJECTED",
  "AUTO_CLOSED",
]);

export const STATUS_INFO = {
  MANUAL_REVIEW: { label: "Manual review", tone: "amber" },
  SENIOR_REVIEW: { label: "Senior review", tone: "amber" },
  DOCS_PENDING: { label: "Docs pending", tone: "amber" },
  CUSTOMER_CONFIRMATION_PENDING: { label: "Customer confirmation", tone: "amber" },
  REJECT_RECOMMENDED: { label: "Reject recommended", tone: "red" },
  FAST_TRACK_APPROVED: { label: "Fast-track approved", tone: "green" },
  APPROVED: { label: "Approved", tone: "green" },
  SETTLED: { label: "Settled", tone: "green" },
  REJECTED: { label: "Rejected", tone: "red" },
  AUTO_CLOSED: { label: "Auto-closed", tone: "gray" },
};

export const TYPE_LABELS = {
  accident: "Accident",
  theft: "Theft",
  flood: "Flood",
  glass: "Glass",
};

export const DOC_LABELS = {
  RC: "RC",
  DRIVING_LICENCE: "Driving licence",
  REPAIR_ESTIMATE: "Repair estimate",
  PHOTOS: "Photos",
  FIR: "FIR",
  BOTH_KEYS: "Both keys",
};

// Documents typically expected per claim type (display hint only; the
// missing-document verdict belongs to the API, not the UI).
export const TYPICAL_DOCS = {
  accident: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
  theft: ["RC", "DRIVING_LICENCE", "FIR", "BOTH_KEYS"],
  flood: ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
  glass: ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
};

export const AUDIT_LABELS = {
  CLAIM_FILED: "Claim filed",
  CLAIM_SEEDED: "Claim opened",
  CLAIM_ID_MINTED: "Claim ID assigned",
  STATUS_CHANGED: "Status changed",
  NOTE_ADDED: "Note added",
  PHOTO_UPLOADED: "Photo uploaded",
  AMOUNT_CHANGED: "Approved payout changed",
  TRIAGED: "Auto-triage (rules)",
  REMINDER_SENT: "Document reminder sent (SLA)",
  AUTO_CLOSED: "Auto-closed after 3 reminders (SLA)",
  SLA_BREACH: "SLA breach alert — 48h+ without a decision",
};

// B2 flags in plain words for the detail view.
export const FLAG_LABELS = {
  EARLY_CLAIM: "Early claim (<15 days into the policy)",
  LATE_INTIMATION: "Reported late (>7 days after incident)",
  DUPLICATE_SUSPECTED: "Possible duplicate claim",
  TOTAL_LOSS_CANDIDATE: "Total-loss candidate",
  HIGH_VALUE: "High value (>₹1 lakh payout)",
  ZERO_DEP_EXHAUSTED: "Zero-dep used up (2 approved this year)",
  NCB_ADVISORY: "NCB advisory — payout < bonus at stake",
  EXCLUSION: "Exclusion applies (M-6)",
  POLICY_INACTIVE: "Policy not active on incident date",
};

export function flagTone(flag) {
  return flag === "EXCLUSION" || flag === "POLICY_INACTIVE" ? "red" : "amber";
}

export const CAUSE_LABELS = {
  collision: "Collision",
  mechanical_breakdown: "Mechanical breakdown",
  wear_and_tear: "Wear and tear",
};

export function statusInfo(status) {
  return STATUS_INFO[status] || { label: status || "—", tone: "gray" };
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

// Server timestamps are local IST with no timezone suffix.
export function daysInStatus(statusUpdatedIso, nowMs = Date.now()) {
  const h = hoursSince(statusUpdatedIso, nowMs);
  return h === null ? null : Math.floor(h / 24);
}

export function hoursSince(iso, nowMs = Date.now()) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, (nowMs - t) / 3600000);
}

// Display-only priority signal for the queue, mirroring the playbook's SLA
// definitions (B5) — the actual SLA actions live in the Level 2 job:
//   S3: MANUAL_REVIEW / SENIOR_REVIEW with no decision for >48h
//   S1: DOCS_PENDING, <3 reminders, ≥72h since last reminder (or status change)
//   S2: DOCS_PENDING, 3 reminders sent, ≥15 days since status change
export function overdueInfo(c, nowMs = Date.now()) {
  if (c.status === "MANUAL_REVIEW" || c.status === "SENIOR_REVIEW") {
    const h = hoursSince(c.status_updated_at, nowMs);
    if (h !== null && h > 48)
      return { overdue: true, why: "No decision in over 48h (SLA breach due)" };
  }
  if (c.status === "DOCS_PENDING") {
    if ((c.reminders_sent || 0) < 3) {
      const h = hoursSince(c.last_reminder_at || c.status_updated_at, nowMs);
      if (h !== null && h >= 72)
        return { overdue: true, why: "Customer reminder due (72h+ since last one)" };
    } else {
      const h = hoursSince(c.status_updated_at, nowMs);
      if (h !== null && h >= 15 * 24)
        return { overdue: true, why: "Auto-close due (3 reminders + 15 days)" };
    }
  }
  return { overdue: false, why: "" };
}

export function money(n) {
  if (n === null || n === undefined || n === "") return "—";
  return "₹" + Number(n).toLocaleString("en-IN");
}
