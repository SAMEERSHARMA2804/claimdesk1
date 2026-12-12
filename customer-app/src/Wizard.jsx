import { useEffect, useState } from "react";
import {
  findPolicy,
  listGarages,
  fileClaim,
  uploadPhoto,
  nowLocalIso,
  makeClaimId,
} from "./api.js";
import {
  CLAIM_TYPES,
  CAUSES,
  DOC_LABELS,
  REQUIRED_DOCS,
  PART_TYPES,
  friendlyDate,
  todayStr,
  money,
} from "./labels.js";
import { ErrorBox, Spinner, StepBar } from "./ui.jsx";

const STEP_TITLES = [
  "Find your policy",
  "What happened",
  "Where's the car",
  "Photos of the damage",
  "What do you have with you",
  "Rough repair cost",
  "Check and send",
];

export default function Wizard({ onFiled, onBack }) {
  const [step, setStep] = useState(0);
  const total = STEP_TITLES.length;

  // Step 0: policy lookup (policy number + registration, both required)
  const [policyNo, setPolicyNo] = useState(
    localStorage.getItem("cd_policy_no") || ""
  );
  const [regNo, setRegNo] = useState(localStorage.getItem("cd_reg_no") || "");
  const [policy, setPolicy] = useState(null);
  const [policyError, setPolicyError] = useState(null);
  const [policyLoading, setPolicyLoading] = useState(false);

  // Step 1: what happened
  const [claimType, setClaimType] = useState("");
  const [incidentDate, setIncidentDate] = useState(todayStr());
  const [description, setDescription] = useState("");
  const [cause, setCause] = useState("collision");
  const [hadLicence, setHadLicence] = useState(true);
  const [noAlcohol, setNoAlcohol] = useState(true);
  const [notCommercial, setNotCommercial] = useState(true);
  const [incidentError, setIncidentError] = useState(null);

  // Step 2: garage
  const [garages, setGarages] = useState(null);
  const [garagesError, setGaragesError] = useState(null);
  const [garageId, setGarageId] = useState("");

  // Step 3: photos
  const [photos, setPhotos] = useState([]); // {id, file, preview}

  // Step 4: documents
  const [docs, setDocs] = useState(new Set());

  // Step 5: estimate lines
  const [lines, setLines] = useState([{ item: "", part_type: "", amount: "" }]);

  // Submit
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const isTheft = claimType === "theft";
  const requiredDocs = REQUIRED_DOCS[claimType] || [];

  useEffect(() => {
    if (step === 2 && policy && garages === null && !garagesError) {
      listGarages()
        .then((res) => {
          setGarages(res.garages);
          const inCity = res.garages.filter((g) => g.city === policy.city);
          const preferred =
            inCity.find((g) => g.network) || inCity[0] || res.garages[0];
          setGarageId(preferred.garage_id);
        })
        .catch((e) => setGaragesError(e.message));
    }
  }, [step, policy, garages, garagesError]);

  function setLine(i, value) {
    setLines(lines.map((l, j) => (j === i ? value : l)));
  }

  function validLines() {
    return lines
      .filter((l) => l.item.trim() && Number(l.amount) > 0)
      .map((l) => ({
        item: l.item.trim(),
        part_type: l.part_type || null,
        amount_inr: Number(l.amount),
      }));
  }

  function addPhotos(files) {
    const added = [...photos];
    for (const f of files) {
      added.push({ id: `${f.name}-${f.size}-${Math.random()}`, file: f, preview: URL.createObjectURL(f) });
    }
    setPhotos(added);
  }

  function removePhoto(id) {
    setPhotos(photos.filter((p) => p.id !== id));
  }

  function toggleDoc(d) {
    const next = new Set(docs);
    if (next.has(d)) next.delete(d);
    else next.add(d);
    setDocs(next);
  }

  async function handlePolicyNext() {
    if (policy) {
      setStep(1);
      return;
    }
    if (!policyNo.trim() || !regNo.trim()) {
      setPolicyError("Enter both your policy number and your car's registration number.");
      return;
    }
    setPolicyLoading(true);
    setPolicyError(null);
    try {
      const p = await findPolicy(policyNo.trim(), regNo.trim());
      setPolicy(p);
      localStorage.setItem("cd_policy_no", policyNo.trim());
      localStorage.setItem("cd_reg_no", regNo.trim());
    } catch (e) {
      setPolicyError(e.message);
    } finally {
      setPolicyLoading(false);
    }
  }

  function next() {
    if (step === 0) return handlePolicyNext();
    if (step === 1) {
      if (!claimType || !incidentDate) {
        setIncidentError("Pick what happened and when — then we can move on.");
        return;
      }
      setIncidentError(null);
    }
    if (step === 2 && !garageId) return;
    setStep(step + 1);
  }

  function back() {
    if (step === 0) onBack();
    else setStep(step - 1);
  }

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const submittedDocs = [
        ...new Set([...docs, ...(photos.length ? ["PHOTOS"] : [])]),
      ];
      const payload = {
        claim_id: makeClaimId(),
        policy_no: policy.policy_no,
        claim_type: claimType,
        incident_date: incidentDate,
        reported_at: nowLocalIso(),
        garage_id: garageId,
        description: description.trim(),
        declarations: {
          driver_had_valid_licence: hadLicence,
          alcohol_involved: !noAlcohol,
          commercial_use: !notCommercial,
          cause,
        },
        documents_submitted: submittedDocs,
        estimate: validLines(),
      };
      const res = await fileClaim(payload);
      const failed = [];
      for (const p of photos) {
        try {
          await uploadPhoto(res.claim_id, p.file);
        } catch (e) {
          failed.push(p.file);
        }
      }
      onFiled(res.claim_id, failed);
    } catch (e) {
      setSubmitError(e.message);
      setSubmitting(false);
    }
  }

  const honestFlags =
    !hadLicence || !noAlcohol || !notCommercial || cause !== "collision";

  const estimateTotal = validLines().reduce((s, l) => s + l.amount_inr, 0);

  return (
    <div>
      <StepBar current={step} total={total} />

      {step === 0 && (
        <section className="card">
          <h2 className="card-title">{STEP_TITLES[0]}</h2>
          <p className="card-sub">
            Your policy number is in the insurance email or PDF. The
            registration number is on your number plate — we check both so
            nobody can file a claim on your car but you.
          </p>
          <div className="field">
            <label htmlFor="policy-no">Policy number</label>
            <input
              id="policy-no"
              className="input"
              placeholder="e.g. MP-1001"
              value={policyNo}
              onChange={(e) => {
                setPolicyNo(e.target.value);
                setPolicy(null);
              }}
              autoComplete="off"
            />
          </div>
          <div className="field">
            <label htmlFor="reg-no">Car registration number</label>
            <input
              id="reg-no"
              className="input"
              placeholder="e.g. KA-01-AB-1234"
              value={regNo}
              onChange={(e) => {
                setRegNo(e.target.value);
                setPolicy(null);
              }}
              autoComplete="off"
            />
          </div>
          {policyLoading && <Spinner label="Looking up your policy…" />}
          {policyError && <ErrorBox message={policyError} />}
          {policy && !policyLoading && (
            <div className="found-card">
              <strong>Found it</strong>
              <div>
                {policy.holder_first_name}'s {policy.vehicle.make_model} ·{" "}
                {policy.vehicle.reg_no}
              </div>
              <div className="muted small">
                Covered from {friendlyDate(policy.start_date)} to{" "}
                {friendlyDate(policy.end_date)}
              </div>
            </div>
          )}
        </section>
      )}

      {step === 1 && (
        <>
          <section className="card">
            <h2 className="card-title">{STEP_TITLES[1]}</h2>
            <p className="card-sub">Pick the closest one. We'll take it from there.</p>
            <div className="chips">
              {CLAIM_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  className={`chip-option ${claimType === t.value ? "selected" : ""}`}
                  onClick={() => setClaimType(t.value)}
                >
                  <strong>{t.label}</strong>
                  <div className="chip-sub">{t.sub}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="field">
              <label htmlFor="incident-date">When did it happen?</label>
              <input
                id="incident-date"
                className="input"
                type="date"
                max={todayStr()}
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="description">Tell us what happened</label>
              <p className="hint">
                In your own words — like you'd tell a friend. No jargon needed.
              </p>
              <textarea
                id="description"
                className="textarea"
                rows="3"
                placeholder="e.g. Reversed into a pole at the mall. Rear bumper cracked."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </section>

          <section className="card">
            <h2 className="card-title small-title">One honest check</h2>
            <p className="card-sub">
              These three questions change what your policy pays. Answer them
              truthfully — it protects your claim.
            </p>
            <label className="check-row">
              <input
                type="checkbox"
                checked={hadLicence}
                onChange={(e) => setHadLicence(e.target.checked)}
              />
              <span>
                <strong>The person driving had a valid driving licence</strong>
              </span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={noAlcohol}
                onChange={(e) => setNoAlcohol(e.target.checked)}
              />
              <span>
                <strong>No alcohol or drugs were involved</strong>
              </span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={notCommercial}
                onChange={(e) => setNotCommercial(e.target.checked)}
              />
              <span>
                <strong>The car wasn't being used for business</strong>
                <div className="muted small">Like a taxi or a delivery vehicle</div>
              </span>
            </label>
            <div className="field">
              <label htmlFor="cause">What caused the damage?</label>
              <select
                id="cause"
                className="select"
                value={cause}
                onChange={(e) => setCause(e.target.value)}
              >
                {CAUSES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            {honestFlags && (
              <div className="banner banner-amber">
                Thanks for being upfront. We'll still file this, but a fair
                warning: claims without a valid licence, or involving alcohol,
                business use, or plain wear-and-tear usually can't be paid. A
                person — not a computer — will look at yours.
              </div>
            )}
            {incidentError && <ErrorBox message={incidentError} />}
          </section>
        </>
      )}

      {step === 2 && (
        <section className="card">
          <h2 className="card-title">{STEP_TITLES[2]}</h2>
          <p className="card-sub">
            Where will the car get repaired? Cashless garages bill us directly —
            you pay nothing there. Anywhere else, you pay first and we pay you
            back.
          </p>
          {garagesError && (
            <ErrorBox
              message={garagesError}
              onRetry={() => {
                setGarages(null);
                setGaragesError(null);
              }}
            />
          )}
          {garages === null && !garagesError && <Spinner label="Loading garages…" />}
          {garages && (
            <div className="chips">
              {[...garages]
                .sort((a, b) => {
                  const inA = a.city === policy.city ? 0 : 1;
                  const inB = b.city === policy.city ? 0 : 1;
                  return inA - inB || b.network - a.network;
                })
                .map((g) => (
                  <label
                    key={g.garage_id}
                    className={`chip-option ${garageId === g.garage_id ? "selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="garage"
                      checked={garageId === g.garage_id}
                      onChange={() => setGarageId(g.garage_id)}
                    />
                    <div className="garage-row">
                      <div>
                        <strong>{g.name}</strong>
                        <div className="chip-sub">
                          {g.city}
                          {g.city === policy.city ? " · near you" : ""}
                        </div>
                      </div>
                      <span className={`pill ${g.network ? "pill-green" : "pill-gray"}`}>
                        {g.network ? "Cashless" : "Pay, claim back"}
                      </span>
                    </div>
                  </label>
                ))}
            </div>
          )}
        </section>
      )}

      {step === 3 && (
        <section className="card">
          <h2 className="card-title">{STEP_TITLES[3]}</h2>
          <p className="card-sub">
            A few clear photos help us decide faster — front, back and the
            damaged part. Photos today usually mean fewer questions tomorrow.
          </p>
          <label className="upload-box">
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files.length) addPhotos([...e.target.files]);
                e.target.value = "";
              }}
            />
            <strong>+ Add photos</strong>
            <span className="muted small">JPG, PNG or similar · up to 10 MB each</span>
          </label>
          {photos.length > 0 && (
            <div className="thumbs">
              {photos.map((p) => (
                <div key={p.id} className="thumb">
                  <img src={p.preview} alt="Damage" />
                  <button
                    type="button"
                    onClick={() => removePhoto(p.id)}
                    aria-label="Remove photo"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {photos.length === 0 && (
            <p className="muted small">
              No photos right now? You can continue and add them later from the
              claim page — we'll remind you.
            </p>
          )}
        </section>
      )}

      {step === 4 && (
        <section className="card">
          <h2 className="card-title">{STEP_TITLES[4]}</h2>
          <p className="card-sub">
            For a {claimTypeLabel(claimType)}, we usually need the papers below.
            Tick what you have — skip the rest, you can send them later.
          </p>
          {requiredDocs.map((d) => {
            const auto = d === "PHOTOS" && photos.length > 0;
            const checked = auto || docs.has(d);
            return (
              <label key={d} className={`check-row ${auto ? "disabled" : ""}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={auto}
                  onChange={() => !auto && toggleDoc(d)}
                />
                <span>
                  <strong>{DOC_LABELS[d] || d}</strong>
                  <div className="muted small">
                    {auto
                      ? `You've added ${photos.length} photo${photos.length > 1 ? "s" : ""} — done`
                      : "Tick it if you have it with you now"}
                  </div>
                </span>
              </label>
            );
          })}
        </section>
      )}

      {step === 5 && (
        <section className="card">
          <h2 className="card-title">{STEP_TITLES[5]}</h2>
          {isTheft ? (
            <>
              <p className="card-sub">
                For a stolen car we don't need a repair bill — our team works
                out the car's value from your policy and the police papers.
              </p>
              <div className="banner banner-amber">
                Nothing to enter on this page. Just continue.
              </div>
            </>
          ) : (
            <>
              <p className="card-sub">
                If the garage has given you a bill or a guess, type it in. No
                estimate yet? Leave it empty — you can file now and the garage
                can send it later.
              </p>
              {lines.map((l, i) => (
                <div className="est-line" key={i}>
                  <div className="est-top">
                    <input
                      className="input"
                      placeholder="What's being fixed? e.g. Rear bumper"
                      value={l.item}
                      onChange={(e) => setLine(i, { ...l, item: e.target.value })}
                    />
                    <input
                      className="input est-amount"
                      type="number"
                      min="0"
                      step="100"
                      placeholder="₹"
                      value={l.amount}
                      onChange={(e) => setLine(i, { ...l, amount: e.target.value })}
                    />
                  </div>
                  <div className="est-bottom">
                    <select
                      className="select"
                      value={l.part_type}
                      onChange={(e) => setLine(i, { ...l, part_type: e.target.value })}
                    >
                      {PART_TYPES.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setLines(lines.filter((_, j) => j !== i))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setLines([...lines, { item: "", part_type: "", amount: "" }])}
              >
                + Add another line
              </button>
              {estimateTotal > 0 && (
                <div className="est-total">
                  Garage total: <strong>{money(estimateTotal)}</strong>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {step === 6 && (
        <>
          <section className="card">
            <h2 className="card-title">{STEP_TITLES[6]}</h2>
            <p className="card-sub">One last look before we send it.</p>
            <div className="kv">
              <span className="k">Policy</span>
              <span className="v">
                {policy.policy_no} · {policy.vehicle.reg_no}
              </span>
            </div>
            <div className="kv">
              <span className="k">What happened</span>
              <span className="v">{claimTypeLabel(claimType)}</span>
            </div>
            <div className="kv">
              <span className="k">When</span>
              <span className="v">{friendlyDate(incidentDate)}</span>
            </div>
            <div className="kv">
              <span className="k">Garage</span>
              <span className="v">{garageName(garages, garageId)}</span>
            </div>
            <div className="kv">
              <span className="k">Photos</span>
              <span className="v">{photos.length}</span>
            </div>
            <div className="kv">
              <span className="k">Papers with you</span>
              <span className="v">
                {[...new Set([...docs, ...(photos.length ? ["PHOTOS"] : [])])]
                  .map((d) => DOC_LABELS[d] || d)
                  .join(", ") || "None yet"}
              </span>
            </div>
            <div className="kv">
              <span className="k">Repair estimate</span>
              <span className="v">
                {isTheft || estimateTotal === 0 ? "—" : money(estimateTotal)}
              </span>
            </div>
            <div className="edit-links">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <button key={i} type="button" className="btn-ghost" onClick={() => setStep(i)}>
                  Change {STEP_TITLES[i].toLowerCase()}
                </button>
              ))}
            </div>
          </section>

          {honestFlags && (
            <div className="banner banner-amber">
              You told us something that often means a claim can't be paid (no
              licence, alcohol, business use, or wear-and-tear). We're filing it
              anyway — a human will review it first, and nobody will message you
              about a rejection without a person checking it.
            </div>
          )}
          {submitError && <ErrorBox message={submitError} onRetry={submit} />}
          <button
            className="btn btn-primary btn-big"
            onClick={submit}
            disabled={submitting}
          >
            {submitting ? "Sending…" : "File my claim"}
          </button>
          {submitting && photos.length > 0 && (
            <p className="muted small center">Uploading your photos too…</p>
          )}
        </>
      )}

      <div className="wizard-nav">
        <button className="btn-ghost" onClick={back}>
          {step === 0 ? "Cancel" : "Back"}
        </button>
        {step < 6 && (
          <button className="btn btn-primary" onClick={next}>
            {step === 0 && !policy ? "Find my policy" : "Continue"}
          </button>
        )}
      </div>
    </div>
  );
}

function claimTypeLabel(v) {
  const t = CLAIM_TYPES.find((x) => x.value === v);
  return t ? t.label.toLowerCase() : v || "—";
}

function garageName(garages, id) {
  const g = (garages || []).find((x) => x.garage_id === id);
  return g ? `${g.name}, ${g.city}` : id;
}
