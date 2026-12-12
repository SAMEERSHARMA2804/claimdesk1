// Thin API client for the ClaimDesk backend (http://localhost:8000 via the
// Vite proxy). Real data only — no fakes.

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(path, options);
  } catch (e) {
    throw new ApiError(
      "Can't reach the ClaimDesk API. Check that the backend is running on port 8000.",
      0
    );
  }
  let data = {};
  try {
    const text = await res.text();
    data = text ? JSON.parse(text) : {};
  } catch (e) {
    /* non-JSON body */
  }
  if (!res.ok) {
    throw new ApiError(data.detail || "Something went wrong. Please retry.", res.status);
  }
  return data;
}

const json = (path, method, body) =>
  request(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

export const listClaims = () => request("/api/claims");

export const getClaim = (claimId) =>
  request(`/api/claims/${encodeURIComponent(claimId)}`);

export const updateStatus = (claimId, status, note) =>
  json(`/api/claims/${encodeURIComponent(claimId)}/status`, "PATCH", {
    status,
    note: note || null,
    actor: "ops_officer",
  });

export const getNotes = (claimId) =>
  request(`/api/claims/${encodeURIComponent(claimId)}/notes`);

export const updateAmount = (claimId, amountInr, reason) =>
  json(`/api/claims/${encodeURIComponent(claimId)}/amount`, "PATCH", {
    amount_inr: amountInr,
    reason,
    actor: "ops_officer",
  });

export const addNote = (claimId, note) =>
  json(`/api/claims/${encodeURIComponent(claimId)}/notes`, "POST", {
    note,
    author: "ops_officer",
  });
