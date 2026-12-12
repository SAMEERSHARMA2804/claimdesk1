"""ClaimDesk SLA job — playbook B5 as plain code.

S1  DOCS_PENDING, fewer than 3 reminders sent, and at least 72h since the
    last reminder (or since status_updated_at if none was sent) → send a
    REMINDER, bump reminders_sent and stamp last_reminder_at.
S2  DOCS_PENDING, 3 reminders already sent, and at least 15 days since
    status_updated_at → status AUTO_CLOSED + AUTO_CLOSED message.
S3  MANUAL_REVIEW or SENIOR_REVIEW, more than 48h since status_updated_at →
    SLA_BREACH to the ops lead.

The playbook leaves the S3 repeat cadence open; the agreed product call is
once per status: a breach fires when a claim first crosses 48h in its
current status, and it can only fire again after the status changes and
the new status sits for 48h again (suppression is "a breach audit entry
exists at or after this status epoch's status_updated_at").

Every action writes its outbox notification and an audit_log entry, so
re-running the job with the same (or an earlier) now is always a no-op.
"""
from datetime import datetime

import db
import rules

REMINDER_AFTER_H = 72
MAX_REMINDERS = 3
AUTO_CLOSE_AFTER_DAYS = 15
BREACH_AFTER_H = 48

REVIEW_STATUSES = ("MANUAL_REVIEW", "SENIOR_REVIEW")


def _ts(s) -> datetime:
    return datetime.fromisoformat(str(s)[:19])


def _hours(a: datetime, b: datetime) -> float:
    return (b - a).total_seconds() / 3600.0


def _missing_documents(conn, claim_id: str, claim_type: str) -> list:
    submitted = {r["document"] for r in conn.execute(
        "SELECT document FROM claim_documents WHERE claim_id = ?",
        (claim_id,)).fetchall()}
    return [d for d in rules.REQUIRED_DOCS.get(claim_type, [])
            if d not in submitted]


def run(conn, now: str) -> list:
    """Run the B5 rules as of `now`. Returns the Part C action list."""
    actions = []
    t_now = _ts(now)

    # --- S1 / S2: claims still waiting on documents -----------------------
    for c in conn.execute(
        "SELECT claim_id, claim_type, status_updated_at, reminders_sent, "
        "COALESCE(last_reminder_at, status_updated_at) AS remind_since "
        "FROM claims WHERE status = 'DOCS_PENDING' ORDER BY claim_id"
    ).fetchall():
        if (c["reminders_sent"] < MAX_REMINDERS
                and _hours(_ts(c["remind_since"]), t_now) >= REMINDER_AFTER_H):
            docs = _missing_documents(conn, c["claim_id"], c["claim_type"])
            listing = ", ".join(docs) if docs else "the documents we asked for"
            db.add_notification(
                conn, c["claim_id"], "CUSTOMER", "REMINDER",
                f"We're still waiting on a few documents for your claim "
                f"{c['claim_id']}: {listing}. Please send them when you can — "
                "if we go 15 days without hearing back, we may have to close "
                "the claim.", now)
            conn.execute(
                "UPDATE claims SET reminders_sent = reminders_sent + 1, "
                "last_reminder_at = ? WHERE claim_id = ?",
                (now, c["claim_id"]))
            db.add_audit(conn, c["claim_id"], "REMINDER_SENT",
                         {"reminder_no": c["reminders_sent"] + 1,
                          "missing_documents": docs}, "sla_job", now)
            actions.append({"claim_id": c["claim_id"], "action": "REMINDER_SENT"})
        elif (c["reminders_sent"] >= MAX_REMINDERS
                and _hours(_ts(c["status_updated_at"]), t_now)
                >= AUTO_CLOSE_AFTER_DAYS * 24):
            conn.execute(
                "UPDATE claims SET status = 'AUTO_CLOSED', status_updated_at = ? "
                "WHERE claim_id = ?", (now, c["claim_id"]))
            db.add_notification(
                conn, c["claim_id"], "CUSTOMER", "AUTO_CLOSED",
                f"We haven't received the documents we asked for, so claim "
                f"{c['claim_id']} is now closed. Send them to us later and "
                "call us — we can reopen it.", now)
            db.add_audit(conn, c["claim_id"], "AUTO_CLOSED",
                         {"from_status": "DOCS_PENDING",
                          "reminders_sent": c["reminders_sent"]}, "sla_job", now)
            actions.append({"claim_id": c["claim_id"], "action": "AUTO_CLOSED"})

    # --- S3: review decisions past the 48h SLA ----------------------------
    for c in conn.execute(
        "SELECT claim_id, status, status_updated_at FROM claims "
        "WHERE status IN (?, ?) ORDER BY claim_id", REVIEW_STATUSES
    ).fetchall():
        h = _hours(_ts(c["status_updated_at"]), t_now)
        if h <= BREACH_AFTER_H:
            continue
        # once per status: a breach already recorded in this epoch suppresses
        breached = conn.execute(
            "SELECT COUNT(*) AS n FROM audit_log "
            "WHERE claim_id = ? AND action = 'SLA_BREACH' AND at >= ?",
            (c["claim_id"], c["status_updated_at"])).fetchone()["n"]
        if breached:
            continue
        label = "manual review" if c["status"] == "MANUAL_REVIEW" \
            else "senior review"
        db.add_notification(
            conn, c["claim_id"], "OPS_LEAD", "SLA_BREACH",
            f"SLA breach: claim {c['claim_id']} has been waiting in {label} "
            f"for over 48 hours ({int(h)}h so far). It needs a decision.", now)
        db.add_audit(conn, c["claim_id"], "SLA_BREACH",
                     {"status": c["status"], "hours_waiting": int(h)},
                     "sla_job", now)
        actions.append({"claim_id": c["claim_id"], "action": "SLA_BREACH"})

    conn.commit()
    return actions


def run_scheduled() -> list:
    """Hourly background tick: run as of the server's clock."""
    now = db.now_iso()
    with db.connect() as conn:
        actions = run(conn, now)
    if actions:
        summary = ", ".join(f"{a['action']}:{a['claim_id']}" for a in actions)
        print(f"[sla] {now} — {summary}")
    return actions
