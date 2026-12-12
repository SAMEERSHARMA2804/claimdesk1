import { useMemo, useState } from "react";
import {
  NEEDS_ACTION,
  WAITING_CUSTOMER,
  STATUSES,
  TYPE_LABELS,
  daysInStatus,
  overdueInfo,
  money,
  statusInfo,
} from "./labels.js";
import { ErrorBox, Spinner } from "./ui.jsx";

const BUCKETS = [
  { value: "all", label: "All" },
  { value: "needs_action", label: "Needs action" },
  { value: "waiting_customer", label: "Waiting on customer" },
  { value: "decided", label: "Decided" },
];

const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first (reported date)" },
  { value: "overdue", label: "Overdue / SLA first" },
  { value: "aging", label: "Longest in current status" },
  { value: "amount", label: "Highest value first" },
];

export default function Queue({ claims, error, selectedId, onSelect, onRetry }) {
  const [search, setSearch] = useState("");
  const [bucket, setBucket] = useState("all");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("newest");

  const rows = useMemo(() => {
    if (!claims) return null;
    let list = [...claims];
    if (bucket === "needs_action") list = list.filter((c) => NEEDS_ACTION.has(c.status));
    else if (bucket === "waiting_customer")
      list = list.filter((c) => WAITING_CUSTOMER.has(c.status));
    else if (bucket === "decided")
      list = list.filter((c) => !NEEDS_ACTION.has(c.status) && !WAITING_CUSTOMER.has(c.status));
    if (status) list = list.filter((c) => c.status === status);
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((c) =>
        [c.claim_id, c.policy_no, c.holder_first_name, c.city, c.description, c.garage_name]
          .join(" ")
          .toLowerCase()
          .includes(q)
      );
    }
    const byAge = (c) => daysInStatus(c.status_updated_at) ?? 0;
    if (sort === "newest") list.sort((a, b) => b.reported_at.localeCompare(a.reported_at));
    else if (sort === "oldest") list.sort((a, b) => a.reported_at.localeCompare(b.reported_at));
    else if (sort === "overdue")
      list.sort((a, b) => {
        const oa = overdueInfo(a).overdue ? 1 : 0;
        const ob = overdueInfo(b).overdue ? 1 : 0;
        if (oa !== ob) return ob - oa;
        return byAge(b) - byAge(a);
      });
    else if (sort === "aging") list.sort((a, b) => byAge(b) - byAge(a));
    else if (sort === "amount")
      list.sort((a, b) => (b.estimated_payable_inr ?? b.estimate_total_inr ?? 0)
                        - (a.estimated_payable_inr ?? a.estimate_total_inr ?? 0));
    return list;
  }, [claims, search, bucket, status, sort]);

  return (
    <aside className="queue">
      <div className="queue-controls">
        <input
          className="search"
          type="search"
          placeholder="Search claim, policy, holder, city…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search claims"
        />
        <div className="chips" role="tablist" aria-label="Queue filters">
          {BUCKETS.map((b) => (
            <button
              key={b.value}
              className={`chip ${bucket === b.value ? "chip-on" : ""}`}
              onClick={() => setBucket(b.value)}
            >
              {b.label}
            </button>
          ))}
        </div>
        <div className="sortrow">
          <select
            className="select"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="">Any status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusInfo(s).label}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="queue-list">
        {error && <ErrorBox message={error} onRetry={onRetry} />}
        {!error && claims === null && <Spinner label="Loading queue…" />}
        {claims !== null && rows && rows.length === 0 && (
          <div className="queue-empty">
            <strong>No claims match</strong>
            <p>Try clearing the search or filters.</p>
          </div>
        )}
        {rows &&
          rows.map((c) => {
            const age = daysInStatus(c.status_updated_at);
            const info = statusInfo(c.status);
            const od = overdueInfo(c);
            return (
              <button
                key={c.claim_id}
                className={`qrow ${selectedId === c.claim_id ? "qrow-on" : ""}`}
                onClick={() => onSelect(c.claim_id)}
              >
                <div className="qrow-top">
                  <span className={`pill pill-${info.tone}`}>{info.label}</span>
                  {od.overdue && (
                    <span className="pill pill-red" title={od.why}>
                      ⚠ overdue
                    </span>
                  )}
                  <span className="qrow-amount" title="Calculated payout (rules)">
                    {money(c.estimated_payable_inr ?? c.estimate_total_inr)}
                  </span>
                </div>
                <div className="qrow-id">{c.claim_id}</div>
                <div className="qrow-sub">
                  {c.holder_first_name} · {TYPE_LABELS[c.claim_type] || c.claim_type} ·{" "}
                  {c.city}
                </div>
                <div className="qrow-desc">{c.description || "No description"}</div>
                <div className="qrow-meta">
                  <span>reported {c.reported_at.split("T")[0]}</span>
                  {age !== null && (
                    <span className={`age ${age > 5 ? "age-old" : age >= 2 ? "age-warm" : ""}`}>
                      {age}d in status
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        {rows && rows.length > 0 && (
          <div className="queue-count">
            {rows.length} claim{rows.length === 1 ? "" : "s"}
            {rows.length !== (claims || []).length &&
              ` of ${(claims || []).length}`}
          </div>
        )}
      </div>
    </aside>
  );
}
