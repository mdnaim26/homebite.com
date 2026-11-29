import { DomainError } from "../core/Entity.js";

export const MAX_QTY = 20;
export class CartStoreConflict extends DomainError {}

/** Storage adapter: swap for an API-backed implementation later without touching callers. */
export class LocalStore {
  #key; #fallback;
  constructor(key, fallback = null) { this.#key = key; this.#fallback = fallback; }
  read() { try { return JSON.parse(localStorage.getItem(this.#key)) ?? this.#fallback; } catch { return this.#fallback; } }
  write(v) { try { localStorage.setItem(this.#key, JSON.stringify(v)); } catch { /* storage unavailable */ } }
}

/** A cart holds dishes from exactly one kitchen. Prices shown here are re-checked by the server at checkout. */
export class Cart {
  #items; #storage;
  constructor(storage) {
    this.#storage = storage;
    const rows = storage.read();
    this.#items = Array.isArray(rows) ? rows.filter((r) => r && r.id && r.storeId && r.qty > 0 && r.price >= 0) : [];
  }
  get() { return this.#items.map((i) => ({ ...i })); }
  count() { return this.#items.reduce((n, i) => n + i.qty, 0); }
  subtotal() { return this.#items.reduce((n, i) => n + i.price * i.qty, 0); }
  storeId() { return this.#items[0]?.storeId ?? null; }
  storeName() { return this.#items[0]?.storeName ?? ""; }

  add(food, store) {
    if (!food.available) throw new DomainError(`${food.food_name} is sold out right now.`);
    if (!store.is_open) throw new DomainError(`${store.store_name} is closed at the moment.`);
    if (this.#items.length && this.storeId() !== store.store_id) throw new CartStoreConflict(`Your cart has dishes from ${this.storeName()}.`);
    const row = this.#items.find((i) => i.id === food.food_id);
    if (row) row.qty = Math.min(MAX_QTY, row.qty + 1);
    else this.#items.push({ id: food.food_id, name: food.food_name, price: Number(food.price), emoji: food.emoji || "🍽", storeId: store.store_id, storeName: store.store_name, qty: 1 });
    this.#save();
  }
  replaceWith(food, store) { this.clear(); this.add(food, store); }
  change(id, delta) {
    const row = this.#items.find((i) => i.id === id);
    if (row) row.qty = Math.min(MAX_QTY, row.qty + delta);
    this.#items = this.#items.filter((i) => i.qty > 0);
    this.#save();
  }
  remove(id) { this.#items = this.#items.filter((i) => i.id !== id); this.#save(); }
  clear() { this.#items = []; this.#save(); }

  /** Sync with the kitchen's live menu. Returns human-readable notes about anything that changed. */
  reconcile(foods) {
    const live = new Map(foods.map((f) => [f.food_id, f]));
    const notes = [];
    this.#items = this.#items.filter((i) => {
      const f = live.get(i.id);
      if (!f || !f.available) { notes.push(`${i.name} is no longer available and was removed.`); return false; }
      if (Number(f.price) !== i.price) { notes.push(`${i.name} is now ${"৳" + Number(f.price)} (was ${"৳" + i.price}).`); i.price = Number(f.price); }
      return true;
    });
    this.#save();
    return notes;
  }
  #save() { this.#storage.write(this.#items); }
}

export const cart = new Cart(new LocalStore("hb_cart_v2", []));

/** Promo code chosen in the cart; the server validates it and recomputes the discount at checkout. */
const couponStore = new LocalStore("hb_coupon_v2", "");
export const coupon = { code: () => couponStore.read() || "", set: (c) => couponStore.write(c), clear: () => couponStore.write("") };

export const feeFor = (config, subtotal, home) => (home && subtotal < config.free_delivery_over ? config.delivery_fee : 0);
