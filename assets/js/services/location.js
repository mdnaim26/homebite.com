// The buyer's chosen location. Stored in this browser only; sent to the API as plain lat/lng to find nearby kitchens.
const KEY = "hb_location", SKIP = "hb_location_skipped";

export function haversineKm(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export const userLocation = {
  get() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      return v && Number.isFinite(v.lat) && Number.isFinite(v.lng) ? v : null;
    } catch { return null; }
  },
  set(loc) { try { localStorage.setItem(KEY, JSON.stringify(loc)); sessionStorage.removeItem(SKIP); } catch { /* ignore */ } },
  clear() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } },
  skipped() { try { return sessionStorage.getItem(SKIP) === "1"; } catch { return false; } },
  skip() { try { sessionStorage.setItem(SKIP, "1"); } catch { /* ignore */ } },

  /** Ask the browser for the current position. Rejects with a human-readable Error. */
  detect() {
    return new Promise((resolve, reject) => {
      if (!("geolocation" in navigator)) return reject(new Error("This browser can’t share your location. Please choose your area instead."));
      if (!window.isSecureContext) return reject(new Error("Location needs a secure (https) connection. Please choose your area instead."));
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, label: "Current location", source: "gps" }),
        (e) => reject(new Error(e.code === 1 ? "Location permission was blocked. You can allow it in your browser settings, or choose your area instead."
          : e.code === 3 ? "Finding your location took too long. Please try again or choose your area." : "We couldn’t determine your location. Please choose your area instead.")),
        { enableHighAccuracy: false, timeout: 12000, maximumAge: 5 * 60 * 1000 }
      );
    });
  }
};
