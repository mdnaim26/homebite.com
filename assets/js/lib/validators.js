// Mirrors backend/src/utils/validate.js so people get instant feedback; the server remains the source of truth.
export const RE = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  phone: /^(?:\+?88)?(01[3-9]\d{8})$/,
  name: /^\p{L}[\p{L}\p{M} .'-]{1,79}$/u
};
export const normalizePhone = (v) => { const m = String(v || "").replace(/[\s-]/g, "").match(RE.phone); return m ? m[1] : null; };

export function passwordIssue(p) {
  if (!p || p.length < 8) return "Use at least 8 characters.";
  if (new TextEncoder().encode(p).length > 72) return "Use 72 bytes or fewer.";
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return "Include an uppercase letter, a lowercase letter and a number.";
  return "";
}
/** 0–4 score for the strength meter. */
export function passwordScore(p) {
  let s = 0;
  if (p.length >= 8) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^A-Za-z0-9]/.test(p) || p.length >= 12) s++;
  return s;
}

export const rules = {
  full_name: (v) => (RE.name.test(v) ? "" : "Enter your full name (letters only, 2–80 characters)."),
  email: (v) => (RE.email.test(v) ? "" : "Enter a valid email address."),
  phone: (v) => (normalizePhone(v) ? "" : "Enter a valid Bangladeshi mobile number, e.g. 01712345678."),
  required: (msg) => (v) => (String(v ?? "").trim() ? "" : msg),
  min: (n, msg) => (v) => (String(v ?? "").trim().length >= n ? "" : msg),
  price: (v) => (Number(v) > 0 && Number(v) <= 100000 ? "" : "Enter a price greater than 0.")
};

/** checks: { field: (value, allValues) => message | "" }  →  { field: message } */
export function runChecks(values, checks) {
  const errors = {};
  for (const [name, check] of Object.entries(checks)) {
    const msg = check(values[name], values);
    if (msg) errors[name] = msg;
  }
  return errors;
}

export function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === "radio") { if (el.checked) out[el.name] = el.value; }
    else if (el.type === "checkbox") out[el.name] = el.checked;
    else out[el.name] = typeof el.value === "string" && el.type !== "password" ? el.value.trim() : el.value;
  }
  return out;
}

export function clearErrors(form) {
  form.querySelectorAll(".invalid").forEach((el) => { el.classList.remove("invalid"); el.removeAttribute("aria-invalid"); });
  form.querySelectorAll(".field-error").forEach((el) => (el.textContent = ""));
  const box = form.querySelector(".form-error");
  if (box) { box.hidden = true; box.textContent = ""; }
}

export function clearFieldError(el) {
  el.classList?.remove("invalid"); el.removeAttribute?.("aria-invalid");
  const p = el.form?.querySelector(`#e-${CSS.escape(el.name)}`);
  if (p) p.textContent = "";
}

/** Paint errors next to their fields. Unknown field names fall back to the form-level message box. Returns true if any. */
export function showErrors(form, errors, fallback = "") {
  clearErrors(form);
  const names = Object.keys(errors || {});
  let first = null, stray = [];
  for (const name of names) {
    const p = form.querySelector(`#e-${CSS.escape(name)}`);
    const els = [...form.querySelectorAll(`[name="${CSS.escape(name)}"]`)];
    if (!p && !els.length) { stray.push(errors[name]); continue; }
    if (p) p.textContent = errors[name];
    els.forEach((el) => { el.classList.add("invalid"); el.setAttribute("aria-invalid", "true"); });
    first ??= els[0] || p;
  }
  const box = form.querySelector(".form-error");
  const text = [...stray, fallback].filter(Boolean).join(" ");
  if (box && text) { box.textContent = text; box.hidden = false; first ??= box; }
  first?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  first?.focus?.({ preventScroll: true });
  return names.length > 0 || Boolean(text);
}

/** Thrown by form handlers for client-side problems; app.js paints them next to the fields. */
export class FormErrors extends Error {
  constructor(fields) { super("Please correct the highlighted fields."); this.fields = fields; }
}
export function check(values, checks) {
  const errors = runChecks(values, checks);
  if (Object.keys(errors).length) throw new FormErrors(errors);
}
