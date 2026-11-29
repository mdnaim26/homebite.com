import { Entity, DomainError, InvalidTransitionError } from "../core/Entity.js";

// State machine: which status may follow which.
const FLOW = {
  PENDING: ["ACCEPTED", "REJECTED", "CANCELLED"], ACCEPTED: ["PREPARING", "CANCELLED"], PREPARING: ["READY"],
  READY: ["ON_THE_WAY", "COMPLETED"], ON_THE_WAY: ["COMPLETED"], COMPLETED: [], REJECTED: [], CANCELLED: []
};
// Tracker labels differ per order type.
const TRACKER = {
  HOME_DELIVERY: { labels: ["Order placed", "Accepted by kitchen", "Preparing your food", "On the way", "Delivered"], at: { PENDING: 0, ACCEPTED: 1, PREPARING: 2, READY: 2, ON_THE_WAY: 3, COMPLETED: 4 } },
  SELF_PICKUP: { labels: ["Order placed", "Accepted by kitchen", "Preparing your food", "Ready for pickup", "Collected"], at: { PENDING: 0, ACCEPTED: 1, PREPARING: 2, READY: 3, COMPLETED: 4 } }
};

export class CustomerOrder extends Entity {
  #type; #status; #total; #pay;

  constructor({ id = null, buyer_id = null, store_id = null, type, pay = "", total = 0, status = "PENDING" }) {
    super(id);
    if (!TRACKER[type]) throw new DomainError("Invalid order type");
    if (!FLOW[status]) throw new DomainError(`Invalid order status: ${status}`);
    Object.assign(this, { buyerId: buyer_id, storeId: store_id });
    this.#type = type; this.#pay = pay; this.#total = total; this.#status = status;
  }
  get type() { return this.#type; }
  get status() { return this.#status; }
  get total() { return this.#total; }
  get pay() { return this.#pay; }
  get isFinal() { return ["REJECTED", "COMPLETED", "CANCELLED"].includes(this.#status); }
  get isHomeDelivery() { return this.#type === "HOME_DELIVERY"; }
  get steps() { return TRACKER[this.#type].labels; }
  get stepIndex() { return TRACKER[this.#type].at[this.#status] ?? 0; }

  #go(next) {
    if (!FLOW[this.#status].includes(next)) throw new InvalidTransitionError(`Order cannot go from ${this.#status} to ${next}`);
    if (next === "ON_THE_WAY" && !this.isHomeDelivery) throw new InvalidTransitionError("Pickup orders are never sent out with a rider");
    if (next === "COMPLETED" && this.isHomeDelivery && this.#status !== "ON_THE_WAY") throw new InvalidTransitionError("A delivery must be on the way before it is delivered");
    this.#status = next; return this;
  }
  accept() { return this.#go("ACCEPTED"); }
  reject() { return this.#go("REJECTED"); }
  startPreparing() { return this.#go("PREPARING"); }
  markReady() { return this.#go("READY"); }
  dispatch() { return this.#go("ON_THE_WAY"); }
  complete() { return this.#go("COMPLETED"); }
  cancel() { return this.#go("CANCELLED"); }

  toApi() { return { order_id: this.id, buyer_id: this.buyerId, store_id: this.storeId, order_type: this.#type, payment: this.#pay, total_amount: this.#total, order_status: this.#status }; }
  static fromApi(o) {
    return new CustomerOrder({ id: o.order_id ?? o.id, buyer_id: o.buyer_id, store_id: o.store_id, type: o.order_type ?? o.type, pay: o.payment_method ?? o.payment ?? o.pay, total: o.total_amount ?? o.total, status: o.order_status ?? "PENDING" });
  }
}
