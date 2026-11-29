import { html } from "../lib/html.js";
import { field, formError } from "../lib/forms.js";
import { check, rules } from "../lib/validators.js";
import { taka, dateTime, statusTag, orderTypeLabel, num } from "../lib/format.js";
import { userLocation } from "../services/location.js";
import { CustomerOrder } from "../models/CustomerOrder.js";
import { panel, btn, empty, notice, statsGrid, table, toolbar, steps, toggle, bars, action } from "./ui.js";
import { foodCard } from "./cards.js";

const itemsText = (o) => o.items.map((i) => `${i.quantity}× ${i.food_name}`).join(", ");
const setupCta = btn("Set up your kitchen", "store.html", "btn-primary");
const needStore = (what) => panel(what, empty("🏪", "Set up your kitchen first", "Add your kitchen details and location before you can use this page.", setupCta));

/** The next step a kitchen may take on an order (mirrors backend/src/utils/orderflow.js). */
function orderActions(o) {
  const mv = (to, text, cls = "btn-primary") => action(text, "order-status", { id: o.order_id, to }, cls);
  switch (o.order_status) {
    case "PENDING": return html`<span class="row-actions">${mv("ACCEPTED", "Accept")}${mv("REJECTED", "Decline", "btn-outline")}</span>`;
    case "ACCEPTED": return mv("PREPARING", "Start preparing");
    case "PREPARING": return mv("READY", "Mark ready");
    case "READY": return o.order_type === "SELF_PICKUP" ? mv("COMPLETED", "Customer collected") : html`<span class="muted small">${o.rider_name ? `Rider ${o.rider_name} is coming` : "Waiting for a rider"}</span>`;
    default: return "";
  }
}

