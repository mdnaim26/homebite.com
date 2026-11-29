import { notify } from '../middleware/auth.js';
import { STATUS_TEXT } from './orderflow.js';

/** Single place where an order changes status, so seller, rider and admin paths cascade identically. */
export async function applyStatus(conn, order, next) {
  const id = order.order_id;
  await conn.execute('UPDATE customer_orders SET order_status = ? WHERE order_id = ?', [next, id]);

  if (next === 'REJECTED' || next === 'CANCELLED') {
    await conn.execute("UPDATE deliveries SET delivery_status = 'CANCELLED' WHERE order_id = ?", [id]);
    await conn.execute("UPDATE payments SET payment_status = IF(payment_status = 'PAID', 'REFUNDED', 'FAILED') WHERE order_id = ?", [id]);
  }
  if (next === 'COMPLETED') {
    await conn.execute("UPDATE payments SET payment_status = 'PAID', paid_at = NOW() WHERE order_id = ? AND method = 'Cash on Delivery' AND payment_status = 'PENDING'", [id]);
  }
  if (STATUS_TEXT[next]) await notify(conn, order.buyer_id, 'Order update', `Your order ${order.order_code} ${STATUS_TEXT[next]}.`);
}

export const newOrderCode = () => 'HB' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();

export const ORDER_SELECT = `SELECT o.order_id, o.order_code, o.buyer_id, o.store_id, o.order_type, o.delivery_address, o.delivery_latitude, o.delivery_longitude,
  o.contact_phone, o.note, o.payment_method, o.subtotal, o.discount_amount, o.delivery_fee, o.total_amount, o.coupon_code, o.order_status, o.created_at,
  s.store_name, s.area AS store_area, s.address AS store_address, s.latitude AS store_latitude, s.longitude AS store_longitude, s.seller_id,
  u.full_name AS buyer_name, p.payment_status, p.transaction_ref, p.commission_amount,
  d.delivery_id, d.delivery_status, d.rider_id, d.rider_earning, ru.full_name AS rider_name, ru.phone AS rider_phone,
  EXISTS (SELECT 1 FROM reviews r WHERE r.order_id = o.order_id) AS reviewed
  FROM customer_orders o
  JOIN stores s ON s.store_id = o.store_id
  JOIN users u ON u.user_id = o.buyer_id
  LEFT JOIN payments p ON p.order_id = o.order_id
  LEFT JOIN deliveries d ON d.order_id = o.order_id
  LEFT JOIN users ru ON ru.user_id = d.rider_id`;

export async function attachItems(pool, rows) {
  if (!rows.length) return rows;
  const ids = rows.map((r) => r.order_id);
  const [items] = await pool.query(`SELECT order_id, food_id, food_name, unit_price, quantity, line_total FROM order_items WHERE order_id IN (${ids.map(() => '?').join(',')})`, ids);
  const byOrder = new Map();
  for (const it of items) (byOrder.get(it.order_id) || byOrder.set(it.order_id, []).get(it.order_id)).push(it);
  return rows.map((r) => ({ ...r, reviewed: Boolean(r.reviewed), items: byOrder.get(r.order_id) || [] }));
}
