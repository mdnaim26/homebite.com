import { html, raw } from "../lib/html.js";
import { field, formError } from "../lib/forms.js";
import { check, rules, passwordIssue, normalizePhone } from "../lib/validators.js";
import { session, ROLE_FOLDER } from "../services/session.js";
import { brand } from "./shell.js";

const ROLES = [["BUYER", "🍽", "Buyer", "Order homemade food"], ["SELLER", "👩‍🍳", "Seller", "Sell from your kitchen"], ["DELIVERY_MAN", "🛵", "Rider", "Deliver orders"]];
const VEHICLES = [["", "Choose vehicle"], ["Motorbike", "Motorbike"], ["Bicycle", "Bicycle"], ["Car", "Car"]];

const passwordField = (name, label, auto, extra = "") => html`<div class="field"><label for="f-${name}">${label}<i class="req" aria-hidden="true">*</i></label>
  <div class="pw"><input id="f-${name}" name="${name}" type="password" required autocomplete="${auto}" aria-describedby="e-${name}" ${raw(extra)}><button type="button" data-action="pw-toggle" data-target="f-${name}" aria-label="Show password">Show</button></div>
  ${extra.includes("data-strength") ? html`<div class="meter" aria-hidden="true"><i></i></div><span class="hint" id="meter-text">Use 8+ characters with upper-case, lower-case and a number.</span>` : ""}
  <p class="field-error" id="e-${name}" role="alert"></p></div>`;

export const authPage = (page, { root, query }) => {
  const reg = page === "register";
  const start = ROLES.some((r) => r[0] === query.get("role")) ? query.get("role") : "BUYER";
  return html`<a class="skip" href="#main">Skip to content</a><main id="main" class="container"><div class="auth-brand">${brand(root)}</div>
<section class="form-card"><span class="eyebrow">${reg ? "Join the community" : "Welcome back"}</span>
<h2 style="margin-top:14px">${reg ? "Create your account" : "Sign in to HomeBite"}</h2>
<p class="muted" style="margin-top:0">${reg ? "Tell us how you’ll use HomeBite." : "Use the email and password you registered with."}</p>
<form data-form="${page}" novalidate>${formError()}
${reg ? html`<div class="choices" role="radiogroup" aria-label="I want to">${ROLES.map(([v, i, t, d]) => html`<label class="choice"><input type="radio" name="role" value="${v}" ${v === start ? raw("checked") : ""}><b>${i} ${t}</b><span>${d}</span></label>`)}</div><p class="field-error" id="e-role" role="alert"></p>
${field({ label: "Full name", name: "full_name", required: true, autocomplete: "name", placeholder: "As on your NID" })}` : ""}
${field({ label: "Email address", name: "email", type: "email", required: true, autocomplete: "email", placeholder: "you@example.com" })}
${reg ? field({ label: "Mobile number", name: "phone", type: "tel", required: true, autocomplete: "tel", placeholder: "01712345678", hint: "Used for order and delivery contact." }) : ""}
${passwordField("password", "Password", reg ? "new-password" : "current-password", reg ? "data-strength" : "")}
${reg ? html`${passwordField("confirm", "Confirm password", "new-password")}
<div data-for-role="SELLER" hidden>${field({ label: "Kitchen / business name", name: "business_name", placeholder: "e.g. Rina’s Home Kitchen" })}</div>
<div data-for-role="DELIVERY_MAN" hidden><div class="form-row">${field({ label: "Vehicle", name: "vehicle_type", options: VEHICLES })}${field({ label: "Vehicle number", name: "vehicle_number", placeholder: "Optional" })}</div></div>
<label class="check"><input type="checkbox" name="accept_terms"><span>I confirm my details are accurate and I agree to HomeBite’s terms of use.</span></label><p class="field-error" id="e-accept_terms" role="alert"></p>` : ""}
<button class="btn btn-primary btn-block" type="submit">${reg ? "Create account" : "Sign in"}</button></form>
<p class="muted small" style="text-align:center;margin-top:18px">${reg ? html`Already registered? <a class="accent" href="login.html"><b>Sign in</b></a>` : html`New here? <a class="accent" href="register.html"><b>Create an account</b></a>`}</p></section></main>`;
};

function afterAuth(result, query) {
  session.save(result);
  const next = session.safeNext(query.get("next"));
  const folder = `/pages/${ROLE_FOLDER[result.user.role]}/`;
  location.href = next && (next.includes(folder) || !next.includes("/pages/")) ? next : session.home(result.user.role);
}

export const authForms = {
  login: async ({ values, ctx }) => {
    check(values, { email: (v) => rules.email(v), password: (v) => (v ? "" : "Enter your password.") });
    afterAuth(await ctx.api.post("/auth/login", { email: values.email, password: values.password }), ctx.query);
  },
  register: async ({ values, ctx }) => {
    const role = values.role;
    check(values, {
      role: (v) => (["BUYER", "SELLER", "DELIVERY_MAN"].includes(v) ? "" : "Choose how you will use HomeBite."),
      full_name: (v) => rules.full_name(v),
      email: (v) => rules.email(v),
      phone: (v) => rules.phone(v),
      password: (v) => passwordIssue(v),
      confirm: (v, all) => (v === all.password ? "" : "Passwords don’t match."),
      business_name: (v) => (role === "SELLER" && v.length < 2 ? "Enter your kitchen or business name." : ""),
      vehicle_type: (v) => (role === "DELIVERY_MAN" && !v ? "Choose your vehicle type." : ""),
      accept_terms: (v) => (v ? "" : "Please accept to continue.")
    });
    const body = { role, full_name: values.full_name, email: values.email, phone: normalizePhone(values.phone), password: values.password, accept_terms: true };
    if (role === "SELLER") body.business_name = values.business_name;
    if (role === "DELIVERY_MAN") Object.assign(body, { vehicle_type: values.vehicle_type, vehicle_number: values.vehicle_number });
    afterAuth(await ctx.api.post("/auth/register", body), ctx.query);
  }
};
