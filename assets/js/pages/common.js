import { html } from "../lib/html.js";
import { field, formError } from "../lib/forms.js";
import { check, rules, passwordIssue } from "../lib/validators.js";
import { timeAgo } from "../lib/format.js";
import { panel, empty } from "./ui.js";
import { session } from "../services/session.js";

export const notificationsPage = {
  title: () => "Notifications",
  sub: () => "Order updates and important messages.",
  load: ({ api }) => api.get("/notifications"),
  render: (list) => panel("Recent notifications", list.length
    ? list.map((n) => html`<div class="list-item ${n.is_read ? "" : "unread"}"><div class="cart-emoji" aria-hidden="true">${n.is_read ? "✉️" : "🔔"}</div><div class="grow"><b>${n.title}</b><p>${n.message}</p></div><span class="small muted">${timeAgo(n.created_at)}</span></div>`)
    : empty("🔔", "You’re all caught up", "New order updates and messages will show up here."),
  list.some((n) => !n.is_read) ? html`<button class="btn btn-outline btn-sm" data-action="read-all" type="button">Mark all as read</button>` : ""),
  init: async ({ api }, list) => {
    if (list.some((n) => !n.is_read)) { await api.post("/notifications/read-all").catch(() => {}); document.querySelector("#notif-count")?.replaceChildren(); }
  }
};

const VEHICLES = ["Motorbike", "Bicycle", "Car"];

export const profilePage = (role) => ({
  title: () => "Your profile",
  sub: () => "Keep your contact details current.",
  load: async ({ api }) => (await api.get("/auth/me")).user,
  render: (u) => html`<div class="two-col">
  ${panel("Personal information", html`<form data-form="profile" novalidate>${formError()}
    <div class="form-row">${field({ label: "Full name", name: "full_name", value: u.full_name, required: true, autocomplete: "name" })}${field({ label: "Mobile number", name: "phone", type: "tel", value: u.phone || "", required: true, autocomplete: "tel", placeholder: "01712345678" })}</div>
    ${field({ label: "Email", name: "email", type: "email", value: u.email, attrs: "readonly", hint: "Email can’t be changed. Contact support if you need to update it." })}
    ${role === "buyer" ? field({ label: "Default delivery address", name: "default_address", value: u.default_address || "", placeholder: "House, road, area", autocomplete: "street-address" }) : ""}
    ${role === "seller" ? field({ label: "Business name", name: "business_name", value: u.business_name || "" }) : ""}
    ${role === "delivery" ? html`<div class="form-row">${field({ label: "Vehicle", name: "vehicle_type", value: u.vehicle_type || "Motorbike", options: VEHICLES.map((v) => [v, v]) })}${field({ label: "Vehicle number", name: "vehicle_number", value: u.vehicle_number || "", placeholder: "Optional" })}</div>` : ""}
    <button class="btn btn-primary" type="submit">Save changes</button></form>`)}
  ${panel("Change password", html`<form data-form="password" novalidate>${formError()}
    ${field({ label: "Current password", name: "current_password", type: "password", required: true, autocomplete: "current-password" })}
    ${field({ label: "New password", name: "new_password", type: "password", required: true, autocomplete: "new-password", hint: "At least 8 characters with upper-case, lower-case and a number." })}
    ${field({ label: "Confirm new password", name: "confirm", type: "password", required: true, autocomplete: "new-password" })}
    <button class="btn btn-outline" type="submit">Update password</button></form>`)}</div>`
});

export const commonForms = {
  profile: async ({ values, ctx }) => {
    check(values, { full_name: (v) => rules.full_name(v), phone: (v) => rules.phone(v) });
    const body = { full_name: values.full_name, phone: values.phone, default_address: values.default_address, business_name: values.business_name, vehicle_type: values.vehicle_type, vehicle_number: values.vehicle_number };
    const { user } = await ctx.api.patch("/auth/profile", body);
    session.setUser({ ...session.user(), full_name: user.full_name, phone: user.phone });
    ctx.toast("Profile saved.", "success");
    ctx.reload({ quiet: true });
  },
  password: async ({ values, form, ctx }) => {
    check(values, {
      current_password: (v) => (v ? "" : "Enter your current password."),
      new_password: (v) => passwordIssue(v),
      confirm: (v, all) => (v === all.new_password ? "" : "Passwords don’t match.")
    });
    await ctx.api.post("/auth/change-password", { current_password: values.current_password, new_password: values.new_password });
    form.reset();
    ctx.toast("Password updated.", "success");
  }
};
