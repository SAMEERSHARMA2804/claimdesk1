import { useEffect, useState } from "react";
import { getClaim, getNotes, updateStatus, addNote, updateAmount } from "./api.js";
import {
  STATUSES,
  AUDIT_LABELS,
  CAUSE_LABELS,
  DOC_LABELS,
  FLAG_LABELS,
  TYPICAL_DOCS,
  TYPE_LABELS,
  daysInStatus,
  flagTone,
  friendlyDate,
  friendlyDateTime,
  money,
  statusInfo,
} from "./labels.js";
import { ErrorBox, Spinner } from "./ui.jsx";

export default function Detail({ claimId, onChanged, onBack }) {
  const [claim, setClaim] = useState(null);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // status change form
  const [newStatus, setNewStatus] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState(null);

  // note form
  const [noteText, setNoteText] = useState("");

  // approved payout form
  const [amountInput, setAmountInput] = useState("");
  const [amountReason, setAmountReason] = useState("");

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([getClaim(claimId), getNotes(claimId)])
      .then(([c, n]) => {
        setClaim(c);
        setNotes(n.notes);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, [claimId]);
  useEffect(() => {
    setNewStatus("");
    setStatusNote("");
    setNoteText("");
    setAmountInput("");
    setAmountReason("");
    setActionMsg(null);
  }, [claimId]);

  const submitStatus = async () => {
    if (!newStatus) return;
    setBusy(true);
    setActionMsg(null);
    try {
      await updateStatus(claimId, newStatus, statusNote.trim() || null);
      setNewStatus("");
      setStatusNote("");
      load();
      onChanged();
    } catch (e) {
      setActionMsg({ tone: "red", text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const submitNote = async () => {
    const t = noteText.trim();
    if (!t) return;
    setBusy(true);
    setActionMsg(null);
    try {
      await addNote(claimId, t);
      setNoteText("");
      load();
      onChanged();
    } catch (e) {
      setActionMsg({ tone: "red", text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const submitAmount = async () => {
    const amount = Number(amountInput);
    const reason = amountReason.trim();
    if (!amountInput || Number.isNaN(amount) || amount < 0) {
      setActionMsg({ tone: "red", text: "Enter a valid amount (₹0 or more)." });
      return;
    }
    if (!reason) {
      setActionMsg({ tone: "red", text: "A reason is required for every payout change." });
      return;
    }
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await updateAmount(claimId, Math.round(amount), reason);
      setAmountInput("");
      setAmountReason("");
      setActionMsg({
        tone: "green",
        text: `Approved payout set to ${money(res.approved_amount_inr)} — reason recorded in the audit history.`,
      });
      load();
      onChanged();
    } catch (e) {
      setActionMsg({ tone: "red", text: e.message });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !claim) return <Spinner label="Loading claim…" />;
  if (error)
    return (
      <section className="detail">
        <ErrorBox message={error} onRetry={load} />
        <button className="btn-ghost" onClick={onBack}>
          ← Back to queue
        </button>
      </section>
    );
  if (!claim) return null;

  const info = statusInfo(claim.status);
  const age = daysInStatus(claim.status_updated_at);
  const submitted = new Set(claim.documents_submitted);
  const typical = TYPICAL_DOCS[claim.claim_type] || [];
  const missing = typical.filter((d) => !submitted.has(d));
  const decl = claim.declarations;
  const declFlags = decl
    ? [
        decl.driver_had_valid_licence === false && "No valid licence",
        decl.alcohol_involved === true && "Alcohol involved",
        decl.commercial_use === true && "Commercial use",
        decl.cause && decl.cause !== "collision" &&
          `Cause: ${(CAUSE_LABELS[decl.cause] || decl.cause).toLowerCase()}`,
      ].filter(Boolean)
    : [];
  const lastStatusAudit = claim.audit
    .filter((a) => a.action === "STATUS_CHANGED")
    .slice(-1)[0];

  return (
    <section className="detail">
      <button className="btn-ghost back-btn" onClick={onBack}>
        ← Queue
      </button>

      <div className="detail-head">
        <div>
          <div className="detail-id">{claim.claim_id}</div>
          <div className="detail-sub">
            {claim.policy.holder_first_name} · policy {claim.policy.policy_no} ·{" "}
            {TYPE_LABELS[claim.claim_type] || claim.claim_type}
          </div>
        </div>
        <div className="detail-head-right">
          <span className={`pill pill-lg pill-${info.tone}`}>{info.label}</span>
          {age !== null && <span className="muted small">{age}d in status</span>}
        </div>
      </div>

      {actionMsg && <div className={`flash flash-${actionMsg.tone}`}>{actionMsg.text}</div>}

      <div className="detail-grid">
        {/* ---- policy & vehicle ---- */}
        <Card title="Policy & vehicle">
          <Row k="Holder" v={claim.policy.holder_first_name} />
          <Row k="Policy" v={claim.policy.policy_no} />
          <Row
            k="Cover period"
            v={`${friendlyDate(claim.policy.start_date)} → ${friendlyDate(claim.policy.end_date)}`}
          />
          <Row k="Vehicle" v={claim.policy.vehicle.make_model} />
          <Row k="Registration" v={claim.policy.vehicle.reg_no} />
          <Row k="IDV" v={money(claim.policy.idv_inr)} />
          <Row k="Zero-dep add-on" v={claim.policy.zero_dep_addon ? "Yes" : "No"} />
          <Row k="NCB" v={`${claim.policy.ncb_percent}%`} />
          <Row k="City" v={claim.policy.city} />
        </Card>

        {/* ---- claim ---- */}
        <Card title="Claim">
          <Row k="Incident date" v={friendlyDate(claim.incident_date)} />
          <Row k="Reported" v={friendlyDateTime(claim.reported_at)} />
          <Row k="Garage" v={`${claim.garage.name}, ${claim.garage.city}${claim.garage.network ? " · network" : " · non-network"}`} />
          {claim.description && (
            <div className="desc">{claim.description}</div>
          )}
          <Row
            k="Document reminders"
            v={`${claim.reminders_sent ?? 0} sent${claim.last_reminder_at ? ` · last ${friendlyDateTime(claim.last_reminder_at)}` : ""}`}
          />
          {decl && (
            <div className="decl">
              <div className="decl-title">Declarations</div>
              <div className="decl-flags">
                <span>{decl.driver_had_valid_licence ? "✓" : "✗"} valid licence</span>
                <span>{decl.alcohol_involved ? "✗" : "✓"} no alcohol</span>
                <span>{decl.commercial_use ? "✗" : "✓"} private use</span>
                <span>cause: {CAUSE_LABELS[decl.cause] || decl.cause || "—"}</span>
              </div>
              {declFlags.length > 0 && (
                <div className="decl-warn">
                  ⚠ {declFlags.join(" · ")}
                </div>
              )}
            </div>
          )}
        </Card>

        {/* ---- documents ---- */}
        <Card title="Documents">
          <div className="docs">
            {typical.length === 0
              ? claim.documents_submitted.map((d) => (
                  <span key={d} className="doc doc-has">
                    ✓ {DOC_LABELS[d] || d}
                  </span>
                ))
              : typical.map((d) =>
                  submitted.has(d) ? (
                    <span key={d} className="doc doc-has">
                      ✓ {DOC_LABELS[d] || d}
                    </span>
                  ) : (
                    <span key={d} className="doc doc-missing">
                      ✗ {DOC_LABELS[d] || d}
                    </span>
                  )
                )}
            {claim.documents_submitted
              .filter((d) => !typical.includes(d))
              .map((d) => (
                <span key={d} className="doc doc-has">
                  ✓ {DOC_LABELS[d] || d}
                </span>
              ))}
          </div>
          {missing.length > 0 && (
            <p className="muted small">
              Missing per the usual checklist for this claim type:{" "}
              {missing.map((d) => DOC_LABELS[d] || d).join(", ")}.
            </p>
          )}
          <div className="photos-head">Photos ({claim.photos.length})</div>
          {claim.photos.length === 0 ? (
            <p className="muted small">No photos uploaded.</p>
          ) : (
            <div className="thumbs">
              {claim.photos.map((p) => (
                <a key={p.photo_id} className="thumb" href={p.url} target="_blank" rel="noreferrer" title={p.filename}>
                  <img src={p.url} alt={p.filename} />
                </a>
              ))}
            </div>
          )}
        </Card>

        {/* ---- estimate ---- */}
        <Card title="Repair estimate">
          {claim.estimate.length === 0 ? (
            <p className="muted small">No estimate lines given (e.g. theft claim).</p>
          ) : (
            <>
              <table className="est">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Part type</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {claim.estimate.map((l) => (
                    <tr key={l.line_no}>
                      <td>{l.item}</td>
                      <td className="muted">{l.part_type || "—"}</td>
                      <td className="num">{money(l.amount_inr)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan="2">Estimate total</td>
                    <td className="num">{money(claim.estimate_total_inr)}</td>
                  </tr>
                </tfoot>
              </table>
            </>
          )}
        </Card>

        {/* ---- rules verdict (Level 2) ---- */}
        <Card title="Rules verdict (auto-triage)">
          {claim.triage_rule ? (
            <>
              <Row k="Matched rule" v={claim.triage_rule} strong />
              <p className="nomargin">{claim.triage_reason}</p>
            </>
          ) : (
            <p className="muted small nomargin">
              Filed before the rules engine, or opened from seed data — no
              auto-triage verdict recorded.
            </p>
          )}
          {(claim.flags || []).length > 0 && (
            <div className="flagrow">
              {claim.flags.map((f) => (
                <span key={f} className={`pill pill-${flagTone(f)}`} title={f}>
                  {FLAG_LABELS[f] || f}
                </span>
              ))}
            </div>
          )}
        </Card>

        {/* ---- payout ---- */}
        <Card title="Approved payout" className="card-work">
          <Row k="Garage estimate (calculated)" v={money(claim.estimate_total_inr)} />
          <Row k="Rules payout (after dep + deductible)" v={money(claim.estimated_payable_inr)} />
          <Row
            k="Approved payout"
            v={claim.approved_amount_inr !== null && claim.approved_amount_inr !== undefined ? money(claim.approved_amount_inr) : "Not set yet"}
            strong
          />
          <p className="muted small">
            The garage estimate and the rules payout are stored separately and
            are never modified here. Every payout change needs a reason — it
            goes into the audit history.
          </p>
          <div className="workrow">
            <input
              className="select amount-input"
              type="number"
              min="0"
              step="100"
              placeholder="New approved amount ₹"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              aria-label="New approved amount"
            />
            <button
              className="btn-primary"
              onClick={submitAmount}
              disabled={busy || !amountInput || !amountReason.trim()}
            >
              Save
            </button>
          </div>
          <textarea
            className="textarea"
            rows="2"
            placeholder="Reason (required) — e.g. 'Labour line over-estimated; revised after garage call'"
            value={amountReason}
            onChange={(e) => setAmountReason(e.target.value)}
          />
        </Card>

        {/* ---- work the claim ---- */}
        <Card title="Change status" className="card-work">
          <div className="workrow">
            <select
              className="select"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              aria-label="New status"
            >
              <option value="">Choose new status…</option>
              {STATUSES.map((s) => (
                <option key={s} value={s} disabled={s === claim.status}>
                  {statusInfo(s).label}
                  {s === claim.status ? " (current)" : ""}
                </option>
              ))}
            </select>
            <button
              className="btn-primary"
              onClick={submitStatus}
              disabled={busy || !newStatus}
            >
              Apply
            </button>
          </div>
          <textarea
            className="textarea"
            rows="2"
            placeholder="Optional note to record with the change (the customer sees the status; notes stay internal)"
            value={statusNote}
            onChange={(e) => setStatusNote(e.target.value)}
          />
          {lastStatusAudit && (
            <p className="muted small">
              Last change {friendlyDateTime(lastStatusAudit.at)} by{" "}
              {lastStatusAudit.actor === "customer" ? "customer" : lastStatusAudit.actor}
              {lastStatusAudit.details?.from
                ? ` (${statusInfo(lastStatusAudit.details.from).label} → ${
                    statusInfo(lastStatusAudit.details.to).label
                  })`
                : ""}
            </p>
          )}
        </Card>

        {/* ---- notes ---- */}
        <Card title={`Notes (${notes.length}) — internal`}>
          {notes.length === 0 && <p className="muted small">No notes yet.</p>}
          {notes.map((n) => (
            <div key={n.note_id} className="note">
              <div className="note-body">{n.note}</div>
              <div className="note-meta">
                {n.author === "customer" ? "customer" : n.author} ·{" "}
                {friendlyDateTime(n.created_at)}
              </div>
            </div>
          ))}
          <div className="workrow">
            <textarea
              className="textarea"
              rows="2"
              placeholder="Add an internal note…"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
            />
            <button
              className="btn-primary"
              onClick={submitNote}
              disabled={busy || !noteText.trim()}
            >
              Add
            </button>
          </div>
        </Card>

        {/* ---- outbox ---- */}
        <Card title={`Notification outbox (${claim.notifications.length})`}>
          <ul className="timeline">
            {[...claim.notifications].reverse().map((n) => (
              <li key={n.notification_id}>
                <div className="tl-title">
                  {n.template} →{" "}
                  {n.recipient === "OPS_LEAD"
                    ? "ops lead"
                    : n.recipient === "CUSTOMER"
                    ? "customer"
                    : n.recipient}
                </div>
                <div className="tl-reason">{n.message}</div>
                <div className="tl-time">{friendlyDateTime(n.created_at)}</div>
              </li>
            ))}
          </ul>
        </Card>

        {/* ---- audit ---- */}
        <Card title="Audit history" className="card-audit">
          <ul className="timeline">
            {[...claim.audit].reverse().map((a) => (
              <li key={a.entry_id}>
                <div className="tl-title">
                  {a.action === "STATUS_CHANGED" && a.details?.to
                    ? `${statusInfo(a.details.from).label} → ${statusInfo(a.details.to).label}`
                    : a.action === "AMOUNT_CHANGED" && a.details
                    ? `Payout ${money(a.details.from)} → ${money(a.details.to)}`
                    : AUDIT_LABELS[a.action] || a.action}
                </div>
                {a.action === "AMOUNT_CHANGED" && a.details?.reason && (
                  <div className="tl-reason">Reason: {a.details.reason}</div>
                )}
                <div className="tl-time">
                  {friendlyDateTime(a.at)} ·{" "}
                  {a.actor === "customer"
                    ? "customer"
                    : a.actor === "sla_job"
                    ? "SLA job"
                    : a.actor}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </section>
  );
}

function Card({ title, children, className = "" }) {
  return (
    <div className={`card ${className}`}>
      <h2 className="card-title">{title}</h2>
      {children}
    </div>
  );
}

function Row({ k, v, strong }) {
  return (
    <div className="kv">
      <span className="k">{k}</span>
      <span className={`v ${strong ? "v-strong" : ""}`}>{v ?? "—"}</span>
    </div>
  );
}
