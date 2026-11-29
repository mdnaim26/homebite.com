import { api, ApiError } from "./services/api-client.js";
import { session, WORKSPACE_ROLE } from "./services/session.js";
import { userLocation } from "./services/location.js";
import { cart } from "./services/cart.js";
import { askLocation } from "./components/location-gate.js";
import { passwordScore, formValues, clearErrors, showErrors, clearFieldError, FormErrors } from "./lib/validators.js";
import { shell, skeletonBody, errorBody } from "./pages/shell.js";
import { landingPage, loadLanding } from "./pages/landing.js";
import { authPage, authForms } from "./pages/auth.js";
import { buyerPages, buyerActions, buyerForms, miniCart } from "./pages/buyer.js";
import { sellerPages, sellerActions, sellerForms } from "./pages/seller.js";
import { deliveryPages, deliveryActions } from "./pages/delivery.js";
import { adminPages, adminActions } from "./pages/admin.js";
import { notificationsPage, profilePage, commonForms } from "./pages/common.js";

const { page = "landing", role = "public", root = "" } = document.body.dataset;
const app = document.querySelector("#app");
const $ = (s, r = document) => r.querySelector(s);
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- registry ---------- */
const pages = { ...buyerPages, ...sellerPages, ...deliveryPages, ...adminPages };
for (const r of ["buyer", "seller", "delivery", "admin"]) { pages[`${r}-notifications`] = notificationsPage; pages[`${r}-profile`] = profilePage(r); }
const forms = { ...authForms, ...buyerForms, ...sellerForms, ...commonForms };
const actions = { ...buyerActions, ...sellerActions, ...deliveryActions, ...adminActions };

/* ---------- toast ---------- */
function toast(msg, tone = "") {
  $(".toast")?.remove();
  const t = Object.assign(document.createElement("div"), { className: `toast ${tone}`, textContent: msg });
  t.setAttribute("role", tone === "error" ? "alert" : "status");
  document.body.append(t);
  setTimeout(() => t.remove(), tone === "error" ? 5000 : 2800);
}

/* ---------- cart badge / drawer ---------- */
const cartPages = ["buyer-cart", "buyer-checkout"];
function badge() {
  const n = cart.count(), b = $("#cart-count"), bar = $("#cart-bar");
  if (b) b.textContent = n || "";
  if (bar) { bar.classList.toggle("show", n > 0 && !cartPages.includes(page)); $("#cb-text").textContent = `${n} item${n === 1 ? "" : "s"} · ৳${cart.subtotal().toLocaleString("en-US")}`; }
  const d = $("#drawer-inner");
  if (d) d.innerHTML = miniCart().toString();
}

/* ---------- shared context ---------- */
const ctx = {
  api, page, role, root, toast, path: location.pathname, query: new URLSearchParams(location.search),
  user: session.user(), data: null,
  reload: (opts) => reload(opts),
  cartChanged(el) {
    badge();
    if (cartPages.includes(page)) return reload({ quiet: true });
    if (el) { el.textContent = "Added ✓"; el.classList.add("added"); setTimeout(() => { el.textContent = "+ Add"; el.classList.remove("added"); }, 1200); }
  }
};
let reload = async () => {};

/* ---------- boot: landing ---------- */
async function bootLanding() {
  let data;
  try { data = await loadLanding(ctx); } catch { data = { loc: userLocation.get(), stats: null, categories: [], nearby: null }; }
  app.innerHTML = landingPage(data, { root }).toString();
  if (!reduced) document.querySelectorAll(".hero>*").forEach((el, i) => { el.style.setProperty("--i", i); el.classList.add("enter"); });
}
async function promptLocationIfNeeded(then) {
  if (userLocation.get() || userLocation.skipped()) return;
  const loc = await askLocation();
  if (loc) then();
}

/* ---------- boot: workspace ---------- */
let pollTimer = null;
function setBody(def, data) {
  ctx.data = data;
  const h1 = $(".page-heading h1"), sub = $(".page-heading p");
  const title = def.title(data, ctx), subtitle = def.sub?.(data, ctx) || "";
  document.title = `${title} | HomeBite`;
  if (h1) h1.textContent = title;
  if (sub) sub.textContent = subtitle;
  $("#page-body").innerHTML = def.render(data, ctx).toString();
  def.init?.(ctx, data);
}

async function bootWorkspace() {
  const def = pages[page];
  const user = session.user(), token = session.token();
  const publicPage = role === "buyer" && def?.public;
  if (!def) { app.textContent = "Page not found."; return; }
  if ((!user || !token) && !publicPage) return session.redirectToLogin();
  if (user && token && user.role !== WORKSPACE_ROLE[role]) { location.href = session.home(); return; }

  const shown = user && token ? user : null;
  app.innerHTML = shell({ role, page, path: location.pathname, root, session: shown, heading: "\u00a0", sub: "", body: skeletonBody() }).toString();
  badge();
  if (shown) api.get("/notifications/unread-count").then((r) => { const n = $("#notif-count"); if (n) n.textContent = r.count || ""; }).catch(() => {});

  reload = async ({ quiet = false } = {}) => {
    if (!quiet) $("#page-body").innerHTML = skeletonBody().toString();
    try { setBody(def, await def.load(ctx)); badge(); }
    catch (err) {
      if (quiet) return toast(err.message, "error");
      $("#page-body").innerHTML = errorBody(err instanceof ApiError ? err.message : "Something went wrong.").toString();
    }
  };

  if (def.needsLocation && !userLocation.get() && !userLocation.skipped()) await askLocation();
  await reload();

  if (def.poll) {
    pollTimer = setInterval(() => {
      if (document.hidden) return;
      if (!def.poll.while(ctx.data)) return clearInterval(pollTimer);
      if ($("#page-body :focus, #page-body details[open]")) return; // don't wipe a form the user is typing in
      reload({ quiet: true });
    }, def.poll.every);
  }
}

