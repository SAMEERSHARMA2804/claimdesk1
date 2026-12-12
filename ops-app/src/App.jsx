import { useCallback, useEffect, useState } from "react";
import Queue from "./Queue.jsx";
import Detail from "./Detail.jsx";
import { listClaims } from "./api.js";
import { NEEDS_ACTION, WAITING_CUSTOMER } from "./labels.js";

export default function App() {
  const [claims, setClaims] = useState(null);
  const [queueError, setQueueError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => {
    setRefreshing(true);
    setQueueError(null);
    listClaims()
      .then((res) => setClaims(res.claims))
      .catch((e) => setQueueError(e.message))
      .finally(() => setRefreshing(false));
  }, []);

  useEffect(load, [load]);

  const needsAction = (claims || []).filter((c) => NEEDS_ACTION.has(c.status)).length;
  const waiting = (claims || []).filter((c) => WAITING_CUSTOMER.has(c.status)).length;

  return (
    <div className="ops">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            Claim<span>Desk</span> <em className="brand-ops">Ops</em>
          </div>
          <div className="topstats">
            <span className="tstat">
              <strong>{claims ? claims.length : "…"}</strong> total
            </span>
            <span className="tstat tstat-amber">
              <strong>{claims ? needsAction : "…"}</strong> need action
            </span>
            <span className="tstat tstat-blue">
              <strong>{claims ? waiting : "…"}</strong> waiting on customer
            </span>
          </div>
          <button
            className="btn-ghost"
            onClick={load}
            disabled={refreshing}
            title="Reload the queue"
          >
            {refreshing ? "Refreshing…" : "↻ Refresh"}
          </button>
        </div>
      </header>

      <div className="workspace">
        <Queue
          claims={claims}
          error={queueError}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onRetry={load}
        />
        {selectedId ? (
          <Detail
            claimId={selectedId}
            onChanged={load}
            onBack={() => setSelectedId(null)}
          />
        ) : (
          <div className="detail-empty">
            <div className="detail-empty-inner">
              <strong>No claim selected</strong>
              <p>
                Pick a claim from the queue to see the policy, documents, photos
                and estimate — and to work it.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
