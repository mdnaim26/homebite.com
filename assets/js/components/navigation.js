import { html, raw } from "../lib/html.js";

const links = {
  buyer: [["Overview", "dashboard.html", "🏠"], ["Explore kitchens", "stores.html", "🔍"], ["My cart", "cart.html", "🛒"], ["Orders", "orders.html", "🧾"], ["Notifications", "notifications.html", "🔔"], ["Reviews", "reviews.html", "⭐"], ["Profile", "profile.html", "👤"]],
  seller: [["Overview", "dashboard.html", "🏠"], ["Orders", "orders.html", "🧾"], ["Food & categories", "foods.html", "🍲"], ["Availability", "availability.html", "⏱"], ["Kitchen settings", "store.html", "🏪"], ["Sales reports", "reports.html", "📊"], ["Notifications", "notifications.html", "🔔"], ["Profile", "profile.html", "👤"]],
  delivery: [["Overview", "dashboard.html", "🏠"], ["Requests", "requests.html", "📥"], ["Active delivery", "active-delivery.html", "🛵"], ["History", "history.html", "🧾"], ["Notifications", "notifications.html", "🔔"], ["Profile", "profile.html", "👤"]],
  admin: [["Overview", "dashboard.html", "🏠"], ["Users", "users.html", "👥"], ["Seller verification", "sellers.html", "✅"], ["Store approvals", "stores.html", "🏪"], ["Food listings", "foods.html", "🍲"], ["Orders", "orders.html", "🧾"], ["Deliveries", "deliveries.html", "🛵"], ["Payments", "payments.html", "৳"], ["Complaints", "complaints.html", "⚑"], ["Reviews", "reviews.html", "⭐"], ["Reports", "reports.html", "📊"], ["Notifications", "notifications.html", "🔔"], ["Profile", "profile.html", "👤"]]
};
const parent = { "checkout.html": "cart.html", "track-order.html": "orders.html", "store-details.html": "stores.html", "order-details.html": "orders.html" };

export function navigationFor(role, path) {
  let file = path.split("/").pop() || "";
  file = parent[file] || file;
  return html`${(links[role] || []).map(([l, h, i]) => html`<a class="side-link${file === h ? " active" : ""}" href="${h}" ${file === h ? raw('aria-current="page"') : ""}><span class="ico" aria-hidden="true">${i}</span>${l}</a>`)}`;
}