export const sellerPages = {
  "seller-dashboard": {
    title: () => "Your kitchen today", sub: () => "A quick view of orders and sales.",
    poll: { every: 30000, while: () => true },
    load: async ({ api }) => { const [dash, orders] = await Promise.all([api.get("/dashboard"), api.get("/orders")]); return { dash, orders }; },
    render: ({ dash, orders }) => {
      if (!dash.store) return panel("Welcome to HomeBite", html`<p class="muted" style="margin-top:0">You’re three steps from your first order:</p>${steps(["Add your kitchen details and location", "Add the dishes you cook", "Admin reviews and approves your kitchen"], 0)}${setupCta}`);
      const st = dash.store;
      const pending = orders.filter((o) => o.order_status === "PENDING"), working = orders.filter((o) => ["ACCEPTED", "PREPARING", "READY"].includes(o.order_status));
      return html`${st.approval_status === "PENDING" ? notice("Your kitchen is waiting for admin approval. Customers can’t see it yet.", "") : st.approval_status === "REJECTED" ? notice("Your kitchen wasn’t approved. Update your details and resubmit from Kitchen settings.", "error") : ""}
${dash.verification_status === "PENDING" ? notice("Your seller account is awaiting verification by an admin.", "info") : ""}
${statsGrid([["New orders", dash.new_orders, "Need your response"], ["In progress", dash.preparing + dash.ready, "Preparing or ready"], ["Dishes listed", dash.food_items, st.is_open ? "Kitchen open" : "Kitchen closed"], ["This month", taka(dash.month_sales), "Completed orders"]])}
<div class="two-col">${panel("New orders", pending.length ? pending.map((o) => html`<div class="list-item"><div class="grow"><b>${o.order_code}</b><p>${o.buyer_name} · ${orderTypeLabel(o.order_type)} · ${itemsText(o)} · ${taka(o.total_amount)}</p></div>${orderActions(o)}</div>`) : html`<p class="muted">No new orders right now.</p>`, btn("All orders", "orders.html", "btn-outline"))}
${panel("Being prepared", working.length ? working.map((o) => html`<div class="list-item"><div class="grow"><b>${o.order_code}</b><p>${itemsText(o)}</p></div>${statusTag(o.order_status)}${orderActions(o)}</div>`) : html`<p class="muted">Nothing in progress.</p>`)}</div>`;
    }
  },

  "seller-orders": {
    title: () => "Manage orders", sub: () => "Accept, prepare and hand over orders.",
    poll: { every: 30000, while: () => true },
    load: ({ api }) => api.get("/orders"),
    render: (orders) => panel("Orders", orders.length ? html`${toolbar("Search orders", ["PENDING", "ACCEPTED", "PREPARING", "READY", "COMPLETED", "REJECTED", "CANCELLED"])}${table(["Order", "Buyer", "Items", "Type", "Total", "Placed", "Status", "Action"],
      orders.map((o) => [html`<a class="accent" href="order-details.html?id=${o.order_id}">${o.order_code}</a>`, o.buyer_name, html`<span class="clamp-1">${itemsText(o)}</span>`, orderTypeLabel(o.order_type), taka(o.total_amount), dateTime(o.created_at), statusTag(o.order_status), orderActions(o)]))}`
      : empty("🧾", "No orders yet", "Orders from customers will appear here."))
  },

  "seller-order-details": {
    title: () => "Order details", sub: () => "Prepare the order and hand it over.",
    load: ({ api, query }) => api.get(`/orders/${encodeURIComponent(query.get("id") || 0)}`),
    render: (o) => {
      const co = CustomerOrder.fromApi(o), closed = ["REJECTED", "CANCELLED"].includes(o.order_status), home = co.isHomeDelivery;
      const labels = home ? ["Placed", "Accepted", "Preparing", "Ready for rider", "Delivered"] : ["Placed", "Accepted", "Preparing", "Ready for pickup", "Collected"];
      const idx = { PENDING: 0, ACCEPTED: 1, PREPARING: 2, READY: 3, ON_THE_WAY: 3, COMPLETED: 5 }[o.order_status] ?? 0;
      return html`<div class="two-col">${panel("Preparation workflow", html`${closed ? notice(`This order was ${o.order_status.toLowerCase()}.`, "error") : steps(labels, idx)}${orderActions(o)}${home && o.order_status === "ON_THE_WAY" ? notice("The rider has picked this up and is on the way.", "info") : ""}`)}
${panel(`Order ${o.order_code}`, html`<div class="summary-line"><span>Buyer</span><span>${o.buyer_name}</span></div><div class="summary-line"><span>Phone</span><span><a href="tel:${o.contact_phone}">${o.contact_phone}</a></span></div>
<div class="summary-line"><span>Type</span><span>${orderTypeLabel(o.order_type)}</span></div>${home ? html`<div class="summary-line"><span>Address</span><span style="text-align:right">${o.delivery_address}</span></div>` : ""}
${o.items.map((i) => html`<div class="summary-line"><span>${i.quantity}× ${i.food_name}</span><span>${taka(i.line_total)}</span></div>`)}
<div class="summary-line total"><span>Total</span><span>${taka(o.total_amount)}</span></div><div class="summary-line"><span>Payment</span><span>${o.payment_method} · ${statusTag(o.payment_status)}</span></div>
${o.note ? notice(`Customer note: ${o.note}`, "info") : ""}`)}</div>`;
    }
  },

  "seller-foods": {
    title: () => "Food & categories", sub: () => "Create and maintain your menu.",
    load: async ({ api }) => { const [foods, categories, s] = await Promise.all([api.get("/seller/foods"), api.get("/categories"), api.get("/seller/store")]); return { foods, categories, store: s.store }; },
    render: (d) => {
      if (!d.store) return needStore("Your menu");
      return html`${panel("Add a dish", html`<form data-form="food" id="food-form" novalidate>${formError()}<input type="hidden" name="food_id" value="">
<div class="form-row">${field({ label: "Dish name", name: "food_name", required: true, attrs: 'maxlength="150"' })}${field({ label: "Category", name: "category_id", required: true, options: [["", "Choose…"], ...d.categories.map((c) => [c.category_id, `${c.emoji} ${c.category_name}`])] })}</div>
<div class="form-row">${field({ label: "Price (৳)", name: "price", type: "number", required: true, attrs: 'min="1" step="1" inputmode="decimal"' })}${field({ label: "Original price (৳, optional)", name: "old_price", type: "number", attrs: 'min="1" step="1"', hint: "Shown struck-through to highlight a discount." })}</div>
<div class="form-row">${field({ label: "Preparation time", name: "prep_time", placeholder: "e.g. 30 min", attrs: 'maxlength="50"' })}<label class="check" style="align-self:end"><input type="checkbox" name="popular"><span>Mark as popular</span></label></div>
${field({ label: "Description", name: "description", rows: 2, attrs: 'maxlength="500"' })}
<div class="row-actions"><button class="btn btn-primary" type="submit" id="food-submit">Add dish</button><button class="btn btn-outline" type="button" data-action="food-cancel" hidden id="food-cancel">Cancel edit</button></div></form>`)}
${d.foods.length ? html`${toolbar("Search your menu")}<div class="card-grid">${d.foods.map((f) => foodCard(f, { mode: "seller" }))}</div>` : empty("🍲", "No dishes yet", "Add your first dish above. It will appear to customers once your kitchen is approved.")}`;
    }
  },

  "seller-availability": {
    title: () => "Availability", sub: () => "Control what customers can order right now.",
    load: async ({ api }) => { const [foods, s] = await Promise.all([api.get("/seller/foods"), api.get("/seller/store")]); return { foods, store: s.store }; },
    render: ({ foods, store }) => !store ? needStore("Availability") : html`${panel("Kitchen status", html`<div class="list-item" style="padding:0;border:0"><div class="grow"><b>${store.is_open ? "Open for orders" : "Closed"}</b><p>Close your kitchen to pause all new orders.</p></div>${toggle(Boolean(store.is_open), "Kitchen open", 'data-action="toggle-open"')}</div>`)}
${panel("Dishes", foods.length ? foods.map((f) => html`<div class="list-item" data-item><div class="cart-emoji" aria-hidden="true">${f.emoji || "🍽"}</div><div class="grow"><b>${f.food_name}</b><p>${taka(f.price)}</p></div>${statusTag(f.available ? "AVAILABLE" : "UNAVAILABLE")}${toggle(f.available, `Available: ${f.food_name}`, `data-action="toggle-avail" data-id="${f.food_id}"`)}</div>`) : empty("🍲", "No dishes yet", "Add dishes first.", btn("Add dishes", "foods.html", "btn-primary")))}`
  },

  "seller-store": {
    title: () => "Kitchen settings", sub: () => "How customers find and reach your kitchen.",
    load: ({ api }) => api.get("/seller/store"),
    render: ({ store: s, verification_status: v }) => html`${!s ? notice("Customers see your kitchen only after an admin approves it. Add accurate details and your exact location.", "info") : ""}
${panel("Kitchen information", html`<form data-form="store" novalidate>${formError()}
<div class="status-line">${s ? statusTag(s.approval_status) : ""} ${v ? html`<span class="muted small">Seller account: ${statusTag(v)}</span>` : ""}</div>
${field({ label: "Kitchen name", name: "store_name", value: s?.store_name || "", required: true, attrs: 'maxlength="150"' })}
${field({ label: "About your kitchen", name: "description", rows: 3, value: s?.description || "", required: true, hint: "What do you cook? What makes it special? (20+ characters)", attrs: 'maxlength="1000"' })}
<div class="form-row">${field({ label: "Neighbourhood / area", name: "area", value: s?.area || "", required: true, placeholder: "e.g. Dhanmondi" })}${field({ label: "Delivery radius (km)", name: "delivery_radius_km", type: "number", value: s?.delivery_radius_km ?? 8, required: true, attrs: 'min="1" max="30" step="0.5"' })}</div>
${field({ label: "Pickup address", name: "address", value: s?.address || "", required: true, placeholder: "House, road, area" })}
<div class="field"><span>Kitchen location <i class="req">*</i></span><div class="row-actions"><button class="btn btn-outline btn-sm" type="button" data-action="store-geolocate">📍 Use my current location</button><span class="small muted" id="geo-text">${s?.latitude != null ? `Saved: ${Number(s.latitude).toFixed(5)}, ${Number(s.longitude).toFixed(5)}` : "Stand in your kitchen and tap the button so buyers nearby can find you."}</span></div>
<input type="hidden" name="latitude" value="${s?.latitude ?? ""}"><input type="hidden" name="longitude" value="${s?.longitude ?? ""}"><p class="field-error" id="e-latitude" role="alert"></p></div>
<button class="btn btn-primary" type="submit">${s ? "Save changes" : "Submit for approval"}</button></form>`)}`
  },

  "seller-reports": {
    title: () => "Sales reports", sub: () => "Completed orders and sales for your kitchen.",
    load: ({ api, query }) => api.get("/seller/reports", { days: [7, 30, 90].includes(Number(query.get("days"))) ? query.get("days") : 7 }),
    render: (r) => {
      const days = r.period_days || 7;
      return html`<div class="chips">${[7, 30, 90].map((n) => html`<a class="chip ${n === days ? "on" : ""}" href="reports.html?days=${n}">Last ${n} days</a>`)}</div>
${statsGrid([["Sales", taka(r.totals.sales), `Last ${days} days`], ["Completed orders", num(r.totals.orders), ""], ["Average order", taka(r.totals.average), ""], ["Rating", r.review_count ? `${Number(r.rating).toFixed(1)}★` : "—", `${r.review_count} review${r.review_count === 1 ? "" : "s"}`]])}
${r.days.length ? panel("Sales by day", days <= 30 ? bars(r.days.map((d) => ({ ...d, label: String(d.day).slice(8, 10) })), "sales", "label", taka) : html`<p class="muted">Chart shown for up to 30 days.</p>`, html`<button class="btn btn-outline btn-sm" data-action="export-csv" type="button">Export CSV</button>`) : panel("Sales by day", empty("📊", "No completed orders in this period", "Sales appear here once orders are completed."))}
${r.top_items?.length ? panel("Top dishes", table(["Dish", "Sold"], r.top_items.map((t) => [t.food_name, num(t.sold)]))) : ""}`;
    }
  }
};

