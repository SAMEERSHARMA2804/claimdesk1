import { statusInfo } from "./labels.js";

export function Spinner({ label }) {
  return (
    <div className="spinner-row">
      <span className="spinner" aria-hidden="true" />
      <span>{label || "Loading…"}</span>
    </div>
  );
}

export function ErrorBox({ message, onRetry }) {
  return (
    <div className="error-box" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button className="btn-ghost" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function StatusPill({ status }) {
  const info = statusInfo(status);
  return <span className={`pill pill-${info.tone}`}>{info.label}</span>;
}

export function StepBar({ current, total }) {
  return (
    <div className="stepbar">
      <div className="stepbar-track">
        <div
          className="stepbar-fill"
          style={{ width: `${((current + 1) / total) * 100}%` }}
        />
      </div>
      <span className="stepbar-label">
        Step {current + 1} of {total}
      </span>
    </div>
  );
}
