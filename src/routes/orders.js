import { Router } from 'express';
import { pool, transaction } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncRoute, authenticate, allowRoles, notify } from '../middleware/auth.js';
import { HttpError, validate, str, toId, isLat, isLng } from '../utils/validate.js';
import { haversineKm } from '../utils/geo.js';
import { assertSellerMove, buyerCanCancel } from '../utils/orderflow.js';
import { applyStatus, newOrderCode, ORDER_SELECT, attachItems } from '../utils/orderops.js';
import { discountFor } from '../utils/coupons.js';

const router = Router();
router.use(authenticate);

const scope = (user) => {
  switch (user.role) {
    case 'BUYER': return ['WHERE o.buyer_id = ?', [user.user_id]];
    case 'SELLER': return ['WHERE s.seller_id = ?', [user.user_id]];
    case 'DELIVERY_MAN': return ['WHERE d.rider_id = ?', [user.user_id]];
    default: return ['WHERE 1 = 1', []];
  }
};

router.post('/coupon/check', allowRoles('BUYER'), asyncRoute(async (req, res) => {
  const code = str(req.body?.code, 40).toUpperCase();
  const subtotal = Number(req.body?.subtotal) || 0;
  if (!code) throw new HttpError(422, 'Enter a promo code.', { coupon_code: 'Required.' });
  const [rows] = await pool.execute('SELECT * FROM coupons WHERE code = ?', [code]);
  res.json({ code, discount: discountFor(rows[0], subtotal) });
}));

