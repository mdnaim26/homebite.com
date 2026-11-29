import { html, raw } from "../lib/html.js";
import { field, formError, stars } from "../lib/forms.js";
import { check, rules, FormErrors } from "../lib/validators.js";
import { taka, km, dateTime, statusTag, orderTypeLabel, firstName, timeAgo } from "../lib/format.js";
import { cart, coupon, feeFor, CartStoreConflict, MAX_QTY } from "../services/cart.js";
import { userLocation, haversineKm } from "../services/location.js";
import { ApiError } from "../services/api-client.js";
import { CustomerOrder } from "../models/CustomerOrder.js";
import { panel, btn, empty, notice, statsGrid, table, toolbar, steps } from "./ui.js";
import { storeCard, foodCard, ratingText } from "./cards.js";

const ACTIVE = ["PENDING", "ACCEPTED", "PREPARING", "READY", "ON_THE_WAY"];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const itemsText = (o) => o.items.map((i) => `${i.quantity}× ${i.food_name}`).join(", ");
const mapsLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;

const locationBar = (loc) => html`<div class="loc-bar"><span>📍 ${loc ? html`Showing kitchens near <b>${loc.label}</b>` : "Location not set. Showing all kitchens."}</span><button class="btn btn-outline btn-sm" data-action="set-location" type="button">${loc ? "Change" : "Set location"}</button></div>`;

/* ---------- cart helpers ---------- */
const summaryLines = ({ sub, disc, fee, total, home }) => html`
  <div class="summary-line"><span>Subtotal</span><span>${taka(sub)}</span></div>
  ${disc ? html`<div class="summary-line"><span>Discount</span><span style="color:var(--green)">−${taka(disc)}</span></div>` : ""}
  <div class="summary-line"><span>${home === false ? "Pickup" : "Delivery"}</span><span id="fee">${fee ? taka(fee) : "Free"}</span></div>
  <div class="summary-line total"><span>Total</span><span id="total">${taka(total)}</span></div>`;

const freeBar = (config, sub) => sub >= config.free_delivery_over
  ? html`<div class="freebar ok">🎉 You’ve unlocked free delivery</div>`
  : html`<div class="freebar"><p>Add <b>${taka(config.free_delivery_over - sub)}</b> more for free delivery 🛵</p><div class="progress"><i style="width:${Math.round((sub / config.free_delivery_over) * 100)}%"></i></div></div>`;

export function miniCart() {
  const items = cart.get(), sub = cart.subtotal();
  const head = html`<div class="drawer-head"><h3>Your cart <span class="muted">(${cart.count()})</span></h3><button class="icon-btn" data-action="cart-close" aria-label="Close cart" type="button">✕</button></div>`;
  if (!items.length) return html`${head}<div class="drawer-body">${empty("🛒", "Your cart is empty", "Add something tasty to get started.")}</div>`;
  return html`${head}<div class="drawer-body"><p class="muted small" style="margin-top:0">From <b>${cart.storeName()}</b></p>${items.map((i) => html`<div class="cart-row mini"><div class="cart-emoji" aria-hidden="true">${i.emoji}</div><div><b>${i.name}</b><div class="muted small">${taka(i.price * i.qty)}</div></div><div class="qty"><button data-action="qty" data-id="${i.id}" data-d="-1" aria-label="Decrease ${i.name}" type="button">−</button><span>${i.qty}</span><button data-action="qty" data-id="${i.id}" data-d="1" aria-label="Increase ${i.name}" type="button">+</button></div></div>`)}</div>
  <div class="drawer-foot"><div class="summary-line total" style="margin:0 0 12px;border:0;padding:0"><span>Subtotal</span><span>${taka(sub)}</span></div><a class="btn btn-primary btn-block" href="checkout.html">Checkout →</a><a class="btn btn-outline btn-block" href="cart.html" style="margin-top:8px">View full cart</a></div>`;
}

