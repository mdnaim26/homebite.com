import { html } from "../lib/html.js";
import { taka, dateTime, statusTag, orderTypeLabel, ROLE_LABEL, num } from "../lib/format.js";
import { stars } from "../lib/forms.js";
import { panel, btn, empty, statsGrid, table, toolbar, bars } from "./ui.js";

/** Generic admin button: PATCHes (or POSTs) `url` with `body`. Optional confirm / prompt text. */
const act = (text, url, body, { cls = "btn-primary", method = "PATCH", confirm = "", ask = "", done = "Saved." } = {}) =>
  html`<button type="button" class="btn ${cls} btn-sm" data-action="admin-call" data-url="${url}" data-method="${method}" data-body="${JSON.stringify(body)}" data-confirm="${confirm}" data-ask="${ask}" data-done="${done}">${text}</button>`;
const group = (...b) => html`<span class="row-actions">${b}</span>`;

const list = ({ title, sub, path, statuses, placeholder, head, row, emptyText, poll }) => ({
  title: () => title, sub: () => sub, poll: poll ? { every: 30000, while: () => true } : undefined,
  load: ({ api }) => api.get(path),
  render: (rows) => panel(title, rows.length ? html`${toolbar(placeholder || "Search records", statuses)}${table(head, rows.map(row))}` : empty("📭", "Nothing here yet", emptyText || "Records will appear here as people use HomeBite."))
});

const approvalButtons = (s) => s.approval_status === "PENDING" || s.approval_status === "REJECTED"
  ? group(act("Approve", `/admin/stores/${s.store_id}/approval`, { status: "APPROVED" }, { done: "Kitchen approved." }), s.approval_status === "PENDING" ? act("Reject", `/admin/stores/${s.store_id}/approval`, { status: "REJECTED" }, { cls: "btn-outline", confirm: "Reject this kitchen?", done: "Kitchen rejected." }) : "") : "—";

