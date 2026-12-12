import { useEffect, useState } from "react";
import {
  findPolicy,
  listClaims,
  getClaim,
  uploadPhoto,
} from "./api.js";
import {
  AUDIT_LABELS,
  DOC_LABELS,
  REQUIRED_DOCS,
  statusInfo,
  friendlyDate,
  friendlyDateTime,
  partTypeLabel,
  money,
} from "./labels.js";
import { ErrorBox, Spinner, StatusPill } from "./ui.jsx";

// ---------- Track a claim: find the policy, then list its claims ----------

export function TrackLookup({ onBack, onOpen }) {
  const [policyNo, setPolicyNo] = useState(
    localStorage.getItem("cd_policy_no") || ""
  );
  const [regNo, setRegNo] = useState(localStorage.getItem("cd_reg_no") || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [claims, setClaims] = useState(null);
  const [policy, setPolicy] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (!policyNo.trim() || !regNo.trim()) {
      setError("Enter both your policy number and your car's registration number.");
      return;
    }
    setLoading(true);
    setError(null);
    setClaims(null);
    try {
      const p = await findPolicy(policyNo.trim(), regNo.trim());
      setPolicy(p);
      localStorage.setItem("cd_policy_no", policyNo.trim());
      localStorage.setItem("cd_reg_no", regNo.trim());
      const res = await listClaims(policyNo.trim());
      setClaims(res.claims);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1 className="page-title">Track a claim</h1>
      <form onSubmit={submit} className="card">
        <p className="card-sub">
          Same two details as when you filed — your policy number and your
          car's registration.
        </p>
        <div className="field">
          <label htmlFor="t-policy-no">Policy number</label>
          <input
            id="t-policy-no"
            className="input"
            placeholder="e.g. MP-1001"
            value={policyNo}
            onChange={(e) => setPolicyNo(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label htmlFor="t-reg-no">Car registration number</label>
          <input
            id="t-reg-no"
            className="input"
            placeholder="e.g. KA-01-AB-1234"
            value={regNo}
            onChange={(e) => setRegNo(e.target.value)}
            autoComplete="off"
          />
        </div>
        {error && <ErrorBox message={error} />}
        <button className="btn btn-primary" type="submit" disabled={loading}>
          {loading ? "Looking…" : "Show my claims"}
        </button>
      </form>

      {claims && (
        <>
          <h2 className="section-title">
            {policy ? `Claims on ${policy.holder_first_name}'s ${policy.vehicle.make_model}` : "Claims"}
          </h2>
          {claims.length === 0 && (
            <div className="empty card">
              <strong>No claims on this policy yet.</strong>
              <p className="muted">
                When you file one, it'll show up here with live status.
              </p>
              <button className="btn btn-secondary" onClick={onBack}>
                Back to start
              </button>
            </div>
          )}
          {claims.map((c) => (
            <button
              key={c.claim_id}
              className="claim-row card"
              onClick={() => onOpen(c.claim_id)}
            >
              <div className="row-between">
                <strong>{c.claim_id}</strong>
                <StatusPill status={c.status} />
              </div>
              <div className="muted">
                {friendlyDate(c.incident_date)} · {c.description || "No description"}
              </div>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

// ---------- One claim: status, what's needed, photos, timeline ----------

export function ClaimView({ claimId, justFiled, failedFiles, onRetryDone, onBack }) {
  const [claim, setClaim] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState(null);
  const [copied, setCopied] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    getClaim(claimId)
      .then(setClaim)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, [claimId]);

  const addPhotos = async (files) => {
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      for (const f of files) await uploadPhoto(claimId, f);
      if (onRetryDone) onRetryDone();
      load();
    } catch (e) {
      setPhotoError(e.message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const copyId = () => {
    navigator.clipboard
      .writeText(claimId)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  };

  const info = claim ? statusInfo(claim.status) : null;
  const required = claim ? REQUIRED_DOCS[claim.claim_type] || [] : [];
  const missing = claim
    ? required.filter((d) => !claim.documents_submitted.includes(d))
    : [];
  const nextStepText = claim ? nextSteps(claim.status) : "";
  const customerMsgs = claim
    ? claim.notifications.filter(
        (n) => n.recipient === "CUSTOMER" && n.template !== "ACK"
      )
    : [];
  const latestMsg = customerMsgs[customerMsgs.length - 1] || null;

  return (
    <div>
      {justFiled && claim && (
        <div className="banner banner-green">
          <div className="banner-title">✓ Filed — we've got your claim</div>
          <div>Save your claim number:</div>
          <div className="claim-id-big">
            {claim.claim_id}
            <button className="btn-ghost" onClick={copyId}>
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
          <p className="small nomargin">
            Keep this number handy — quote it any time you contact us.
          </p>
        </div>
      )}

      {loading && <Spinner label="Fetching your claim…" />}
      {error && (
        <>
          <ErrorBox message={error} onRetry={load} />
          <button className="btn-ghost" onClick={onBack}>
            ← Back
          </button>
        </>
      )}

      {claim && info && (
        <>
          <section className="card">
            <div className="row-between">
              <span className="muted small">Claim {claim.claim_id}</span>
              <StatusPill status={claim.status} />
            </div>
            <p className="meaning">{info.meaning || info.label}</p>
            <div className="kv">
              <span className="k">Car</span>
              <span className="v">
                {claim.policy.vehicle.make_model} · {claim.policy.vehicle.reg_no}
              </span>
            </div>
            <div className="kv">
              <span className="k">Incident date</span>
              <span className="v">{friendlyDate(claim.incident_date)}</span>
            </div>
            {claim.description && (
              <div className="kv">
                <span className="k">What happened</span>
                <span className="v v-left">{claim.description}</span>
              </div>
            )}
            <div className="kv">
              <span className="k">Garage</span>
              <span className="v">
                {claim.garage.name}, {claim.garage.city}
                {claim.garage.network ? " · cashless" : " · pay & claim back"}
              </span>
            </div>
            {claim.approved_amount_inr !== null && claim.approved_amount_inr !== undefined && (
              <div className="kv">
                <span className="k">Approved amount</span>
                <span className="v green-ink">{money(claim.approved_amount_inr)}</span>
              </div>
            )}
            {claim.estimate_total_inr > 0 && (
              <div className="kv">
                <span className="k">Garage estimate</span>
                <span className="v">{money(claim.estimate_total_inr)}</span>
              </div>
            )}
          </section>

          {latestMsg && (
            <section className={`card msg-card msg-${msgTone(latestMsg.template)}`}>
              <h2 className="card-title small-title">
                {msgTitle(latestMsg.template)}
              </h2>
              <p className="nomargin">{latestMsg.message}</p>
              <div className="muted small">Sent {friendlyDateTime(latestMsg.created_at)}</div>
            </section>
          )}

          {failedFiles && failedFiles.length > 0 && (
            <div className="banner banner-amber">
              <div className="banner-title">
                {failedFiles.length} photo{failedFiles.length > 1 ? "s" : ""} didn't
                upload
              </div>
              <div className="small">
                The claim is filed — only the photos failed. Try again below.
              </div>
              <button
                className="btn btn-secondary slim"
                onClick={() => addPhotos(failedFiles)}
                disabled={photoBusy}
              >
                {photoBusy ? "Uploading…" : "Retry photo upload"}
              </button>
            </div>
          )}

          {missing.length > 0 ? (
            <section className="card card-amber">
              <h2 className="card-title small-title">What we need from you</h2>
              <ul className="missing-list">
                {missing.map((d) => (
                  <li key={d}>
                    <strong>{DOC_LABELS[d] || d}</strong>
                  </li>
                ))}
              </ul>
              <p className="muted small">
                Send these when you can — we'll keep this claim open and remind
                you. Nothing else is needed right now.
              </p>
            </section>
          ) : (
            <div className="banner banner-green small-banner">
              ✓ You're all caught up — we have everything we need from you.
            </div>
          )}

          {claim.documents_submitted.length > 0 && (
            <section className="card">
              <h2 className="card-title small-title">What you've sent us</h2>
              <div className="docchips">
                {claim.documents_submitted.map((d) => (
                  <span key={d} className="docchip">
                    {DOC_LABELS[d] || d}
                  </span>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <h2 className="card-title small-title">Photos of the damage</h2>
            {claim.photos.length === 0 && (
              <p className="muted small nomargin">
                No photos yet. A few clear shots of the damage speed things up.
              </p>
            )}
            {claim.photos.length > 0 && (
              <div className="thumbs">
                {claim.photos.map((p) => (
                  <a key={p.photo_id} className="thumb" href={p.url} target="_blank" rel="noreferrer">
                    <img src={p.url} alt={p.filename} />
                  </a>
                ))}
              </div>
            )}
            <label className="upload-box slim">
              <input
                type="file"
                accept="image/*"
                multiple
                hidden
                disabled={photoBusy}
                onChange={(e) => {
                  if (e.target.files.length) addPhotos([...e.target.files]);
                  e.target.value = "";
                }}
              />
              {photoBusy ? "Uploading…" : "+ Add photos"}
            </label>
            {photoError && <ErrorBox message={photoError} />}
          </section>

          {claim.estimate.length > 0 && (
            <section className="card">
              <h2 className="card-title small-title">Repair estimate</h2>
              {claim.estimate.map((l) => (
                <div className="kv" key={l.line_no}>
                  <span className="k">
                    {l.item}
                    <span className="muted small"> · {partTypeLabel(l.part_type)}</span>
                  </span>
                  <span className="v">{money(l.amount_inr)}</span>
                </div>
              ))}
              <div className="kv">
                <span className="k">Total</span>
                <span className="v">{money(claim.estimate_total_inr)}</span>
              </div>
            </section>
          )}

          <section className="card">
            <h2 className="card-title small-title">What happens next</h2>
            <p className="small">{nextStepText}</p>
            {justFiled && (
              <ol className="steps-list">
                <li>Our claims team reviews your claim — usually a day or two.</li>
                <li>We'll call if we need anything else. No chasing needed.</li>
                <li>
                  Once approved, a cashless garage bills us directly. Anywhere
                  else, keep the bill and we'll pay you back.
                </li>
              </ol>
            )}
            <button className="btn-ghost" onClick={load} disabled={loading}>
              Refresh status
            </button>
          </section>

          <section className="card">
            <h2 className="card-title small-title">Claim history</h2>
            <ul className="timeline">
              {claim.audit.map((a) => (
                <li key={a.entry_id}>
                  <div className="tl-title">{auditText(a)}</div>
                  <div className="tl-time">
                    {friendlyDateTime(a.at)} · {actorName(a.actor)}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <button className="btn-ghost" onClick={onBack}>
            ← Back to start
          </button>
        </>
      )}
    </div>
  );
}

function auditText(a) {
  if (a.action === "STATUS_CHANGED" && a.details && a.details.to) {
    return `Status updated to "${statusInfo(a.details.to).label}"`;
  }
  return AUDIT_LABELS[a.action] || a.action;
}

function actorName(actor) {
  if (actor === "customer") return "you";
  if (actor === "seed_import" || actor === "system" || actor === "rules_engine"
      || actor === "sla_job") {
    return "ClaimDesk";
  }
  if (actor === "officer" || actor === "ops_officer") return "our claims team";
  return actor;
}

function msgTone(template) {
  if (template === "APPROVED") return "green";
  if (template === "REJECTED") return "red";
  return "amber";
}

function msgTitle(template) {
  switch (template) {
    case "APPROVED":
      return "Our decision";
    case "REJECTED":
      return "Our decision";
    case "AUTO_CLOSED":
      return "Claim closed";
    default:
      return "Message from our claims team";
  }
}

function nextSteps(status) {
  switch (status) {
    case "DOCS_PENDING":
      return "Send us the missing items above — that's the only thing in the way. If we don't hear from you, we'll send you a reminder.";
    case "MANUAL_REVIEW":
    case "SENIOR_REVIEW":
    case "REJECT_RECOMMENDED":
      return "Nothing needed from you right now. A claims expert has it — we'll call if we need anything.";
    case "FAST_TRACK_APPROVED":
    case "APPROVED":
      return "This claim is approved. The garage can start work; we'll handle the money side.";
    case "SETTLED":
      return "All done — this claim is settled and closed.";
    case "REJECTED":
      return "Our team will call you to explain the decision and talk through your options.";
    case "CUSTOMER_CONFIRMATION_PENDING":
      return "We're waiting for your go-ahead before we take this claim further. Our team will walk you through it.";
    case "AUTO_CLOSED":
      return "We closed this claim because we didn't receive the documents. Call us and we can reopen it.";
    default:
      return "We'll keep you posted right here.";
  }
}
