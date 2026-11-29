import { Router } from 'express';
import { pool, transaction } from '../config/db.js';
import { asyncRoute, authenticate, allowRoles, notify } from '../middleware/auth.js';
import { HttpError, validate, str, toId } from '../utils/validate.js';

const router = Router();
router.use(authenticate);

const one = async (sql, args = []) => (await pool.execute(sql, args))[0][0];

router.get('/dashboard', asyncRoute(async (req, res) => {
  const id = req.user.user_id;
  switch (req.user.role) {
    case 'BUYER': {
      const s = await one(`SELECT SUM(order_status IN ('PENDING','ACCEPTED','PREPARING','READY','ON_THE_WAY')) AS active_orders, SUM(order_status = 'COMPLETED') AS completed_orders
        FROM customer_orders WHERE buyer_id = ?`, [id]);
      const r = await one('SELECT COUNT(*) AS n FROM reviews WHERE buyer_id = ?', [id]);
      return res.json({ active_orders: Number(s.active_orders || 0), completed_orders: Number(s.completed_orders || 0), reviews_given: r.n });
    }
    case 'SELLER': {
      const store = await one('SELECT store_id, store_name, approval_status, is_open, rating, review_count FROM stores WHERE seller_id = ?', [id]);
      const profile = await one('SELECT verification_status FROM seller_profiles WHERE seller_id = ?', [id]);
      if (!store) return res.json({ store: null, verification_status: profile?.verification_status });
      const o = await one(`SELECT SUM(order_status = 'PENDING') AS new_orders, SUM(order_status IN ('ACCEPTED','PREPARING')) AS preparing, SUM(order_status = 'READY') AS ready,
        COALESCE(SUM(CASE WHEN order_status = 'COMPLETED' AND created_at >= DATE_FORMAT(NOW(), '%Y-%m-01') THEN subtotal - discount_amount END), 0) AS month_sales
        FROM customer_orders WHERE store_id = ?`, [store.store_id]);
      const f = await one('SELECT COUNT(*) AS n FROM foods WHERE store_id = ? AND is_archived = 0', [store.store_id]);
      return res.json({ store, verification_status: profile?.verification_status, new_orders: Number(o.new_orders || 0), preparing: Number(o.preparing || 0), ready: Number(o.ready || 0), month_sales: Number(o.month_sales), food_items: f.n });
    }
    case 'DELIVERY_MAN': {
      const p = await one('SELECT is_available FROM delivery_man_profiles WHERE delivery_man_id = ?', [id]);
      const open = await one("SELECT COUNT(*) AS n FROM deliveries d JOIN customer_orders o ON o.order_id = d.order_id WHERE d.delivery_status = 'PENDING' AND o.order_status = 'READY'");
      const d = await one(`SELECT SUM(delivery_status IN ('ASSIGNED','ON_THE_WAY')) AS active, SUM(delivery_status = 'DELIVERED') AS completed,
        COALESCE(SUM(CASE WHEN delivery_status = 'DELIVERED' THEN rider_earning END), 0) AS earnings FROM deliveries WHERE rider_id = ?`, [id]);
      return res.json({ is_available: Boolean(p?.is_available), open_requests: open.n, active_deliveries: Number(d.active || 0), completed: Number(d.completed || 0), earnings: Number(d.earnings) });
    }
    default: {
      const u = await one('SELECT COUNT(*) AS n FROM users');
      const ps = await one("SELECT COUNT(*) AS n FROM stores WHERE approval_status = 'PENDING'");
      const pv = await one("SELECT COUNT(*) AS n FROM seller_profiles WHERE verification_status = 'PENDING'");
      const ao = await one("SELECT COUNT(*) AS n FROM customer_orders WHERE order_status IN ('PENDING','ACCEPTED','PREPARING','READY','ON_THE_WAY')");
      const rev = await one("SELECT COALESCE(SUM(amount), 0) AS revenue, COALESCE(SUM(commission_amount), 0) AS commission FROM payments WHERE payment_status = 'PAID'");
      const oc = await one("SELECT COUNT(*) AS n FROM complaints WHERE status IN ('OPEN','IN_PROGRESS')");
      return res.json({ total_users: u.n, pending_stores: ps.n, pending_sellers: pv.n, active_orders: ao.n, revenue: Number(rev.revenue), commission: Number(rev.commission), open_complaints: oc.n });
    }
  }
}));

