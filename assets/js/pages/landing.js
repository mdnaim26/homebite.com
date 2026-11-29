import { html } from "../lib/html.js";
import { categoryEmoji, num } from "../lib/format.js";
import { userLocation } from "../services/location.js";
import { session } from "../services/session.js";
import { brand } from "./shell.js";
import { storeCard } from "./cards.js";
import { empty } from "./ui.js";

export async function loadLanding({ api }) {
  const loc = userLocation.get();
  const [stats, categories, nearby] = await Promise.all([
    api.get("/public/stats").catch(() => null),
    api.get("/categories").catch(() => []),
    loc ? api.get("/stores/nearby", { lat: loc.lat, lng: loc.lng, limit: 6 }).then((s) => ({ ok: true, stores: s })).catch(() => ({ ok: false, stores: [] })) : null
  ]);
  return { loc, stats, categories, nearby };
}

const how = [["Share your location", "We find home kitchens that deliver to you, nearest first."], ["Order your way", "Fill your cart from one kitchen, then choose delivery or pickup."], ["Track every step", "Follow the kitchen, rider and delivery status until it arrives."]];

function nearbySection({ loc, nearby }, root) {
  let inner;
  if (!loc) inner = empty("📍", "Tell us where you are", "Share your location to see homemade kitchens that deliver to you.", html`<button class="btn btn-primary" data-action="set-location" type="button">Use my location</button>`);
  else if (!nearby.ok) inner = empty("⚠️", "We couldn’t load kitchens", "Please check your connection and try again.", html`<button class="btn btn-primary" data-action="reload" type="button">Try again</button>`);
  else if (!nearby.stores.length) inner = empty("🍳", "No kitchens near you yet", "We haven’t opened in this area yet. Cook at home? Be the first kitchen here.", html`<div class="actions" style="justify-content:center"><a class="btn btn-primary" href="${root}pages/auth/register.html?role=SELLER">Start selling</a><button class="btn btn-outline" data-action="set-location" type="button">Change location</button></div>`);
  else inner = html`<div class="card-grid">${nearby.stores.map((s) => storeCard(s, root))}</div><p style="margin-top:18px"><a class="btn btn-outline" href="${root}pages/buyer/stores.html">See all nearby kitchens →</a></p>`;
  return html`<section class="section alt" id="nearby"><div class="container"><div class="section-head row-between"><div><h2>Kitchens near you</h2><p>${loc ? html`Showing kitchens around <b>${loc.label}</b>.` : "Homemade food, cooked by people in your neighbourhood."}</p></div>${loc ? html`<button class="btn btn-outline btn-sm" data-action="set-location" type="button">📍 Change location</button>` : ""}</div>${inner}</div></section>`;
}

export function landingPage(data, { root }) {
  const user = session.user();
  const { loc, stats, categories } = data;
  const strip = stats && stats.kitchens > 0 ? html`<div class="container strip strip-2"><div><b>${num(stats.kitchens)}</b><span>Approved home kitchens</span></div><div><b>${num(stats.dishes)}</b><span>Dishes available today</span></div></div>` : "";
  return html`<a class="skip" href="#main">Skip to content</a>
<header class="topbar">${brand(root)}<nav class="topnav" aria-label="Primary"><a href="#nearby">Kitchens near you</a><a href="#categories">Categories</a><a href="#how">How it works</a><a href="#join">Join us</a></nav>
<div class="top-actions">${user ? html`<a class="btn btn-primary btn-sm" href="${session.home(user.role)}">Go to dashboard</a>` : html`<a class="btn btn-outline btn-sm" href="${root}pages/auth/login.html">Sign in</a><a class="btn btn-primary btn-sm" href="${root}pages/auth/register.html">Get started</a>`}</div></header>
<main id="main"><section class="container hero"><div><span class="eyebrow">Made at home · Shared with love</span>
<h1 style="margin-top:18px">Real homemade food, <span class="accent">from kitchens near you.</span></h1>
<p class="lead">Order freshly cooked meals from home cooks in your neighbourhood. Choose delivery or pick up yourself, and follow every step.</p>
<button class="loc-chip" data-action="set-location" type="button"><span aria-hidden="true">📍</span>${loc ? html`<b>${loc.label}</b> · Change` : "Set your location"}</button>
<form class="hero-search" action="${root}pages/buyer/stores.html" role="search"><input name="q" placeholder="Search a dish or kitchen…" aria-label="Search dishes or kitchens" maxlength="60"><button class="btn btn-primary" type="submit">Search</button></form></div>
<div class="hero-art"><img class="hero-img" src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=80" alt="A table of freshly prepared homemade food" width="1000" height="800"><div class="hero-sticker">♡ <b>Cooked with care</b><br><span class="muted">Approved home kitchens only</span></div></div></section>${strip}
${nearbySection(data, root)}
${categories.length ? html`<section class="section" id="categories"><div class="container"><div class="section-head"><h2>Craving something?</h2><p>Pick a category and dive in.</p></div><div class="cats">${categories.map((c) => html`<a class="cat" href="${root}pages/buyer/stores.html?category=${encodeURIComponent(c.category_name)}"><span>${c.emoji || categoryEmoji(c.category_name)}</span>${c.category_name}</a>`)}</div></div></section>` : ""}
<section class="section alt" id="how"><div class="container"><div class="section-head"><h2>Good food, made simple</h2><p>From a home kitchen to your table in three steps.</p></div><div class="grid-3">${how.map((h, i) => html`<article class="card"><div class="num">${i + 1}</div><h3>${h[0]}</h3><p class="muted">${h[1]}</p></article>`)}</div>
<div class="trust"><div><span>✅</span>Kitchens reviewed before listing</div><div><span>📍</span>Live order tracking</div><div><span>💳</span>bKash, Nagad, Rocket or cash</div><div><span>⭐</span>Reviews from real orders only</div></div></div></section>
<section class="section" id="join"><div class="container grid-3"><article class="card"><div class="big-emoji">👩‍🍳</div><h3>Cook at home?</h3><p class="muted">List your kitchen, manage your menu and accept orders from neighbours.</p><a class="btn btn-primary btn-sm" href="${root}pages/auth/register.html?role=SELLER">Become a seller</a></article>
<article class="card"><div class="big-emoji">🛵</div><h3>Ride with us</h3><p class="muted">Accept home-delivery requests near you and earn per delivery.</p><a class="btn btn-quiet btn-sm" href="${root}pages/auth/register.html?role=DELIVERY_MAN">Become a rider</a></article>
<article class="card"><div class="big-emoji">🍽</div><h3>Hungry?</h3><p class="muted">Create a free account to order, pay and track from your phone.</p><a class="btn btn-quiet btn-sm" href="${root}pages/auth/register.html">Create an account</a></article></div></section></main>
<footer class="footer"><div class="container">© ${new Date().getFullYear()} HomeBite · Homemade food marketplace</div></footer>`;
}
