import { HttpError } from './validate.js';

export const FINAL = ['REJECTED', 'COMPLETED', 'CANCELLED'];

/** Moves the kitchen (seller) may make. READY -> COMPLETED is only for pickup orders; riders handle delivery orders. */
export function sellerMoves(order) {
  const moves = { PENDING: ['ACCEPTED', 'REJECTED'], ACCEPTED: ['PREPARING'], PREPARING: ['READY'] };
  if (order.order_type === 'SELF_PICKUP') moves.READY = ['COMPLETED'];
  return moves[order.order_status] || [];
}

export function assertSellerMove(order, next) {
  if (!sellerMoves(order).includes(next)) {
    const hint = order.order_type === 'HOME_DELIVERY' && order.order_status === 'READY' ? ' A rider completes home-delivery orders.' : '';
    throw new HttpError(409, `An order that is ${order.order_status} cannot move to ${next}.${hint}`);
  }
}

export const buyerCanCancel = (order) => order.order_status === 'PENDING';
export const adminCanCancel = (order) => !FINAL.includes(order.order_status);

export const STATUS_TEXT = {
  ACCEPTED: 'was accepted by the kitchen',
  REJECTED: 'was declined by the kitchen',
  PREPARING: 'is being prepared',
  READY: 'is ready',
  ON_THE_WAY: 'is on the way',
  COMPLETED: 'has been completed',
  CANCELLED: 'was cancelled'
};
