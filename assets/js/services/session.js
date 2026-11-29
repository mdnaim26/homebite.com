// Holds the signed-in user's token and profile. The server re-checks the token on every request,
// so this is for convenience (routing and display), never for access control.
const T = "homebite_token", U = "homebite_user";
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

export const ROLE_FOLDER = { BUYER: "buyer", SELLER: "seller", DELIVERY_MAN: "delivery", ADMIN: "admin" };
export const WORKSPACE_ROLE = { buyer: "BUYER", seller: "SELLER", delivery: "DELIVERY_MAN", admin: "ADMIN" };
const root = () => document.body.dataset.root || "";

export const session = {
  token: () => read(T),
  user() { try { return JSON.parse(read(U)); } catch { return null; } },
  save({ token, user }) { write(T, token); write(U, JSON.stringify(user)); },
  setUser(user) { write(U, JSON.stringify(user)); },
  clear() { try { localStorage.removeItem(T); localStorage.removeItem(U); } catch { /* ignore */ } },
  home(role = this.user()?.role) { return `${root()}pages/${ROLE_FOLDER[role] || "buyer"}/dashboard.html`; },
  loginUrl(next) { return `${root()}pages/auth/login.html${next ? `?next=${encodeURIComponent(next)}` : ""}`; },
  redirectToLogin() { location.href = this.loginUrl(location.pathname + location.search); },
  /** Only follow same-site relative paths, never an attacker-supplied absolute URL. */
  safeNext(next) { return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : null; }
};
