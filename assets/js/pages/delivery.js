import { html, raw } from "../lib/html.js";
import { taka, dateTime, statusTag, num } from "../lib/format.js";
import { userLocation } from "../services/location.js";
import { panel, btn, empty, notice, statsGrid, table, steps, toggle, action } from "./ui.js";

const mapLink = (addr) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;
const cod = (j) => (j.payment_method === "Cash on Delivery" && j.payment_status !== "PAID" ? html`<span class="tag warning">Collect ${taka(j.total_amount)} cash</span>` : "");

const requestList = (reqs) => reqs.length ? reqs.map((r) => html`<div class="list-item"><div class="cart-emoji" aria-hidden="true">📦</div><div class="grow"><b>${r.order_code} · earn ${taka(r.rider_earning)}</b><p>Pick up: ${r.store_name}, ${r.store_area || r.store_address || ""}<br>Drop-off: ${r.delivery_address}</p>${cod(r)}</div>${action("Accept", "accept-delivery", { id: r.delivery_id })}</div>`)
  : html`<p class="muted">No deliveries are waiting. New requests appear when kitchens mark orders ready.</p>`;

let timer = null;
const stopSharing = () => { clearInterval(timer); timer = null; };

export const deliveryPages = {
  "delivery-dashboard": {
    title: () => "Ready to deliver?", sub: () => "Go online to receive home-delivery requests.",
    poll: { every: 20000, while: () => true },
    load: async ({ api }) => { const [dash, reqs] = await Promise.all([api.get("/dashboard"), api.get("/delivery/requests")]); return { dash, reqs }; },
    render: ({ dash, reqs }) => html`${panel("Availability", html`<div class="list-item" style="padding:0;border:0"><div class="grow"><b>${dash.is_available ? "You’re online" : "You’re offline"}</b><p>${dash.is_available ? "You can see and accept delivery requests." : "Go online to see delivery requests."}</p></div>${toggle(dash.is_available, "Online", 'data-action="toggle-online"')}</div>`)}
${statsGrid([["Open requests", dash.open_requests, "Waiting for a rider"], ["Active deliveries", dash.active_deliveries, "In progress"], ["Completed", num(dash.completed), "All-time"], ["Earnings", taka(dash.earnings), "From completed deliveries"]])}
${panel("Available requests", reqs.online ? requestList(reqs.requests) : html`<p class="muted">Go online to see requests.</p>`, btn("Open requests", "requests.html", "btn-outline"))}`
  },
  "delivery-requests": {
    title: () => "Delivery requests", sub: () => "Home-delivery orders that are ready for pickup.",
    poll: { every: 15000, while: () => true },
    load: ({ api }) => api.get("/delivery/requests"),
    render: (r) => panel("Available requests", r.online ? requestList(r.requests) : empty("🛵", "You’re offline", "Go online from your dashboard to see requests.", btn("Go to dashboard", "dashboard.html", "btn-primary")))
  },
  "delivery-active": {
    title: () => "Your active delivery", sub: () => "Pick up, deliver and share your location.",
    poll: { every: 20000, while: () => true },
    load: ({ api }) => api.get("/delivery/mine"),
    render: (jobs) => {
      if (!jobs.length) { stopSharing(); return panel("Active delivery", empty("🛵", "No active delivery", "Accept a request to start.", btn("View requests", "requests.html", "btn-primary"))); }
      const j = jobs[0], picked = j.delivery_status === "ON_THE_WAY", ready = j.order_status === "READY";
      return html`<div class="two-col">${panel(`Order ${j.order_code}`, html`${steps(["Pick up at the kitchen", "On the way to buyer", "Delivered"], picked ? 1 : 0)}
${!picked && !ready ? notice("The kitchen is still preparing this order. You can pick up once it’s marked ready.", "") : ""}
<div class="row-actions">${picked ? action("Mark delivered", "rider-step", { id: j.delivery_id, step: "deliver" }) : raw(action("Picked up the food", "rider-step", { id: j.delivery_id, step: "pickup" }).toString().replace("<button", ready ? "<button" : "<button disabled"))}</div>${cod(j)}`)}
${panel("Route", html`<div class="summary-line"><span>Pickup</span><span style="text-align:right">${j.store_name}<br><a class="accent" target="_blank" rel="noopener noreferrer" href="${mapLink(`${j.store_name} ${j.store_address || j.store_area || ""}`)}">Open in maps</a></span></div>
<div class="summary-line"><span>Drop-off</span><span style="text-align:right">${j.delivery_address}<br><a class="accent" target="_blank" rel="noopener noreferrer" href="${mapLink(j.delivery_address)}">Open in maps</a></span></div>
<div class="summary-line"><span>Buyer</span><span>${j.buyer_name} · <a href="tel:${j.contact_phone}">${j.contact_phone}</a></span></div><div class="summary-line"><span>You earn</span><span>${taka(j.rider_earning)}</span></div>
<div class="list-item"><div class="grow"><b>Share live location</b><p>Updates the buyer every 20 seconds while this page is open.</p></div>${toggle(Boolean(timer), "Share location", `data-action="toggle-sharing" data-id="${j.delivery_id}"`)}</div>`)}</div>`;
    }
  },
  "delivery-history": {
    title: () => "Delivery history", sub: () => "Your completed and cancelled jobs.",
    load: ({ api }) => api.get("/delivery/mine", { status: "history" }),
    render: (rows) => panel("Past deliveries", rows.length ? table(["Order", "From", "To", "Earned", "Completed", "Status"], rows.map((r) => [r.order_code, r.store_name, r.delivery_address, r.delivery_status === "DELIVERED" ? taka(r.rider_earning) : "—", dateTime(r.completed_at), statusTag(r.delivery_status)])) : empty("🧾", "No deliveries yet", "Completed deliveries will be listed here."))
  }
};

async function share(api, id) {
  try { const p = await userLocation.detect(); await api.post(`/delivery/${id}/location`, { latitude: p.lat, longitude: p.lng }); return null; }
  catch (e) { return e; }
}

export const deliveryActions = {
  "toggle-online": async ({ el, ctx }) => {
    try { await ctx.api.patch("/delivery/availability", { is_available: el.checked }); ctx.toast(el.checked ? "You’re online." : "You’re offline.", "success"); ctx.reload({ quiet: true }); }
    catch (e) { el.checked = !el.checked; throw e; }
  },
  "accept-delivery": async ({ el, ctx }) => {
    await ctx.api.post(`/delivery/requests/${el.dataset.id}/accept`);
    location.href = "active-delivery.html";
  },
  "rider-step": async ({ el, ctx }) => {
    if (el.dataset.step === "deliver" && !confirm("Confirm the food has been handed to the buyer?")) return;
    await ctx.api.post(`/delivery/${el.dataset.id}/${el.dataset.step}`);
    if (el.dataset.step === "deliver") stopSharing();
    ctx.toast(el.dataset.step === "deliver" ? "Delivery completed. Great work!" : "Marked as picked up.", "success");
    ctx.reload({ quiet: true });
  },
  "toggle-sharing": async ({ el, ctx }) => {
    stopSharing();
    if (!el.checked) return ctx.toast("Location sharing stopped.");
    const err = await share(ctx.api, el.dataset.id);
    if (err) { el.checked = false; return ctx.toast(err.message, "error"); }
    timer = setInterval(() => share(ctx.api, el.dataset.id), 20000);
    ctx.toast("Sharing your location with the buyer.", "success");
  }
};
