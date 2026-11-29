import { Entity, DomainError } from "../core/Entity.js";

/** Abstract user. Subclasses override role-specific behaviour (polymorphism). */
export class User extends Entity {
  static #types = new Map();
  #fullName; #email; #phone;

  constructor({ id = null, full_name = "Guest", email, phone = "" }) {
    super(id);
    if (new.target === User) throw new TypeError("User is abstract — use User.create({ role })");
    if (!String(email ?? "").includes("@")) throw new DomainError("Please enter a valid email address.");
    this.#fullName = String(full_name).trim() || "Guest";
    this.#email = email;
    this.#phone = phone;
  }

  get fullName() { return this.#fullName; }
  get email() { return this.#email; }
  get phone() { return this.#phone; }
  get initial() { return this.#fullName[0].toUpperCase(); }
  get role() { return this.constructor.ROLE; }
  get roleLabel() { return this.constructor.LABEL; }
  get folder() { return "buyer"; }  // overridden below
  get permissions() { return []; }                       // overridden below
  can(permission) { return this.permissions.includes(permission); }

  updateProfile({ full_name, phone }) {
    if (full_name !== undefined) this.#fullName = String(full_name).trim() || this.#fullName;
    if (phone !== undefined) this.#phone = phone;
    return this;
  }
  toApi() { return { user_id: this.id, full_name: this.#fullName, email: this.#email, phone: this.#phone, role: this.role }; }

  /** Factory: build the right subclass from a role string. */
  static register(Type) { User.#types.set(Type.ROLE, Type); }
  static create({ role = "BUYER", ...data }) {
    const Type = User.#types.get(role);
    if (!Type) throw new DomainError(`Unknown role: ${role}`);
    return new Type(data);
  }
}

export class Buyer extends User {
  static ROLE = "BUYER"; static LABEL = "Buyer";
  get folder() { return "buyer"; }
  get permissions() { return ["browse", "order", "review"]; }
}
export class Seller extends User {
  static ROLE = "SELLER"; static LABEL = "Seller";
  get folder() { return "seller"; }
  get permissions() { return ["manage_store", "manage_menu", "handle_orders"]; }
  submitStore(store) { return store.submitForApproval(); }
}
export class DeliveryMan extends User {
  static ROLE = "DELIVERY_MAN"; static LABEL = "Delivery partner";
  #online = false;
  get folder() { return "delivery"; }
  get permissions() { return ["accept_delivery", "update_delivery"]; }
  get isOnline() { return this.#online; }
  setOnline(value) { this.#online = Boolean(value); return this; }
}
export class Admin extends User {
  static ROLE = "ADMIN"; static LABEL = "Administrator";
  get folder() { return "admin"; }
  get permissions() { return ["manage_users", "approve_stores", "view_reports"]; }
  approveStore(store) { return store.approve(); }
  rejectStore(store) { return store.reject(); }
}
[Buyer, Seller, DeliveryMan, Admin].forEach(T => User.register(T));