async function syncCart(api) {
  if (!cart.count()) return [];
  try { return cart.reconcile((await api.get(`/stores/${cart.storeId()}`)).foods); }
  catch (e) { if (e.status === 404) { cart.clear(); return ["That kitchen is no longer available, so your cart was cleared."]; } throw e; }
}

const qtyRow = (i) => html`<div class="cart-row"><div class="cart-emoji" aria-hidden="true">${i.emoji}</div><div><b>${i.name}</b><div class="muted small">${taka(i.price)} each</div></div><div class="qty"><button data-action="qty" data-id="${i.id}" data-d="-1" aria-label="Decrease ${i.name}" type="button">−</button><span>${i.qty}</span><button data-action="qty" data-id="${i.id}" data-d="1" ${i.qty >= MAX_QTY ? raw("disabled") : ""} aria-label="Increase ${i.name}" type="button">+</button></div><div style="text-align:right"><b>${taka(i.price * i.qty)}</b><br><button class="link-btn danger small" data-action="remove" data-id="${i.id}" type="button">Remove</button></div></div>`;

/* ---------- pages ---------- */
export const buyerPages = {
  "buyer-dashboard": {
    needsLocation: true,
    title: (d, ctx) => `${greeting()}, ${firstName(ctx.user?.full_name)} 👋`,
    sub: () => "Here’s what’s happening with your orders.",
    load: async ({ api }) => {
      const loc = userLocation.get();
      const [dash, orders, near] = await Promise.all([api.get("/dashboard"), api.get("/orders"), loc ? api.get("/stores/nearby", { lat: loc.lat, lng: loc.lng, limit: 4 }).catch(() => []) : []]);
      return { dash, orders, near, loc };
    },
    render: (d) => {
      const active = d.orders.find((o) => ACTIVE.includes(o.order_status));
      const co = active && CustomerOrder.fromApi(active);
      return html`${statsGrid([["Active orders", d.dash.active_orders, "In progress"], ["Completed orders", d.dash.completed_orders, "All-time"], ["Reviews given", d.dash.reviews_given, "Your feedback"]])}
<div class="two-col"><div>${panel("Active order", active ? html`<div class="list-item" style="padding-top:0"><div class="cart-emoji" aria-hidden="true">🍲</div><div class="grow"><b>Order ${active.order_code}</b><p>${active.store_name} · ${itemsText(active)} · ${taka(active.total_amount)}</p></div>${statusTag(active.order_status)}</div>
<div class="progress" aria-label="Order progress"><i style="width:${Math.round((co.stepIndex / (co.steps.length - 1)) * 100)}%"></i></div><p class="small muted">${co.steps[co.stepIndex]}</p>${btn("Track order →", `track-order.html?id=${active.order_id}`, "btn-primary")}`
        : empty("🥘", "No active orders", "When you place an order, you’ll follow it here.", btn("Explore kitchens", "stores.html", "btn-primary")))}
${panel("Recent orders", d.orders.length ? table(["Order", "Kitchen", "Total", "Status"], d.orders.slice(0, 5).map((o) => [html`<a class="accent" href="track-order.html?id=${o.order_id}">${o.order_code}</a>`, o.store_name, taka(o.total_amount), statusTag(o.order_status)])) : html`<p class="muted">Your order history will appear here.</p>`, d.orders.length ? btn("View all", "orders.html", "btn-outline") : "")}</div>
<div>${panel("Kitchens near you", d.loc ? (d.near.length ? d.near.map((s) => html`<a class="list-item" href="store-details.html?id=${s.store_id}"><div class="grow"><b>${s.store_name}</b><p>${km(s.distance_km)} · ~${s.eta_minutes} min ${s.is_open ? "" : "· Closed"}</p></div>›</a>`) : html`<p class="muted">No kitchens in your area yet.</p>`) : empty("📍", "Set your location", "See kitchens that deliver to you.", html`<button class="btn btn-primary btn-sm" data-action="set-location" type="button">Use my location</button>`), d.loc ? btn("See all", "stores.html", "btn-outline") : "")}</div></div>`;
    }
  },

  "buyer-stores": {
    public: true, needsLocation: true,
    title: () => "Find your next favourite",
    sub: (d) => (d.loc ? `Homemade kitchens within ${d.radius} km of ${d.loc.label}.` : "Browse every approved home kitchen."),
    load: async ({ api, query }) => {
      const loc = userLocation.get(), q = (query.get("q") || "").trim().slice(0, 60), radius = [5, 10, 15, 25].includes(Number(query.get("radius"))) ? Number(query.get("radius")) : 15;
      const [categories, stores] = await Promise.all([api.get("/categories"), loc ? api.get("/stores/nearby", { lat: loc.lat, lng: loc.lng, q, radius_km: radius, limit: 60 }) : api.get("/stores", { q })]);
      return { loc, q, radius, categories, stores, cat: query.get("category") || "" };
    },
    init: (ctx, d) => { if (d.cat) document.querySelector(`.chip[data-cat="${CSS.escape(d.cat)}"]`)?.click(); },
    render: (d) => html`${locationBar(d.loc)}
<form class="toolbar" data-form="store-search" role="search"><label class="search"><span aria-hidden="true">⌕</span><input name="q" value="${d.q}" placeholder="Search a kitchen or dish" aria-label="Search kitchens or dishes" maxlength="60"></label>
${d.loc ? html`<select class="select" name="radius" data-autosubmit aria-label="Distance">${[5, 10, 15, 25].map((r) => html`<option value="${r}" ${r === d.radius ? raw("selected") : ""}>Within ${r} km</option>`)}</select>` : ""}<button class="btn btn-primary btn-sm" type="submit">Search</button></form>
<div class="chips" role="group" aria-label="Categories"><button class="chip on" data-action="chip" data-cat="All" type="button">All</button>${d.categories.map((c) => html`<button class="chip" data-action="chip" data-cat="${c.category_name}" type="button">${c.emoji} ${c.category_name}</button>`)}</div>
${d.stores.length ? html`<div class="card-grid">${d.stores.map((s) => storeCard(s))}</div><p class="muted small" id="no-match" hidden>No kitchens match this category.</p>`
  : empty("🍳", d.q ? "No matches" : "No kitchens here yet", d.q ? `We couldn’t find “${d.q}” nearby. Try a different search or a wider distance.` : "No approved kitchens are open in this area yet. Try a wider distance or another area.", html`<button class="btn btn-outline" data-action="set-location" type="button">Change location</button>`)}`
  },

  "buyer-store-details": {
    public: true,
    title: (d) => d.store.store_name,
    sub: (d) => d.store.area ? `Homemade in ${d.store.area}` : "",
    load: async ({ api, query }) => {
      const id = Number(query.get("id"));
      if (!id) throw new ApiError("Choose a kitchen from the list first.", 404);
      const data = await api.get(`/stores/${id}`);
      const loc = userLocation.get();
      const s = data.store;
      const distance = loc && s.latitude != null ? haversineKm(loc, { lat: Number(s.latitude), lng: Number(s.longitude) }) : null;
      return { ...data, loc, distance };
    },
    render: (d) => {
      const s = d.store, cats = [...new Set(d.foods.map((f) => f.category).filter(Boolean))];
      const far = d.distance != null && d.distance > s.delivery_radius_km;
      return html`<section class="panel"><div class="list-item" style="padding:0;border:0"><div class="grow"><div class="meta" style="margin:0 0 8px">${ratingText(s)}${d.distance != null ? html`<span>📍 ${km(d.distance)} away</span>` : ""}<span>🛵 Delivers within ${s.delivery_radius_km} km</span></div>
<p style="margin:0">${s.description}</p>${s.address ? html`<p class="small muted">${s.address}</p>` : ""}</div><span class="tag ${s.is_open ? "success" : "warning"}">${s.is_open ? "Open now" : "Closed now"}</span></div></section>
${far ? notice(`You’re about ${km(d.distance)} away, outside this kitchen’s delivery range. You can still order for self-pickup.`, "") : ""}${s.is_open ? "" : notice("This kitchen is closed right now. You can browse the menu, but ordering is paused.", "")}
${d.foods.length ? html`<div class="chips" role="group" aria-label="Menu categories"><button class="chip on" data-action="chip" data-cat="All" type="button">All</button>${cats.map((c) => html`<button class="chip" data-action="chip" data-cat="${c}" type="button">${c}</button>`)}</div><div class="card-grid">${d.foods.map((f) => foodCard(f, { store: s }))}</div>`
        : empty("🍽", "Menu coming soon", "This kitchen hasn’t added any dishes yet.")}
${panel("Reviews", d.reviews.length ? d.reviews.map((r) => html`<div class="list-item"><div class="grow"><b>${r.full_name}</b> <span class="accent">${stars(r.rating)}</span><p>${r.comment || "No comment left."}</p></div><span class="small muted">${timeAgo(r.created_at)}</span></div>`) : html`<p class="muted">No reviews yet. Reviews appear after customers complete an order.</p>`)}`;
    }
  },

  "buyer-cart": {
    public: true,
    title: () => "Your cart", sub: () => "Review items before you check out.",
    load: async ({ api, user }) => {
      const config = await api.get("/config");
      const notes = await syncCart(api);
      let promo = null, promoNote = "";
      if (coupon.code() && cart.count() && user) {
        try { promo = await api.post("/orders/coupon/check", { code: coupon.code(), subtotal: cart.subtotal() }); }
        catch (e) { coupon.clear(); promoNote = e.message; }
      }
      return { config, notes, promo, promoNote, user };
    },
    render: (d) => {
      const items = cart.get();
      if (!items.length) return panel("Cart items", html`${d.notes.map((n) => notice(n, ""))}${empty("🛒", "Your cart is empty", "Add a few dishes from a home kitchen to get started.", btn("Explore kitchens", "stores.html", "btn-primary"))}`);
      const sub = cart.subtotal(), disc = d.promo?.discount || 0, fee = feeFor(d.config, sub, true);
      return html`${d.notes.map((n) => notice(n, ""))}${d.promoNote ? notice(d.promoNote, "") : ""}<div class="two-col">
${panel(`Cart · ${cart.storeName()}`, html`${freeBar(d.config, sub)}${items.map(qtyRow)}`, html`<button class="link-btn danger small" data-action="clear-cart" type="button">Clear cart</button>`)}
${panel("Summary", html`${d.promo ? html`<div class="notice info">🎟 ${d.promo.code} applied · you save ${taka(disc)} <button class="link-btn danger small" data-action="coupon-remove" type="button">Remove</button></div>`
  : d.user ? html`<form class="coupon" data-form="coupon" novalidate><div><input name="coupon_code" placeholder="Promo code" aria-label="Promo code" maxlength="40" aria-describedby="e-coupon_code"><p class="field-error" id="e-coupon_code" role="alert"></p></div><button class="btn btn-outline btn-sm" type="submit">Apply</button></form>`
  : html`<p class="hint">Sign in at checkout to use a promo code.</p>`}
${summaryLines({ sub, disc, fee, total: sub - disc + fee })}<p class="hint">Delivery fee applies to home delivery only. Pickup is free.</p>
<a class="btn btn-primary btn-block" href="checkout.html" style="margin-top:12px">Checkout →</a>`)}</div>`;
    }
  },

  "buyer-checkout": {
    title: () => "Complete your order", sub: () => "Choose delivery or pickup, then pay.",
    load: async ({ api }) => {
      const [config, me] = await Promise.all([api.get("/config"), api.get("/auth/me")]);
      const notes = await syncCart(api);
      let promo = null;
      if (coupon.code() && cart.count()) { try { promo = await api.post("/orders/coupon/check", { code: coupon.code(), subtotal: cart.subtotal() }); } catch { coupon.clear(); } }
      return { config, user: me.user, notes, promo, loc: userLocation.get() };
    },
    render: (d) => {
      if (!cart.count()) return panel("Checkout", html`${d.notes.map((n) => notice(n, ""))}${empty("🛒", "Nothing to check out", "Your cart is empty.", btn("Explore kitchens", "stores.html", "btn-primary"))}`);
      const sub = cart.subtotal(), disc = d.promo?.discount || 0, fee = feeFor(d.config, sub, true), items = cart.get();
      const opt = (n, v, t, desc, c) => html`<label class="choice"><input type="radio" name="${n}" value="${v}" ${c ? raw("checked") : ""}><b>${t}</b><span>${desc}</span></label>`;
      return html`${d.notes.map((n) => notice(n, ""))}
<form id="checkout" class="two-col" data-form="checkout" novalidate data-sub="${sub}" data-disc="${disc}" data-fee="${d.config.delivery_fee}" data-free="${d.config.free_delivery_over}">
<div>${panel("Delivery & payment", html`${formError()}<div class="choices">${opt("order_type", "HOME_DELIVERY", "🛵 Home delivery", fee ? `${taka(d.config.delivery_fee)} fee` : "Free", true)}${opt("order_type", "SELF_PICKUP", "🛍 Self pickup", "Free · collect from the kitchen", false)}</div>
<div id="addr-wrap">${field({ label: "Delivery address", name: "delivery_address", rows: 3, value: d.user.default_address || "", placeholder: "House, road, area", required: true, autocomplete: "street-address", hint: d.loc ? `We’ll check this kitchen delivers to ${d.loc.label}.` : "Tip: set your location so we can confirm the kitchen delivers to you." })}</div>
${field({ label: "Note for the kitchen (optional)", name: "note", placeholder: "e.g. less spicy, call on arrival", attrs: 'maxlength="300"' })}
<div class="field"><span>Payment method</span></div><div class="choices">${d.config.payment_methods.map((p, i) => opt("payment_method", p.name, p.name, p.type === "COD" ? "Pay when you receive" : "Send money, then enter the transaction ID", i === 0))}</div><p class="field-error" id="e-payment_method" role="alert"></p>
${d.config.payment_methods.filter((p) => p.type === "WALLET").map((p) => html`<div class="wallet-info" data-wallet="${p.name}" hidden>Send <b class="js-total">${taka(sub - disc + fee)}</b> via ${p.name} <b>Send Money</b> to <b>${p.account}</b>, then enter the transaction ID below. The kitchen starts cooking once you place the order; an admin verifies the payment.</div>`)}
<div id="trx-wrap" hidden>${field({ label: "Transaction ID", name: "transaction_ref", placeholder: "e.g. 9H7K2LM4QP", attrs: 'maxlength="20" autocomplete="off"' })}</div>`)}</div>
${panel(`Order summary · ${cart.storeName()}`, html`${items.map((i) => html`<div class="summary-line"><span>${i.qty}× ${i.name}</span><span>${taka(i.qty * i.price)}</span></div>`)}${summaryLines({ sub, disc, fee, total: sub - disc + fee })}${d.promo ? html`<p class="hint">Promo ${d.promo.code} applied.</p>` : ""}
<button type="submit" class="btn btn-primary btn-block" style="margin-top:12px">Place order</button><a class="btn btn-outline btn-block" href="cart.html" style="margin-top:8px">Back to cart</a>`)}</form>`;
    },
    change: (e, ctx) => {
      const form = document.querySelector("#checkout");
      if (!form || !["order_type", "payment_method"].includes(e.target.name)) return;
      const home = form.elements.order_type.value === "HOME_DELIVERY";
      const sub = +form.dataset.sub, disc = +form.dataset.disc, fee = home && sub < +form.dataset.free ? +form.dataset.fee : 0;
      document.querySelector("#fee").textContent = fee ? taka(fee) : "Free";
      document.querySelector("#total").textContent = taka(sub - disc + fee);
      document.querySelectorAll(".js-total").forEach((n) => (n.textContent = taka(sub - disc + fee)));
      document.querySelector("#addr-wrap").hidden = !home;
      const pay = form.elements.payment_method.value;
      document.querySelectorAll("[data-wallet]").forEach((w) => (w.hidden = w.dataset.wallet !== pay));
      document.querySelector("#trx-wrap").hidden = !document.querySelector(`[data-wallet="${CSS.escape(pay)}"]`);
      void ctx;
    }
  },

  "buyer-orders": {
    title: () => "Your orders", sub: () => "Everything you’ve ordered, in one place.",
    load: ({ api }) => api.get("/orders"),
    render: (orders) => panel("Order history", orders.length ? html`${toolbar("Search orders", ["PENDING", "ACCEPTED", "PREPARING", "READY", "ON_THE_WAY", "COMPLETED", "CANCELLED", "REJECTED"])}${table(["Order", "Kitchen", "Items", "Type", "Total", "Placed", "Status", ""],
      orders.map((o) => [o.order_code, o.store_name, html`<span class="clamp-1">${itemsText(o)}</span>`, orderTypeLabel(o.order_type), taka(o.total_amount), dateTime(o.created_at), statusTag(o.order_status),
        html`<span class="row-actions">${btn(ACTIVE.includes(o.order_status) ? "Track" : "View", `track-order.html?id=${o.order_id}`)}${o.order_status === "COMPLETED" && !o.reviewed ? btn("Review", "reviews.html", "btn-outline") : ""}</span>`]))}`
      : empty("🧾", "No orders yet", "Your orders will appear here after you place one.", btn("Explore kitchens", "stores.html", "btn-primary")))
  },

  "buyer-track-order": {
    title: () => "Track your order", sub: () => "Follow preparation, pickup and delivery.",
    poll: { every: 15000, while: (d) => d.order && !new CustomerOrder({ type: d.order.order_type, status: d.order.order_status }).isFinal },
    load: async ({ api, query }) => {
      let id = query.get("id");
      if (!id) { const list = await api.get("/orders"); if (!list.length) return { order: null }; id = list[0].order_id; }
      return { order: await api.get(`/orders/${encodeURIComponent(id)}`) };
    },
    init: (ctx) => { if (ctx.query.get("new") === "1" && !sessionStorage.getItem("hb_new_shown")) { sessionStorage.setItem("hb_new_shown", "1"); ctx.toast("Order placed! The kitchen has been notified 🎉", "success"); } },
    render: ({ order: o }) => {
      if (!o) return panel("Order progress", empty("🧾", "No orders to track", "Place an order and it will show up here.", btn("Explore kitchens", "stores.html", "btn-primary")));
      const co = CustomerOrder.fromApi(o), home = co.isHomeDelivery, closed = ["REJECTED", "CANCELLED"].includes(o.order_status);
      return html`<div class="two-col"><div>${panel(`Order ${o.order_code}`, html`${closed ? notice(o.order_status === "REJECTED" ? "The kitchen couldn’t take this order." : "This order was cancelled.", "error") : steps(co.steps, co.stepIndex)}
<p class="muted small">Placed ${dateTime(o.created_at)} · ${orderTypeLabel(o.order_type)}</p>
${o.rider_name ? html`<div class="notice info">🛵 <b>${o.rider_name}</b> is your rider${o.rider_phone ? html` · <a href="tel:${o.rider_phone}"><b>${o.rider_phone}</b></a>` : ""}${o.rider_location ? html` · <a href="${mapsLink(o.rider_location.latitude, o.rider_location.longitude)}" target="_blank" rel="noopener noreferrer"><b>See on map</b></a> <span class="muted">(updated ${timeAgo(o.rider_location.recorded_at)})</span>` : ""}</div>` : home && o.order_status === "READY" ? notice("Your food is ready. Waiting for a rider to pick it up.", "info") : ""}
${o.order_status === "PENDING" ? html`<button class="btn btn-danger btn-sm" data-action="cancel-order" data-id="${o.order_id}" type="button">Cancel order</button>` : ""}
${o.order_status === "COMPLETED" && !o.reviewed ? btn("Leave a review ★", "reviews.html", "btn-primary") : ""}`)}
<details class="panel"><summary><b>Report a problem with this order</b></summary><form data-form="complaint" novalidate>${formError()}<input type="hidden" name="order_id" value="${o.order_id}">${field({ label: "Subject", name: "subject", required: true, attrs: 'maxlength="180"' })}${field({ label: "What went wrong?", name: "description", rows: 3, required: true, attrs: 'maxlength="2000"' })}<button class="btn btn-outline btn-sm" type="submit">Send to support</button></form></details></div>
${panel("Details", html`<div class="summary-line"><span>Kitchen</span><span>${o.store_name}</span></div>
${o.items.map((i) => html`<div class="summary-line"><span>${i.quantity}× ${i.food_name}</span><span>${taka(i.line_total)}</span></div>`)}
<div class="summary-line"><span>Subtotal</span><span>${taka(o.subtotal)}</span></div>${o.discount_amount ? html`<div class="summary-line"><span>Discount${o.coupon_code ? ` (${o.coupon_code})` : ""}</span><span>−${taka(o.discount_amount)}</span></div>` : ""}
<div class="summary-line"><span>Delivery fee</span><span>${o.delivery_fee ? taka(o.delivery_fee) : "Free"}</span></div><div class="summary-line total"><span>Total</span><span>${taka(o.total_amount)}</span></div>
<div class="summary-line"><span>Payment</span><span>${o.payment_method} · ${statusTag(o.payment_status)}</span></div>
<div class="summary-line"><span>${home ? "Deliver to" : "Collect from"}</span><span style="text-align:right">${home ? o.delivery_address : [o.store_address, o.store_area].filter(Boolean).join(", ")}</span></div>
<a class="btn btn-outline btn-block" href="orders.html" style="margin-top:12px">Back to orders</a>`)}</div>`;
    }
  },

  "buyer-reviews": {
    title: () => "Your reviews", sub: () => "Feedback helps home kitchens improve.",
    load: ({ api }) => api.get("/reviews/mine"),
    render: (d) => html`${d.awaiting.length ? panel("Waiting for your review", d.awaiting.map((o) => html`<form class="review-form" data-form="review" novalidate><input type="hidden" name="order_id" value="${o.order_id}"><div class="grow"><b>${o.store_name}</b> <span class="muted small">· Order ${o.order_code}</span>
<fieldset class="rating" aria-label="Rating">${[5, 4, 3, 2, 1].map((n) => html`<input type="radio" id="r-${o.order_id}-${n}" name="rating" value="${n}"><label for="r-${o.order_id}-${n}" title="${n} star${n > 1 ? "s" : ""}">★</label>`)}</fieldset><p class="field-error" id="e-rating" role="alert"></p>
<div class="field"><input name="comment" placeholder="How was the food? (optional)" maxlength="1000" aria-label="Comment"></div></div><button class="btn btn-primary btn-sm" type="submit">Submit</button></form>`)) : ""}
${panel("Your feedback", d.reviews.length ? d.reviews.map((r) => html`<div class="list-item"><div class="grow"><b>${r.store_name}</b> <span class="accent">${stars(r.rating)}</span><p>${r.comment || "No comment."}</p></div><span class="small muted">${timeAgo(r.created_at)}</span></div>`) : empty("⭐", "No reviews yet", "After an order is completed, you can rate the kitchen here."))}`
  }
};

