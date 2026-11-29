import { html, raw } from "../lib/html.js";
import { statusTag, label } from "../lib/format.js";

export const panel = (title, inner, extra = "") => html`<section class="panel"><div class="panel-head"><h2>${title}</h2>${extra}</div>${inner}</section>`;
export const btn = (text, href, cls = "btn-quiet") => html`<a class="btn ${cls} btn-sm" href="${href}">${text}</a>`;
export const empty = (icon, title, text, cta = "") => html`<div class="empty-state"><div class="empty-icon" aria-hidden="true">${icon}</div><h3>${title}</h3><p>${text}</p>${cta}</div>`;
export const notice = (text, tone = "info") => html`<div class="notice ${tone}">${text}</div>`;
export const stat = (title, value, note = "") => html`<article class="stat-card"><div class="stat-label">${title}</div><div class="stat-value">${value}</div>${note ? html`<div class="stat-note">${note}</div>` : ""}</article>`;
export const statsGrid = (items) => html`<section class="stats-grid" aria-label="Summary">${items.map((s) => stat(...s))}</section>`;

export const table = (head, rows, { id = "" } = {}) => html`<div class="table-wrap"><table ${id ? raw(`id="${id}"`) : ""}><thead><tr>${head.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead><tbody>${rows.map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table></div>`;

/** Search box plus optional status filter (status codes are shown as their labels). */
export const toolbar = (placeholder, statuses) => html`<div class="toolbar"><label class="search"><span aria-hidden="true">⌕</span><input data-filter placeholder="${placeholder}" aria-label="${placeholder}"></label>${statuses ? html`<select class="select" data-filter-status aria-label="Filter by status"><option value="">All statuses</option>${statuses.map((s) => html`<option>${label(s)}</option>`)}</select>` : ""}</div>`;

export const steps = (list, cur) => html`<ol class="steps">${list.map((s, i) => html`<li class="step${i < cur ? " done" : i === cur ? " current" : ""}"><span class="step-dot">${i < cur ? "✓" : i + 1}</span><span>${s}</span></li>`)}</ol>`;
export const toggle = (on, labelText, attrs = "") => html`<label class="switch"><input type="checkbox" ${on ? raw("checked") : ""} aria-label="${labelText}" ${raw(attrs)}><span></span></label>`;
export const action = (text, name, data = {}, cls = "btn-primary") => html`<button type="button" class="btn ${cls} btn-sm" data-action="${name}" ${raw(Object.entries(data).map(([k, v]) => `data-${k}="${String(v).replace(/"/g, "&quot;")}"`).join(" "))}>${text}</button>`;
export const bars = (rows, valueKey, labelKey, fmt = String) => {
  const max = Math.max(1, ...rows.map((r) => r[valueKey]));
  return html`<div class="bars" role="img" aria-label="Chart">${rows.map((r) => html`<div title="${fmt(r[valueKey])}"><i style="height:${Math.max(4, Math.round((r[valueKey] / max) * 100))}%"></i>${r[labelKey]}</div>`)}</div>`;
};
export { statusTag };
