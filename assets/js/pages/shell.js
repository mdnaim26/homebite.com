import { html, raw } from "../lib/html.js";
import { navigationFor } from "../components/navigation.js";
import { User } from "../models/User.js";
import { cart } from "../services/cart.js";

const ROLE_NOTE = {
  buyer: "Orders are confirmed by the kitchen before cooking starts.",
  seller: "New orders wait for you to accept or decline.",
  delivery: "Only home-delivery orders reach riders.",
  admin: "Actions here are logged against your account."
};

export const brand = (root = "") => html`<a class="brand" href="${root}index.html"><span class="brand-mark">H</span><span>homebite</span></a>`;

/** Workspace chrome shared by all four roles. `session` is null for guests browsing public buyer pages. */
export function shell({ role, page, path, root, session, heading, sub, body, unread = 0 }) {
  const user = session ? User.create(session) : null;
  const guest = !user;
  const cartButton = role === "buyer" ? html`<button class="icon-btn" data-action="cart-open" aria-label="Open cart" type="button">🛒<span class="badge" id="cart-count">${cart.count() || ""}</span></button>` : "";
  const account = guest
    ? html`<a class="btn btn-outline btn-sm" href="${root}pages/auth/login.html?next=${encodeURIComponent(location.pathname + location.search)}">Sign in</a><a class="btn btn-primary btn-sm" href="${root}pages/auth/register.html">Join</a>`
    : html`<a class="icon-btn" href="notifications.html" aria-label="Notifications${unread ? `, ${unread} unread` : ""}">🔔<span class="badge" id="notif-count">${unread || ""}</span></a><span class="tag hide-sm">${user.roleLabel}</span><span class="avatar" aria-hidden="true">${user.initial}</span><button class="btn btn-outline btn-sm" data-action="sign-out" type="button">Sign out</button>`;
  return html`<a class="skip" href="#main">Skip to content</a>
<header class="topbar"><div class="topbar-left"><button class="icon-btn hamburger" data-action="nav-toggle" aria-label="Open menu" type="button">☰</button>${brand(root)}</div><div class="top-actions">${cartButton}${account}</div></header>
<div class="app-layout"><div class="scrim" data-action="nav-close"></div>
<aside class="sidebar" aria-label="Workspace navigation"><div class="side-label">${guest ? "Browse" : `${user.roleLabel} workspace`}</div>${navigationFor(role, path)}<div class="sidebar-bottom"><div class="notice info small" style="margin:0">${ROLE_NOTE[role]}</div></div></aside>
<main id="main" class="main"><div class="page-heading"><div><h1>${heading}</h1>${sub ? html`<p>${sub}</p>` : ""}</div></div><div id="page-body">${body}</div></main></div>
${role === "buyer" ? html`<div class="cscrim" data-action="cart-close"></div><aside class="drawer" aria-label="Cart"><div id="drawer-inner"></div></aside><a class="cart-bar" id="cart-bar" href="cart.html"><span id="cb-text"></span><b>View cart →</b></a>` : ""}`;
}

export const skeletonBody = () => html`<div class="skeleton-stack" aria-busy="true" aria-label="Loading"><div class="sk-block"></div><div class="sk-block" style="height:180px"></div><div class="sk-block" style="height:120px"></div></div>`;

export const errorBody = (message) => html`<div class="empty-state"><div class="empty-icon" aria-hidden="true">⚠️</div><h3>We couldn’t load this page</h3><p>${message}</p><button class="btn btn-primary" data-action="reload" type="button">Try again</button></div>`;