router.get('/notifications', asyncRoute(async (req, res) => {
  const [rows] = await pool.execute('SELECT notification_id, title, message, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC, notification_id DESC LIMIT 100', [req.user.user_id]);
  res.json(rows.map((r) => ({ ...r, is_read: Boolean(r.is_read) })));
}));
router.post('/notifications/read-all', asyncRoute(async (req, res) => {
  await pool.execute('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [req.user.user_id]);
  res.json({ message: 'All notifications marked as read.' });
}));
router.get('/notifications/unread-count', asyncRoute(async (req, res) => {
  const r = await one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.user_id]);
  res.json({ count: r.n });
}));

router.get('/reviews/mine', allowRoles('BUYER'), asyncRoute(async (req, res) => {
  const [reviews] = await pool.execute(`SELECT r.review_id, r.rating, r.comment, r.created_at, o.order_code, s.store_name FROM reviews r
    JOIN customer_orders o ON o.order_id = r.order_id JOIN stores s ON s.store_id = r.store_id WHERE r.buyer_id = ? ORDER BY r.created_at DESC`, [req.user.user_id]);
  const [awaiting] = await pool.execute(`SELECT o.order_id, o.order_code, s.store_name FROM customer_orders o JOIN stores s ON s.store_id = o.store_id
    WHERE o.buyer_id = ? AND o.order_status = 'COMPLETED' AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.order_id = o.order_id) ORDER BY o.created_at DESC`, [req.user.user_id]);
  res.json({ reviews, awaiting });
}));

router.post('/reviews', allowRoles('BUYER'), asyncRoute(async (req, res) => {
  const rating = Number(req.body?.rating), comment = str(req.body?.comment, 1000), orderId = toId(req.body?.order_id);
  validate((fail) => {
    if (!orderId) fail('order_id', 'Choose an order to review.');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail('rating', 'Choose a rating from 1 to 5 stars.');
  });
  const out = await transaction(async (conn) => {
    const [o] = await conn.execute("SELECT order_id, store_id FROM customer_orders WHERE order_id = ? AND buyer_id = ? AND order_status = 'COMPLETED'", [orderId, req.user.user_id]);
    if (!o[0]) throw new HttpError(400, 'You can only review your own completed orders.');
    try {
      await conn.execute('INSERT INTO reviews (order_id, buyer_id, store_id, rating, comment) VALUES (?,?,?,?,?)', [orderId, req.user.user_id, o[0].store_id, rating, comment || null]);
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'You have already reviewed this order.');
      throw e;
    }
    await recalcRating(conn, o[0].store_id);
    return { store_id: o[0].store_id };
  });
  res.status(201).json(out);
}));

export async function recalcRating(conn, storeId) {
  await conn.execute(`UPDATE stores SET
    rating = COALESCE((SELECT ROUND(AVG(rating), 2) FROM reviews WHERE store_id = ? AND is_hidden = 0), 0),
    review_count = (SELECT COUNT(*) FROM reviews WHERE store_id = ? AND is_hidden = 0) WHERE store_id = ?`, [storeId, storeId, storeId]);
}

router.post('/complaints', asyncRoute(async (req, res) => {
  const subject = str(req.body?.subject, 180), description = str(req.body?.description, 2000), orderId = toId(req.body?.order_id);
  validate((fail) => {
    if (subject.length < 4) fail('subject', 'Give your complaint a short subject (at least 4 characters).');
    if (description.length < 10) fail('description', 'Please describe the problem (at least 10 characters).');
  });
  if (orderId) {
    const [o] = await pool.execute('SELECT order_id FROM customer_orders o JOIN stores s ON s.store_id = o.store_id WHERE o.order_id = ? AND (o.buyer_id = ? OR s.seller_id = ?)', [orderId, req.user.user_id, req.user.user_id]);
    if (!o[0]) throw new HttpError(404, 'Order not found.');
  }
  const [x] = await pool.execute('INSERT INTO complaints (user_id, order_id, subject, description) VALUES (?,?,?,?)', [req.user.user_id, orderId, subject, description]);
  const [admins] = await pool.query("SELECT user_id FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'");
  for (const a of admins) await notify(pool, a.user_id, 'New complaint', subject);
  res.status(201).json({ complaint_id: x.insertId, status: 'OPEN' });
}));

export default router;