export const adminPages = {
  "admin-dashboard": {
    title: () => "Platform overview", sub: () => "Marketplace activity across all roles.",
    poll: { every: 45000, while: () => true },
    load: async ({ api }) => { const [dash, stores, sellers, complaints] = await Promise.all([api.get("/dashboard"), api.get("/admin/stores"), api.get("/admin/sellers"), api.get("/admin/complaints")]); return { dash, stores, sellers, complaints }; },
    render: ({ dash: d, stores, sellers, complaints }) => {
      const ps = stores.filter((s) => s.approval_status === "PENDING"), pv = sellers.filter((s) => s.verification_status === "PENDING"), oc = complaints.filter((c) => ["OPEN", "IN_PROGRESS"].includes(c.status));
      return html`${statsGrid([["Total users", num(d.total_users), "Registered accounts"], ["Pending kitchens", d.pending_stores, "Awaiting approval"], ["Active orders", d.active_orders, "Across the platform"], ["Paid revenue", taka(d.revenue), `Commission ${taka(d.commission)}`]])}
<div class="two-col">${panel("Kitchens awaiting approval", ps.length ? table(["Kitchen", "Seller", "Verified", "Action"], ps.map((s) => [s.store_name, s.seller_name, statusTag(s.verification_status), approvalButtons(s)])) : html`<p class="muted">No kitchens are waiting.</p>`, btn("All kitchens", "stores.html", "btn-outline"))}
${panel("Sellers awaiting verification", pv.length ? table(["Seller", "Business", "Action"], pv.map((s) => [s.full_name, s.business_name || "—", group(act("Verify", `/admin/sellers/${s.user_id}/verification`, { status: "VERIFIED" }, { done: "Seller verified." }), act("Reject", `/admin/sellers/${s.user_id}/verification`, { status: "REJECTED" }, { cls: "btn-outline", confirm: "Reject this seller?" }))])) : html`<p class="muted">No sellers are waiting.</p>`, btn("Seller list", "sellers.html", "btn-outline"))}</div>
${panel("Open complaints", oc.length ? oc.slice(0, 5).map((c) => html`<div class="list-item"><div class="grow"><b>${c.subject}</b><p>${c.full_name} (${ROLE_LABEL[c.role]})${c.order_code ? ` · ${c.order_code}` : ""}</p></div>${statusTag(c.status)}</div>`) : html`<p class="muted">No open complaints.</p>`, btn("Handle complaints", "complaints.html", "btn-outline"))}`;
    }
  },

  "admin-users": list({ title: "Manage users", sub: "Buyers, sellers, riders and admins.", path: "/admin/users", statuses: ["ACTIVE", "SUSPENDED"], placeholder: "Search name, email, phone or role",
    head: ["Name", "Email", "Phone", "Role", "Joined", "Status", "Action"],
    row: (u) => [u.full_name, u.email, u.phone || "—", ROLE_LABEL[u.role], dateTime(u.created_at), statusTag(u.status),
      u.role === "ADMIN" ? "—" : u.status === "ACTIVE" ? act("Suspend", `/admin/users/${u.user_id}/status`, { status: "SUSPENDED" }, { cls: "btn-danger", confirm: `Suspend ${u.full_name}? They will be signed out immediately.`, done: "Account suspended." }) : act("Reactivate", `/admin/users/${u.user_id}/status`, { status: "ACTIVE" }, { cls: "btn-outline", done: "Account reactivated." })] }),

  "admin-sellers": list({ title: "Seller verification", sub: "Verify sellers before approving their kitchens.", path: "/admin/sellers", statuses: ["PENDING", "VERIFIED", "REJECTED"], placeholder: "Search sellers",
    head: ["Seller", "Contact", "Business", "Verification", "Kitchen", "Action"],
    row: (s) => [s.full_name, html`${s.email}<br><span class="muted small">${s.phone || ""}</span>`, s.business_name || "—", statusTag(s.verification_status), s.store_name ? html`${s.store_name} ${statusTag(s.approval_status)}` : "No kitchen yet",
      group(s.verification_status !== "VERIFIED" ? act("Verify", `/admin/sellers/${s.user_id}/verification`, { status: "VERIFIED" }, { done: "Seller verified." }) : "", s.verification_status === "PENDING" ? act("Reject", `/admin/sellers/${s.user_id}/verification`, { status: "REJECTED" }, { cls: "btn-outline", confirm: "Reject this seller?" }) : "")] }),

  "admin-stores": list({ title: "Store approvals", sub: "Approve kitchens so customers can find them.", path: "/admin/stores", statuses: ["PENDING", "APPROVED", "REJECTED"], placeholder: "Search kitchens",
    head: ["Kitchen", "Seller", "Area", "Rating", "Status", "Action"],
    row: (s) => [s.store_name, html`${s.seller_name} ${statusTag(s.verification_status)}`, s.area || "—", s.review_count ? `${Number(s.rating).toFixed(1)}★ (${s.review_count})` : "New", statusTag(s.approval_status), approvalButtons(s)] }),

  "admin-foods": list({ title: "Food listings", sub: "Dishes published across all kitchens.", path: "/admin/foods", statuses: ["AVAILABLE", "UNAVAILABLE"], placeholder: "Search dishes or kitchens",
    head: ["Dish", "Kitchen", "Category", "Price", "Status", "Action"],
    row: (f) => [f.food_name, f.store_name, f.category || "—", taka(f.price), statusTag(f.available ? "AVAILABLE" : "UNAVAILABLE"),
      act(f.available ? "Hide" : "Show", `/admin/foods/${f.food_id}/availability`, { available: !f.available }, { cls: "btn-outline", confirm: f.available ? "Hide this dish from customers?" : "" })] }),

  "admin-orders": list({ title: "Monitor orders", sub: "Every order on the platform.", path: "/admin/orders", poll: true, statuses: ["PENDING", "ACCEPTED", "PREPARING", "READY", "ON_THE_WAY", "COMPLETED", "REJECTED", "CANCELLED"], placeholder: "Search orders",
    head: ["Order", "Kitchen", "Buyer", "Type", "Total", "Placed", "Status", "Action"],
    row: (o) => [o.order_code, o.store_name, o.buyer_name, orderTypeLabel(o.order_type), taka(o.total_amount), dateTime(o.created_at), statusTag(o.order_status),
      ["REJECTED", "COMPLETED", "CANCELLED"].includes(o.order_status) ? "—" : act("Cancel", `/admin/orders/${o.order_id}/cancel`, {}, { method: "POST", cls: "btn-danger", confirm: "Cancel this order? The customer will be notified.", done: "Order cancelled." })] }),

  "admin-deliveries": list({ title: "Monitor deliveries", sub: "Pickup orders never get a rider.", path: "/admin/deliveries", poll: true, statuses: ["PENDING", "ASSIGNED", "ON_THE_WAY", "DELIVERED", "CANCELLED"], placeholder: "Search deliveries",
    head: ["Order", "Kitchen", "Type", "Rider", "Earning", "Delivery status"],
    row: (d) => [d.order_code, d.store_name, orderTypeLabel(d.order_type), d.order_type === "SELF_PICKUP" ? "Not required" : d.rider_name || "Unassigned", d.rider_earning ? taka(d.rider_earning) : "—", d.delivery_status ? statusTag(d.delivery_status) : "—"] }),

  "admin-payments": list({ title: "Payments & commission", sub: "Verify wallet payments and track commission.", path: "/admin/payments", statuses: ["PENDING", "PAID", "FAILED", "REFUNDED"], placeholder: "Search by order, method or transaction ID",
    head: ["Order", "Kitchen", "Method", "Transaction ID", "Amount", "Commission", "Status", "Action"],
    row: (p) => [p.order_code, p.store_name, p.method, p.transaction_ref || "—", taka(p.amount), taka(p.commission_amount), statusTag(p.payment_status),
      p.payment_status === "PENDING" ? group(act("Mark paid", `/admin/payments/${p.payment_id}`, { status: "PAID" }, { done: "Payment marked as paid." }), act("Failed", `/admin/payments/${p.payment_id}`, { status: "FAILED" }, { cls: "btn-outline", confirm: "Mark this payment as failed?" }))
        : p.payment_status === "PAID" ? act("Refund", `/admin/payments/${p.payment_id}`, { status: "REFUNDED" }, { cls: "btn-outline", confirm: "Record this payment as refunded? Send the money back manually first." }) : "—"] }),

  "admin-complaints": list({ title: "Handle complaints", sub: "Review and resolve issues raised by users.", path: "/admin/complaints", statuses: ["OPEN", "IN_PROGRESS", "RESOLVED", "REJECTED"], placeholder: "Search complaints",
    head: ["From", "Subject", "Details", "Order", "Received", "Status", "Action"],
    row: (c) => [html`${c.full_name}<br><span class="muted small">${ROLE_LABEL[c.role]}</span>`, c.subject, html`<span class="clamp-2">${c.description}</span>${c.resolution ? html`<br><span class="small muted">Resolution: ${c.resolution}</span>` : ""}`, c.order_code || "—", dateTime(c.created_at), statusTag(c.status),
      ["OPEN", "IN_PROGRESS"].includes(c.status) ? group(c.status === "OPEN" ? act("Start", `/admin/complaints/${c.complaint_id}`, { status: "IN_PROGRESS" }, { cls: "btn-outline" }) : "", act("Resolve", `/admin/complaints/${c.complaint_id}`, { status: "RESOLVED" }, { ask: "Resolution note for the user (optional)", done: "Complaint resolved." }), act("Dismiss", `/admin/complaints/${c.complaint_id}`, { status: "REJECTED" }, { cls: "btn-outline", ask: "Reason for dismissing (optional)" })) : "—"] }),

  "admin-reviews": list({ title: "Manage reviews", sub: "Hide abusive or irrelevant feedback.", path: "/admin/reviews", statuses: ["VISIBLE", "HIDDEN"], placeholder: "Search reviews",
    head: ["Buyer", "Kitchen", "Rating", "Comment", "Posted", "Status", "Action"],
    row: (r) => [r.buyer_name, r.store_name, html`<span class="accent">${stars(r.rating)}</span>`, html`<span class="clamp-2">${r.comment || "—"}</span>`, dateTime(r.created_at), statusTag(r.is_hidden ? "HIDDEN" : "VISIBLE"),
      act(r.is_hidden ? "Show" : "Hide", `/admin/reviews/${r.review_id}`, { hidden: !r.is_hidden }, { cls: "btn-outline", confirm: r.is_hidden ? "" : "Hide this review from the public?" })] }),

  "admin-reports": {
    title: () => "Reports", sub: () => "Platform performance for a chosen period.",
    load: ({ api, query }) => api.get("/admin/reports", { days: [7, 30, 90].includes(Number(query.get("days"))) ? query.get("days") : 30 }),
    render: (r) => html`<div class="chips">${[7, 30, 90].map((n) => html`<a class="chip ${n === r.period_days ? "on" : ""}" href="reports.html?days=${n}">Last ${n} days</a>`)}</div>
${statsGrid([["Orders", num(r.orders), `${r.completed} completed`], ["Completed sales", taka(r.gmv), "Including delivery fees"], ["Commission earned", taka(r.commission), "On completed orders"], ["Cancelled / declined", num(r.lost), "Lost orders"]])}
${r.daily.length ? panel("Orders per day", bars(r.daily.map((d) => ({ ...d, label: String(d.day).slice(8, 10) })), "orders", "label", String)) : ""}
${panel("Top kitchens", r.top_stores.length ? table(["Kitchen", "Completed orders", "Sales"], r.top_stores.map((s) => [s.store_name, num(s.orders), taka(s.sales)])) : empty("📊", "No completed orders in this period", "Reports fill in as orders are completed."))}`
  }
};

export const adminActions = {
  "admin-call": async ({ el, ctx }) => {
    const d = el.dataset;
    if (d.confirm && !confirm(d.confirm)) return;
    const body = JSON.parse(d.body || "{}");
    if (d.ask) { const note = prompt(d.ask); if (note === null) return; if (note.trim()) body.resolution = note.trim().slice(0, 1000); }
    await ctx.api._send(d.method, d.url.replace(/^\/?/, "/"), body);
    ctx.toast(d.done || "Saved.", "success");
    ctx.reload({ quiet: true });
  }
};