export const sellerActions = {
  "order-status": async ({ el, ctx }) => {
    const to = el.dataset.to;
    if (to === "REJECTED" && !confirm("Decline this order? The customer will be notified.")) return;
    await ctx.api.post(`/orders/${el.dataset.id}/status`, { status: to });
    ctx.toast("Order updated.", "success");
    ctx.reload({ quiet: true });
  },
  "toggle-avail": async ({ el, ctx }) => {
    try { await ctx.api.patch(`/seller/foods/${el.dataset.id}/availability`, { available: el.checked }); ctx.reload({ quiet: true }); }
    catch (e) { el.checked = !el.checked; throw e; }
  },
  "toggle-open": async ({ el, ctx }) => {
    try { await ctx.api.patch("/seller/store/open", { is_open: el.checked }); ctx.toast(el.checked ? "Kitchen is open for orders." : "Kitchen closed. No new orders.", "success"); ctx.reload({ quiet: true }); }
    catch (e) { el.checked = !el.checked; throw e; }
  },
  "edit-food": ({ el, ctx }) => {
    const f = ctx.data.foods.find((x) => x.food_id === Number(el.dataset.id)), form = document.querySelector("#food-form");
    form.food_id.value = f.food_id; form.food_name.value = f.food_name; form.category_id.value = f.category_id ?? ""; form.price.value = f.price;
    form.old_price.value = f.old_price ?? ""; form.prep_time.value = f.prep_time ?? ""; form.description.value = f.description ?? ""; form.popular.checked = f.popular;
    document.querySelector("#food-submit").textContent = "Save dish"; document.querySelector("#food-cancel").hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "center" }); form.food_name.focus({ preventScroll: true });
  },
  "food-cancel": ({ ctx }) => ctx.reload({ quiet: true }),
  "remove-food": async ({ el, ctx }) => {
    if (!confirm("Remove this dish from your menu? Past orders keep their history.")) return;
    await ctx.api.del(`/seller/foods/${el.dataset.id}`);
    ctx.toast("Dish removed.", "success");
    ctx.reload({ quiet: true });
  },
  "store-geolocate": async ({ el, ctx }) => {
    el.disabled = true;
    try {
      const p = await userLocation.detect();
      const f = el.closest("form");
      f.latitude.value = p.lat.toFixed(7); f.longitude.value = p.lng.toFixed(7);
      document.querySelector("#geo-text").textContent = `Location set: ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} ✓`;
      document.querySelector("#e-latitude").textContent = "";
    } catch (e) { ctx.toast(e.message, "error"); } finally { el.disabled = false; }
  },
  "export-csv": ({ ctx }) => {
    const rows = [["Date", "Orders", "Sales (BDT)"], ...ctx.data.days.map((d) => [String(d.day).slice(0, 10), d.orders, d.sales])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "homebite-sales.csv" }).click();
    URL.revokeObjectURL(url);
  }
};

