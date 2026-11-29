// Base classes shared by every domain model.
export class DomainError extends Error {
  constructor(message) { super(message); this.name = this.constructor.name; }
}
export class InvalidTransitionError extends DomainError {}

/** Abstract base: every model has an id, equality and an API representation. */
export class Entity {
  #id;
  constructor(id = null) {
    if (new.target === Entity) throw new TypeError("Entity is abstract");
    this.#id = id;
  }
  get id() { return this.#id; }
  equals(other) { return other instanceof this.constructor && other.id === this.id; }
  toApi() { throw new Error(`${this.constructor.name} must implement toApi()`); }
  toJSON() { return this.toApi(); }
}
