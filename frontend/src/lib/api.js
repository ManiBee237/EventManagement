// src/lib/api.js

const RAW = (import.meta.env.VITE_API_URL) || "";
export const API_URL = (RAW || "").replace(/\/$/, ""); // strip trailing slash

const DEFAULT_TIMEOUT_MS = 15000;

function joinURL(base, path) {
  if (!base) return path;
  if (!path) return base;
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}

function toQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "") return;
    qs.append(k, String(v));
  });
  const s = qs.toString();
  return s ? `?${s}` : "";
}

async function request(path, {
  method = "GET",
  headers = {},
  body,
  timeout = DEFAULT_TIMEOUT_MS,
  signal,
  credentials
} = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const mergedSignal = signal
    ? AbortSignal.any([signal, controller.signal])
    : controller.signal;

  try {
    const res = await fetch(joinURL(API_URL, path), {
      method,
      headers,
      body,
      signal: mergedSignal,
      credentials: credentials || "same-origin",
    });

    const contentType = res.headers.get("content-type") || "";
    let data = null;

    if (contentType.includes("application/json")) {
      data = await res.json().catch(() => null);
    } else {
      data = await res.text().catch(() => "");
    }

    if (!res.ok) {
      const message =
        (data && (data.message || data.error || data.detail)) ||
        (typeof data === "string" ? data : `HTTP ${res.status}`);
      const err = new Error(message);
      err.status = res.status;
      err.data = data;
      throw err;
    }

    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function getJSON(path, params, opts = {}) {
  const qs = toQuery(params);
  return request(`${path}${qs}`, {
    method: "GET",
    headers: { Accept: "application/json", ...(opts.headers || {}) },
    ...opts,
  });
}

export async function postJSON(path, payload, opts = {}) {
  return request(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(opts.headers || {}),
    },
    body: JSON.stringify(payload ?? {}),
    ...opts,
  });
}

export async function retry(fn, { retries = 2, delayMs = 400 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (i < retries) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}
