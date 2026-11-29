import { api } from "../services/api-client.js";
import { userLocation } from "../services/location.js";
import { html, esc } from "../lib/html.js";

/**
 * Modal that asks for the buyer's location. Resolves with the saved location, or null if they skip.
 * Two paths: share GPS, or pick an area that actually has kitchens (no third-party geocoder needed).
 */
export function askLocation({ dismissible = true } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal-wrap";
    wrap.innerHTML = html`<div class="modal" role="dialog" aria-modal="true" aria-labelledby="loc-title">
      <div class="modal-icon" aria-hidden="true">📍</div>
      <h2 id="loc-title">Find homemade kitchens near you</h2>
      <p class="muted">Share your location and we’ll show kitchens that deliver to you, with distance and delivery time. We only use it to search nearby and never share it with sellers.</p>
      <p class="notice error" id="loc-error" role="alert" hidden></p>
      <button class="btn btn-primary btn-block" id="loc-gps" type="button">Use my current location</button>
      <div class="or"><span>or choose your area</span></div>
      <div class="loc-areas" id="loc-areas"><span class="muted small">Loading areas…</span></div>
      ${dismissible ? html`<button class="link-btn" id="loc-skip" type="button">Not now, browse all kitchens</button>` : ""}
    </div>`.toString();
    document.body.append(wrap);
    document.body.classList.add("modal-open");
    const $ = (s) => wrap.querySelector(s);
    const gps = $("#loc-gps");
    const previous = document.activeElement;
    gps.focus();

    const finish = (loc) => {
      wrap.remove();
      document.body.classList.remove("modal-open");
      previous?.focus?.();
      document.removeEventListener("keydown", onKey);
      resolve(loc);
    };
    const showError = (msg) => { const e = $("#loc-error"); e.textContent = msg; e.hidden = !msg; };
    const onKey = (e) => {
      if (e.key === "Escape" && dismissible) { userLocation.skip(); finish(null); }
      if (e.key === "Tab") { // keep focus inside the dialog
        const f = [...wrap.querySelectorAll("button, select, a[href]")].filter((x) => !x.disabled);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);

    gps.addEventListener("click", async () => {
      showError("");
      gps.disabled = true; gps.textContent = "Finding you…";
      try {
        const loc = await userLocation.detect();
        userLocation.set(loc);
        finish(loc);
      } catch (err) {
        showError(err.message);
        gps.disabled = false; gps.textContent = "Try again";
      }
    });
    $("#loc-skip")?.addEventListener("click", () => { userLocation.skip(); finish(null); });

    api.get("/areas").then((areas) => {
      const box = $("#loc-areas");
      if (!areas.length) { box.innerHTML = '<span class="muted small">No kitchens have opened in your city yet. You can still browse once they do.</span>'; return; }
      box.innerHTML = areas.map((a) => `<button type="button" class="chip" data-lat="${a.latitude}" data-lng="${a.longitude}" data-area="${esc(a.area)}">${esc(a.area)} <small>${a.kitchens}</small></button>`).join("");
      box.addEventListener("click", (e) => {
        const b = e.target.closest("[data-area]");
        if (!b) return;
        const loc = { lat: Number(b.dataset.lat), lng: Number(b.dataset.lng), label: b.dataset.area, source: "area" };
        userLocation.set(loc);
        finish(loc);
      });
    }).catch(() => { $("#loc-areas").innerHTML = '<span class="muted small">Couldn’t load areas. Use your current location instead.</span>'; });
  });
}
