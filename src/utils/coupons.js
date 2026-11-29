import { HttpError } from './validate.js';

/** Validates a coupon row against a subtotal and returns the discount amount. Throws a friendly error when unusable. */
export function discountFor(coupon, subtotal) {
  if (!coupon || !coupon.is_active) throw new HttpError(422, 'That promo code is not valid.', { coupon_code: 'Invalid code.' });
  if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) throw new HttpError(422, 'That promo code has expired.', { coupon_code: 'Expired.' });
  if (coupon.usage_limit != null && coupon.used_count >= coupon.usage_limit) throw new HttpError(422, 'That promo code has been fully used.', { coupon_code: 'No longer available.' });
  if (subtotal < coupon.min_order) throw new HttpError(422, `Add ৳${coupon.min_order - subtotal} more to use this code (minimum ৳${coupon.min_order}).`, { coupon_code: 'Minimum not met.' });
  let amount = coupon.discount_type === 'PERCENT' ? (subtotal * coupon.discount_value) / 100 : coupon.discount_value;
  if (coupon.max_discount != null) amount = Math.min(amount, coupon.max_discount);
  return Math.round(Math.min(amount, subtotal) * 100) / 100;
}
