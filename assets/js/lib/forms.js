import { html, raw } from "./html.js";

/** Labelled input with a reserved error slot that validators.showErrors() fills. */
export function field({ label, name, type = "text", value = "", placeholder = "", required = false, autocomplete = "", hint = "", rows = 0, options = null, attrs = "", wrap = "" }) {
  const common = raw(`id="f-${name}" name="${name}" ${required ? "required" : ""} ${autocomplete ? `autocomplete="${autocomplete}"` : ""} aria-describedby="e-${name}" ${attrs}`);
  let control;
  if (options) control = html`<select ${common}>${options.map(([v, t]) => html`<option value="${v}" ${String(v) === String(value) ? raw("selected") : ""}>${t}</option>`)}</select>`;
  else if (rows) control = html`<textarea ${common} rows="${rows}" placeholder="${placeholder}">${value}</textarea>`;
  else control = html`<input ${common} type="${type}" value="${value}" placeholder="${placeholder}">`;
  return html`<div class="field ${wrap}"><label for="f-${name}">${label}${required ? html`<i class="req" aria-hidden="true">*</i>` : ""}</label>${control}${hint ? html`<span class="hint">${hint}</span>` : ""}<p class="field-error" id="e-${name}" role="alert"></p></div>`;
}

export const formError = () => html`<div class="notice error form-error" role="alert" hidden></div>`;

export const stars = (n) => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