/* ---------- actions & forms ---------- */
export const buyerActions = {
  "add-cart": ({ el, ctx }) => {
    const { store, foods } = ctx.data;
    const food = foods.find((f) => f.food_id === Number(el.dataset.id));
    try { cart.add(food, store); }
    catch (err) {
      if (err instanceof CartStoreConflict) {
        if (!confirm(`${err.message} Start a new cart with ${store.store_name}?`)) return;
        cart.replaceWith(food, store);
      } else return ctx.toast(err.message, "error");
    }
    ctx.cartChanged(el);
  },
  qty: ({ el, ctx }) => { cart.change(Number(el.dataset.id), Number(el.dataset.d)); ctx.cartChanged(); },
  remove: ({ el, ctx }) => { cart.remove(Number(el.dataset.id)); ctx.cartChanged(); },
  "clear-cart": ({ ctx }) => { if (confirm("Remove everything from your cart?")) { cart.clear(); coupon.clear(); ctx.cartChanged(); } },
  "coupon-remove": ({ ctx }) => { coupon.clear(); ctx.reload({ quiet: true }); },
  "cancel-order": async ({ el, ctx }) => {
    if (!confirm("Cancel this order? The kitchen hasn’t started on it yet.")) return;
    await ctx.api.post(`/orders/${el.dataset.id}/cancel`);
    ctx.toast("Order cancelled.", "success");
    ctx.reload({ quiet: true });
  }
};

