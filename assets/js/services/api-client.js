import { API_BASE_URL } from "./api-config.js";
import { session } from "./session.js";

export class ApiError extends Error {
  constructor(message, status = 0, fields = null) { super(message); this.name = "ApiError"; this.status = status; this.fields = fields; }
}

/** Abstract client: subclasses supply the transport (_send). */
export class ApiClient {
  constructor() { if (new.target === ApiClient) throw new TypeError("ApiClient is abstract"); }
  async _send(method, path, body) { throw new Error("Subclass must implement _send()"); }
  get(path, params) {
    const qs = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== "")).toString();
    return this._send("GET", qs ? `${path}?${qs}` : path);
  }
  post(path, body = {}) { return this._send("POST", path, body); }
  put(path, body = {}) { return this._send("PUT", path, body); }
  patch(path, body = {}) { return this._send("PATCH", path, body); }
  del(path) { return this._send("DELETE", path); }
}

export class HttpApiClient extends ApiClient {
  #base;
  constructor(baseUrl) { super(); this.#base = baseUrl.replace(/\/$/, ""); }
  async _send(method, path, body) {
    const token = session.token();
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    let res;
    try {
      res = await fetch(`${this.#base}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      throw new ApiError("We couldn’t reach HomeBite. Check your connection and try again.");
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && token) { session.clear(); session.redirectToLogin(); }
    if (!res.ok) throw new ApiError(data.error || `Something went wrong (${res.status}).`, res.status, data.fields || null);
    return data;
  }
}

export const api = new HttpApiClient(API_BASE_URL);