router.post('/', allowRoles('BUYER'), asyncRoute(async (req, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  const wallet = Object.keys(env.wallets).filter((k) => env.wallets[k]);
  const methods = [...wallet, 'Cash on Delivery'];
  const address = str(b.delivery_address, 255);
  const txRef = str(b.transaction_ref, 60);
  const lat = b.latitude, lng = b.longitude;
  const hasCoords = isLat(lat) && isLng(lng) && lat !== null && lng !== null && lat !== '';
  validate((fail) => {
    if (!items.length || items.length > 30) fail('items', 'Your cart must contain 1–30 different dishes.');
    if (!['HOME_DELIVERY', 'SELF_PICKUP'].includes(b.order_type)) fail('order_type', 'Choose delivery or pickup.');
    if (b.order_type === 'HOME_DELIVERY' && address.length < 8) fail('delivery_address', 'Enter a full delivery address (house, road, area).');
    if (!methods.includes(b.payment_method)) fail('payment_method', 'Choose an available payment method.');
    if (wallet.includes(b.payment_method) && !/^[A-Za-z0-9]{6,20}$/.test(txRef)) fail('transaction_ref', 'Enter the transaction ID from your payment (6–20 letters/numbers).');
  });

  const wanted = new Map();
  for (const it of items) {
    const id = toId(it.food_id), qty = Number(it.quantity);
    if (!id || !Number.isInteger(qty) || qty < 1 || qty > 20) throw new HttpError(400, 'Invalid cart item.');
    wanted.set(id, (wanted.get(id) || 0) + qty);
  }

  const order = await transaction(async (conn) => {
    const ids = [...wanted.keys()];
    const [foods] = await conn.query(`SELECT f.food_id, f.store_id, f.food_name, f.price, f.available, f.is_archived, s.approval_status, s.is_open, s.store_name, s.latitude, s.longitude, s.delivery_radius_km, s.seller_id
      FROM foods f JOIN stores s ON s.store_id = f.store_id WHERE f.food_id IN (${ids.map(() => '?').join(',')}) FOR UPDATE`, ids);
    if (foods.length !== ids.length || foods.some((f) => f.is_archived || !f.available || f.approval_status !== 'APPROVED')) throw new HttpError(409, 'One or more dishes in your cart are no longer available.');
    const store = foods[0];
    if (foods.some((f) => f.store_id !== store.store_id)) throw new HttpError(400, 'An order can contain dishes from one kitchen only.');
    if (!store.is_open) throw new HttpError(409, `${store.store_name} is currently closed.`);

    let distance = null;
    if (hasCoords && store.latitude != null) distance = haversineKm(Number(lat), Number(lng), Number(store.latitude), Number(store.longitude));
    if (b.order_type === 'HOME_DELIVERY' && distance != null && distance > store.delivery_radius_km) {
      throw new HttpError(422, `${store.store_name} delivers within ${store.delivery_radius_km} km. Your address is about ${distance.toFixed(1)} km away.`, { delivery_address: 'Outside this kitchen’s delivery area.' });
    }

    const lines = foods.map((f) => ({ ...f, quantity: wanted.get(f.food_id), line: Math.round(f.price * wanted.get(f.food_id) * 100) / 100 }));
    const subtotal = lines.reduce((n, l) => n + l.line, 0);

    let discount = 0, couponCode = null;
    const code = str(b.coupon_code, 40).toUpperCase();
    if (code) {
      const [c] = await conn.execute('SELECT * FROM coupons WHERE code = ? FOR UPDATE', [code]);
      discount = discountFor(c[0], subtotal);
      couponCode = code;
      await conn.execute('UPDATE coupons SET used_count = used_count + 1 WHERE coupon_id = ?', [c[0].coupon_id]);
    }
    const fee = b.order_type === 'HOME_DELIVERY' && subtotal < env.freeDeliveryOver ? env.deliveryFee : 0;
    const total = Math.round((subtotal - discount + fee) * 100) / 100;
    const commission = Math.round(((subtotal - discount) * env.commissionPercent) ) / 100;

    const [u] = await conn.execute('SELECT phone FROM users WHERE user_id = ?', [req.user.user_id]);
    const code2 = newOrderCode();
    const [o] = await conn.execute(`INSERT INTO customer_orders (order_code, buyer_id, store_id, order_type, delivery_address, delivery_latitude, delivery_longitude, contact_phone, note,
      payment_method, subtotal, discount_amount, delivery_fee, total_amount, coupon_code) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [code2, req.user.user_id, store.store_id, b.order_type, b.order_type === 'HOME_DELIVERY' ? address : null, hasCoords ? lat : null, hasCoords ? lng : null, u[0].phone || '', str(b.note, 300) || null, b.payment_method, subtotal, discount, fee, total, couponCode]);
    for (const l of lines) {
      await conn.execute('INSERT INTO order_items (order_id, food_id, food_name, unit_price, quantity, line_total) VALUES (?,?,?,?,?,?)', [o.insertId, l.food_id, l.food_name, l.price, l.quantity, l.line]);
    }
    await conn.execute('INSERT INTO payments (order_id, amount, commission_amount, method, transaction_ref) VALUES (?,?,?,?,?)', [o.insertId, total, commission, b.payment_method, txRef || null]);
    if (b.order_type === 'HOME_DELIVERY') await conn.execute('INSERT INTO deliveries (order_id, rider_earning) VALUES (?, ?)', [o.insertId, env.riderPayout]);
    await notify(conn, req.user.user_id, 'Order placed', `Your order ${code2} was sent to ${store.store_name}.`);
    await notify(conn, store.seller_id, 'New order', `Order ${code2} is waiting for you to accept.`);
    return { order_id: o.insertId, order_code: code2, total_amount: total, order_status: 'PENDING' };
  });
  res.status(201).json(order);
}));

router.get('/', asyncRoute(async (req, res) => {
  const [where, args] = scope(req.user);
  const [rows] = await pool.query(`${ORDER_SELECT} ${where} ORDER BY o.created_at DESC LIMIT 300`, args);
  res.json(await attachItems(pool, rows));
}));

router.get('/:id', asyncRoute(async (req, res) => {
  const id = toId(req.params.id);
  const [where, args] = scope(req.user);
  const [rows] = id ? await pool.query(`${ORDER_SELECT} ${where} AND o.order_id = ?`, [...args, id]) : [[]];
  if (!rows[0]) throw new HttpError(404, 'Order not found.');
  const [order] = await attachItems(pool, rows);
  if (order.delivery_id && order.order_status === 'ON_THE_WAY') {
    const [loc] = await pool.execute('SELECT latitude, longitude, recorded_at FROM delivery_locations WHERE delivery_id = ? ORDER BY recorded_at DESC LIMIT 1', [order.delivery_id]);
    order.rider_location = loc[0] || null;
  }
  res.json(order);
}));

router.post('/:id/cancel', allowRoles('BUYER'), asyncRoute(async (req, res) => {
  await transaction(async (conn) => {
    const [rows] = await conn.execute('SELECT o.*, s.seller_id FROM customer_orders o JOIN stores s ON s.store_id = o.store_id WHERE o.order_id = ? AND o.buyer_id = ? FOR UPDATE', [toId(req.params.id), req.user.user_id]);
    const o = rows[0];
    if (!o) throw new HttpError(404, 'Order not found.');
    if (!buyerCanCancel(o)) throw new HttpError(409, 'The kitchen has already started on this order, so it can no longer be cancelled here. Please contact support.');
    await applyStatus(conn, o, 'CANCELLED');
    await notify(conn, o.seller_id, 'Order cancelled', `Order ${o.order_code} was cancelled by the customer.`);
  });
  res.json({ order_status: 'CANCELLED' });
}));

router.post('/:id/status', allowRoles('SELLER'), asyncRoute(async (req, res) => {
  const next = req.body?.status;
  const status = await transaction(async (conn) => {
    const [rows] = await conn.execute('SELECT o.*, s.seller_id FROM customer_orders o JOIN stores s ON s.store_id = o.store_id WHERE o.order_id = ? FOR UPDATE', [toId(req.params.id)]);
    const o = rows[0];
    if (!o || o.seller_id !== req.user.user_id) throw new HttpError(404, 'Order not found.');
    assertSellerMove(o, next);
    await applyStatus(conn, o, next);
    return next;
  });
  res.json({ order_status: status });
}));

export default router;
