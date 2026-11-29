import { html } from "./html.js";

export const taka = (n) => "৳" + Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
export const km = (n) => (n < 1 ? `${Math.round(n * 1000)} m` : `${n.toFixed(1)} km`);
export const num = (n) => Number(n || 0).toLocaleString("en-US");

const dt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const d = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const dateTime = (v) => (v ? dt.format(new Date(v)) : "—");
export const date = (v) => (v ? d.format(new Date(v)) : "—");
export function timeAgo(v) {
  const s = Math.max(1, Math.round((Date.now() - new Date(v).getTime()) / 1000));
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  return date(v);
}

/** One vocabulary for every status in the system: [label, tone]. */
export const STATUS = {
  PENDING: ["Pending", "warning"], ACCEPTED: ["Accepted", "info"], REJECTED: ["Rejected", "danger"], PREPARING: ["Preparing", "info"],
  READY: ["Ready", "info"], ON_THE_WAY: ["On the way", "info"], COMPLETED: ["Completed", "success"], CANCELLED: ["Cancelled", "danger"],
  PAID: ["Paid", "success"], FAILED: ["Failed", "danger"], REFUNDED: ["Refunded", ""],
  ASSIGNED: ["Assigned", "info"], PICKED_UP: ["Picked up", "info"], DELIVERED: ["Delivered", "success"],
  APPROVED: ["Approved", "success"], VERIFIED: ["Verified", "success"], OPEN: ["Open", "warning"], IN_PROGRESS: ["In progress", "info"], RESOLVED: ["Resolved", "success"],
  ACTIVE: ["Active", "success"], SUSPENDED: ["Suspended", "danger"], AVAILABLE: ["Available", "success"], UNAVAILABLE: ["Unavailable", "warning"],
  HIDDEN: ["Hidden", "danger"], VISIBLE: ["Visible", "success"], ONLINE: ["Online", "success"], OFFLINE: ["Offline", ""], CLOSED: ["Closed", "warning"]
};
export const label = (code) => STATUS[code]?.[0] ?? String(code ?? "—");
export const statusTag = (code) => html`<span class="tag ${STATUS[code]?.[1] || ""}">${label(code)}</span>`;
export const tag = (text, tone = "") => html`<span class="tag ${tone}">${text}</span>`;

export const ROLE_LABEL = { BUYER: "Buyer", SELLER: "Seller", DELIVERY_MAN: "Rider", ADMIN: "Admin" };
export const orderTypeLabel = (t) => (t === "HOME_DELIVERY" ? "🛵 Delivery" : "🛍 Pickup");
export const firstName = (n) => String(n || "").trim().split(/\s+/)[0] || "there";

/** Emoji for a dish: the category emoji supplied by the API, with a safe default. */
export const dishEmoji = (f) => f.emoji || "🍽";

const CATEGORY_EMOJI = { "Rice & Biryani": "🍚", Curry: "🍛", Fish: "🐟", Bakery: "🧁", Dessert: "🍮", Healthy: "🥗", Snacks: "🥟", Beverages: "🥤" };
export const categoryEmoji = (name) => CATEGORY_EMOJI[name] || "🍽";
export const storeEmoji = (s) => categoryEmoji(s.categories?.[0]) === "🍽" ? "🏠" : categoryEmoji(s.categories[0]);
