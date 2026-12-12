// Thin API client for the ClaimDesk backend (http://localhost:8000 via the
// Vite proxy). Only real data — no fakes, no hard-coded amounts.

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
      "We couldn't reach ClaimDesk. Check your internet connection and that the service is running, then try again.",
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
    throw new ApiError(
      data.detail || "Something went wrong on our side. Please try again.",
      res.status
    );
  }
  return data;
}

const json = (path, method, body) =>
  request(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

export const findPolicy = (policyNo, regNo) =>
  request(
    `/api/policies/${encodeURIComponent(policyNo)}?reg_no=${encodeURIComponent(regNo)}`
  );

export const listGarages = () => request("/api/garages");

export const listClaims = (policyNo) =>
  request(`/api/claims?policy_no=${encodeURIComponent(policyNo)}`);

export const getClaim = (claimId) =>
  request(`/api/claims/${encodeURIComponent(claimId)}`);

export const fileClaim = (claim) => json("/api/claims", "POST", claim);

export async function uploadPhoto(claimId, file) {
  const form = new FormData();
  form.append("file", file, file.name);
  return request(`/api/claims/${encodeURIComponent(claimId)}/photos`, {
    method: "POST",
    body: form,
  });
}

// Server timestamps are local IST with no timezone suffix (API contract).
export function nowLocalIso() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(
    d.getHours()
  )}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function makeClaimId() {
  return (
    "CL-" +
    Date.now().toString(36).toUpperCase() +
    Math.random().toString(36).slice(2, 5).toUpperCase()
  );
}