export const sellerForms = {
  food: async ({ values, ctx }) => {
    check(values, { food_name: rules.min(2, "Dish name must be at least 2 characters."), category_id: (v) => (v ? "" : "Choose a category."), price: rules.price,
      old_price: (v, all) => (v && !(Number(v) > Number(all.price)) ? "Original price must be higher than the current price." : "") });
    const body = { food_name: values.food_name, category_id: Number(values.category_id), price: Number(values.price), old_price: values.old_price || null, prep_time: values.prep_time, description: values.description, popular: values.popular };
    if (values.food_id) await ctx.api.put(`/seller/foods/${values.food_id}`, body); else await ctx.api.post("/seller/foods", body);
    ctx.toast(values.food_id ? "Dish updated." : "Dish added.", "success");
    ctx.reload({ quiet: true });
  },
  store: async ({ values, ctx }) => {
    check(values, { store_name: rules.min(3, "Kitchen name must be at least 3 characters."), description: rules.min(20, "Describe your kitchen in at least 20 characters."),
      area: rules.min(2, "Enter your neighbourhood."), address: rules.min(8, "Enter the pickup address."),
      latitude: (v) => (v ? "" : "Tap “Use my current location” so nearby buyers can find you."),
      delivery_radius_km: (v) => (Number(v) >= 1 && Number(v) <= 30 ? "" : "Radius must be between 1 and 30 km.") });
    await ctx.api.put("/seller/store", { ...values, delivery_radius_km: Number(values.delivery_radius_km) });
    ctx.toast("Kitchen saved. An admin will review it if it’s new.", "success");
    ctx.reload({ quiet: true });
  }
};