/* ---------- events ---------- */
const filter = () => {
  const q = ($("[data-filter]")?.value || "").toLowerCase(), s = $("[data-filter-status]")?.value || "";
  document.querySelectorAll("tbody tr, [data-item]").forEach((r) => {
    if (r.closest("#food-form")) return;
    r.hidden = !(r.textContent.toLowerCase().includes(q) && (!s || r.querySelector(".tag")?.textContent.trim() === s || [...r.querySelectorAll(".tag")].some((t) => t.textContent.trim() === s)));
  });
};

const builtins = {
  "nav-toggle": () => document.body.classList.toggle("nav-open"),
  "nav-close": () => document.body.classList.remove("nav-open"),
  "cart-open": () => { badge(); document.body.classList.add("cart-open"); },
  "cart-close": () => document.body.classList.remove("cart-open"),
  reload: () => (page === "landing" ? bootLanding() : reload()),
  "sign-out": () => { session.clear(); location.href = `${root}index.html`; },
  "pw-toggle": ({ el }) => { const i = document.getElementById(el.dataset.target), show = i.type === "password"; i.type = show ? "text" : "password"; el.textContent = show ? "Hide" : "Show"; el.setAttribute("aria-label", show ? "Hide password" : "Show password"); },
  "set-location": async () => { const loc = await askLocation(); if (loc) (page === "landing" ? bootLanding() : reload()); },
  "read-all": async () => { await api.post("/notifications/read-all"); reload({ quiet: true }); },
  chip: ({ el }) => {
    document.querySelectorAll(".chip[data-cat]").forEach((c) => c.classList.toggle("on", c === el));
    let shownCount = 0;
    document.querySelectorAll("[data-cats]").forEach((c) => { const ok = el.dataset.cat === "All" || c.dataset.cats.split("|").includes(el.dataset.cat); c.hidden = !ok; shownCount += ok; });
    const none = $("#no-match"); if (none) none.hidden = shownCount > 0;
  }
};

document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const name = el.dataset.action, fn = builtins[name] || actions[name];
  if (!fn) return;
  const isToggle = el.type === "checkbox";
  if (el.tagName === "A") e.preventDefault();
  if (!isToggle) { if (el.disabled) return; el.disabled = true; }
  try { await fn({ el, ctx }); }
  catch (err) { toast(err.message || "Something went wrong.", "error"); }
  finally { if (!isToggle && el.isConnected) el.disabled = false; }
});

document.addEventListener("submit", async (e) => {
  const form = e.target.closest("form[data-form]");
  if (!form) return;
  e.preventDefault();
  if (form.classList.contains("hero-search")) return;
  const handler = forms[form.dataset.form];
  if (!handler) return;
  const submit = form.querySelector('[type="submit"]'), original = submit?.textContent;
  clearErrors(form);
  if (submit) { submit.disabled = true; submit.textContent = "Please wait…"; }
  try { await handler({ form, values: formValues(form), ctx }); }
  catch (err) {
    if (err instanceof FormErrors) showErrors(form, err.fields);
    else if (err instanceof ApiError && err.fields) showErrors(form, err.fields, err.message);
    else if (form.querySelector(".form-error")) showErrors(form, {}, err.message || "Something went wrong.");
    else toast(err.message || "Something went wrong.", "error");
  } finally { if (submit?.isConnected) { submit.disabled = false; submit.textContent = original; } }
});

document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.matches("[data-filter]")) filter();
  if (t.name && t.form?.dataset.form) clearFieldError(t);
  if (t.matches("[data-strength]")) {
    const s = passwordScore(t.value), m = t.closest(".field").querySelector(".meter"), txt = $("#meter-text");
    m.dataset.score = t.value ? s : 0;
    if (txt && t.value) txt.textContent = ["Too weak", "Weak", "Fair", "Good", "Strong"][s];
  }
  pages[page]?.input?.(e, ctx);
});

function syncRoleFields() {
  const r = $('input[name="role"]:checked')?.value;
  document.querySelectorAll("[data-for-role]").forEach((w) => (w.hidden = w.dataset.forRole !== r));
}
document.addEventListener("change", (e) => {
  if (e.target.matches("[data-filter-status]")) filter();
  if (e.target.matches("[data-autosubmit]")) e.target.form.requestSubmit();
  if (e.target.name === "role") syncRoleFields();
  pages[page]?.change?.(e, ctx);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.body.classList.remove("nav-open", "cart-open"); });
document.addEventListener("error", (e) => { if (e.target.classList?.contains("hero-img")) e.target.remove(); }, true);
window.addEventListener("pageshow", (e) => { if (e.persisted && cart) badge(); });

/* ---------- start ---------- */
if (page === "landing") { await bootLanding(); promptLocationIfNeeded(bootLanding); }
else if (page === "login" || page === "register") {
  if (session.user() && session.token()) location.href = session.home();
  else { app.innerHTML = authPage(page, { root, query: ctx.query }).toString(); syncRoleFields(); }
} else await bootWorkspace();