export const buyerForms = {
  "store-search": ({ values, ctx }) => {
    const p = new URLSearchParams(location.search);
    for (const k of ["q", "radius"]) { if (values[k]) p.set(k, values[k]); else p.delete(k); }
    location.href = `${location.pathname}?${p}`;
    void ctx;
  },
  coupon: async ({ values, ctx }) => {
    const code = (values.coupon_code || "").toUpperCase();
    if (!code) throw new FormErrors({ coupon_code: "Enter a promo code." });
    await ctx.api.post("/orders/coupon/check", { code, subtotal: cart.subtotal() });
    coupon.set(code);
    ctx.reload({ quiet: true });
  },
  checkout: async ({ values, ctx }) => {
    const home = values.order_type === "HOME_DELIVERY";
    const wallet = ctx.data.config.payment_methods.find((p) => p.name === values.payment_method)?.type === "WALLET";
    check(values, {
      delivery_address: (v) => (home && String(v).trim().length < 8 ? "Enter a full delivery address (house, road, area)." : ""),
      payment_method: (v) => (v ? "" : "Choose a payment method."),
      transaction_ref: (v) => (wallet && !/^[A-Za-z0-9]{6,20}$/.test(v) ? "Enter the transaction ID from your payment (6–20 letters or numbers)." : "")
    });
    const loc = userLocation.get();
    const order = await ctx.api.post("/orders", {
      items: cart.get().map((i) => ({ food_id: i.id, quantity: i.qty })), order_type: values.order_type, delivery_address: home ? values.delivery_address : undefined,
      latitude: home && loc ? loc.lat : undefined, longitude: home && loc ? loc.lng : undefined, payment_method: values.payment_method, transaction_ref: wallet ? values.transaction_ref : undefined,
      coupon_code: coupon.code() || undefined, note: values.note || undefined
    });
    cart.clear(); coupon.clear();
    location.href = `track-order.html?id=${order.order_id}&new=1`;
  },
  complaint: async ({ values, form, ctx }) => {
    check(values, { subject: rules.min(4, "Give your complaint a short subject."), description: rules.min(10, "Please describe the problem (at least 10 characters).") });
    await ctx.api.post("/complaints", { order_id: Number(values.order_id), subject: values.subject, description: values.description });
    form.reset();
    ctx.toast("Thanks — our team will look into it.", "success");
  },
  review: async ({ values, ctx }) => {
    check(values, { rating: (v) => (v ? "" : "Choose a star rating.") });
    await ctx.api.post("/reviews", { order_id: Number(values.order_id), rating: Number(values.rating), comment: values.comment });
    ctx.toast("Thanks for your review!", "success");
    ctx.reload({ quiet: true });
  }
};
