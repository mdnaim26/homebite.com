import { html, raw } from "../lib/html.js";
import { taka, km, statusTag, storeEmoji } from "../lib/format.js";
import { stars } from "../lib/forms.js";

export const ratingText = (s) => (s.review_count ? html`<span class="stars" title="${s.rating} out of 5">★ ${Number(s.rating).toFixed(1)}</span><span>(${s.review_count})</span>` : html`<span class="tag success">New</span>`);

export const storeCard = (s, root = "") => html`<a class="food-card store-card" data-item data-cats="${s.categories.join("|")}" href="${root}pages/buyer/store-details.html?id=${s.store_id}">
  <div class="food-image" aria-hidden="true"><span class="emo">${storeEmoji(s)}</span></div>
  <div class="food-content">
    <div class="tag-row">${s.is_open ? "" : html`<span class="tag warning">Closed now</span>`}${s.delivers_here === false ? html`<span class="tag" title="Outside this kitchen’s delivery range">Pickup only</span>` : ""}</div>
    <h3>${s.store_name}</h3>
    <div class="meta">${ratingText(s)}${s.distance_km != null ? html`<span>📍 ${km(s.distance_km)}</span><span>⏱ ~${s.eta_minutes} min</span>` : s.area ? html`<span>📍 ${s.area}</span>` : ""}</div>
    <p class="clamp">${s.description || ""}</p>
    <div>${s.categories.slice(0, 3).map((c) => html`<span class="tag">${c}</span> `)}</div>
  </div></a>`;

export const foodCard = (f, { store, mode = "buyer", edit = false } = {}) => html`<article class="food-card" data-item data-cats="${f.category || ""}">
  <div class="food-image"><span class="emo" aria-hidden="true">${f.emoji || "🍽"}</span>${f.old_price && f.old_price > f.price ? html`<span class="off">-${Math.round((1 - f.price / f.old_price) * 100)}%</span>` : ""}${f.popular ? html`<span class="hot">🔥 Popular</span>` : ""}</div>
  <div class="food-content">
    <div>${statusTag(f.available ? "AVAILABLE" : "UNAVAILABLE")}</div>
    <h3>${f.food_name}</h3><p class="clamp">${f.description || ""}</p>
    <div class="meta">${f.category ? html`<span>${f.category}</span>` : ""}${f.prep_time ? html`<span>⏱ ${f.prep_time}</span>` : ""}</div>
    <div class="food-foot"><span><span class="price">${taka(f.price)}</span>${f.old_price ? html`<s class="was">${taka(f.old_price)}</s>` : ""}</span>
      ${mode === "buyer"
        ? html`<button class="btn btn-primary btn-sm" type="button" data-action="add-cart" data-id="${f.food_id}" ${f.available && store?.is_open ? "" : raw("disabled")}>${f.available ? (store?.is_open ? "+ Add" : "Closed") : "Sold out"}</button>`
        : html`<span class="row-actions"><button class="btn btn-outline btn-sm" type="button" data-action="edit-food" data-id="${f.food_id}">Edit</button><button class="btn btn-danger btn-sm" type="button" data-action="remove-food" data-id="${f.food_id}">Remove</button></span>`}
    </div></div></article>`;

export const starsText = stars;
