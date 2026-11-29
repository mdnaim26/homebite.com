import { Router } from 'express';
import { pool, transaction } from '../config/db.js';
import { asyncRoute, authenticate, allowRoles, notify } from '../middleware/auth.js';
import { HttpError, validate, str, toId } from '../utils/validate.js';
import { adminCanCancel } from '../utils/orderflow.js';
import { applyStatus, ORDER_SELECT, attachItems } from '../utils/orderops.js';
import { recalcRating } from './account.js';

const router = Router();
router.use(authenticate, allowRoles('ADMIN'));

const like = (q) => `%${String(q || '').trim().slice(0, 60)}%`;

router.get('/users', asyncRoute(async (req, res) => {
  const args = [];
  let sql = 'SELECT user_id, full_name, email, phone, role, status, created_at, last_login_at FROM users WHERE 1 = 1';
  if (['BUYER', 'SELLER', 'DELIVERY_MAN', 'ADMIN'].includes(req.query.role)) { sql += ' AND role = ?'; args.push(req.query.role); }
  if (req.query.q) { sql += ' AND (full_name LIKE ? OR email LIKE ? OR phone LIKE ?)'; args.push(like(req.query.q), like(req.query.q), like(req.query.q)); }
  const [rows] = await pool.query(sql + ' ORDER BY created_at DESC LIMIT 500', args);
  res.json(rows);
}));

router.patch('/users/:id/status', asyncRoute(async (req, res) => {
  const status = req.body?.status, id = toId(req.params.id);
  if (!['ACTIVE', 'SUSPENDED'].includes(status)) throw new HttpError(400, 'Invalid status.');
  if (id === req.user.user_id) throw new HttpError(409, 'You cannot change your own account status.');
  const [x] = await pool.execute('UPDATE users SET status = ? WHERE user_id = ?', [status, id]);
  if (!x.affectedRows) throw new HttpError(404, 'User not found.');
  res.json({ status });
}));

router.get('/sellers', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT u.user_id, u.full_name, u.email, u.phone, u.status, sp.business_name, sp.verification_status, s.store_name, s.approval_status
    FROM seller_profiles sp JOIN users u ON u.user_id = sp.seller_id LEFT JOIN stores s ON s.seller_id = u.user_id ORDER BY sp.verification_status = 'PENDING' DESC, u.created_at DESC LIMIT 500`);
  res.json(rows);
}));

router.patch('/sellers/:id/verification', asyncRoute(async (req, res) => {
  const status = req.body?.status;
  if (!['VERIFIED', 'REJECTED'].includes(status)) throw new HttpError(400, 'Invalid verification status.');
  const [x] = await pool.execute('UPDATE seller_profiles SET verification_status = ?, verified_at = IF(? = "VERIFIED", NOW(), NULL) WHERE seller_id = ?', [status, status, toId(req.params.id)]);
  if (!x.affectedRows) throw new HttpError(404, 'Seller not found.');
  await notify(pool, toId(req.params.id), 'Seller verification', status === 'VERIFIED' ? 'Your seller account has been verified.' : 'Your seller verification was not approved. Please contact support.');
  res.json({ verification_status: status });
}));

router.get('/stores', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT s.store_id, s.store_name, s.area, s.address, s.approval_status, s.is_open, s.rating, s.review_count, u.full_name AS seller_name, sp.verification_status
    FROM stores s JOIN users u ON u.user_id = s.seller_id LEFT JOIN seller_profiles sp ON sp.seller_id = s.seller_id ORDER BY s.approval_status = 'PENDING' DESC, s.created_at DESC LIMIT 500`);
  res.json(rows);
}));

router.patch('/stores/:id/approval', asyncRoute(async (req, res) => {
  const status = req.body?.status, id = toId(req.params.id);
  if (!['APPROVED', 'REJECTED'].includes(status)) throw new HttpError(400, 'Invalid approval status.');
  const [rows] = await pool.execute('SELECT s.seller_id, s.store_name, sp.verification_status FROM stores s JOIN seller_profiles sp ON sp.seller_id = s.seller_id WHERE s.store_id = ?', [id]);
  if (!rows[0]) throw new HttpError(404, 'Kitchen not found.');
  if (status === 'APPROVED' && rows[0].verification_status !== 'VERIFIED') throw new HttpError(409, 'Verify the seller before approving their kitchen.');
  await pool.execute('UPDATE stores SET approval_status = ? WHERE store_id = ?', [status, id]);
  await notify(pool, rows[0].seller_id, status === 'APPROVED' ? 'Kitchen approved' : 'Kitchen not approved',
    status === 'APPROVED' ? `${rows[0].store_name} is now visible to customers nearby.` : `${rows[0].store_name} was not approved. Update your details and resubmit.`);
  res.json({ approval_status: status });
}));

router.get('/foods', asyncRoute(async (req, res) => {
  const args = [];
  let sql = `SELECT f.food_id, f.food_name, f.price, f.available, s.store_name, c.category_name AS category FROM foods f JOIN stores s ON s.store_id = f.store_id
    LEFT JOIN categories c ON c.category_id = f.category_id WHERE f.is_archived = 0`;
  if (req.query.q) { sql += ' AND (f.food_name LIKE ? OR s.store_name LIKE ?)'; args.push(like(req.query.q), like(req.query.q)); }
  const [rows] = await pool.query(sql + ' ORDER BY f.created_at DESC LIMIT 500', args);
  res.json(rows.map((r) => ({ ...r, available: Boolean(r.available) })));
}));

router.patch('/foods/:id/availability', asyncRoute(async (req, res) => {
  await pool.execute('UPDATE foods SET available = ? WHERE food_id = ?', [req.body?.available ? 1 : 0, toId(req.params.id)]);
  res.json({ available: Boolean(req.body?.available) });
}));

router.get('/orders', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`${ORDER_SELECT} ORDER BY o.created_at DESC LIMIT 300`);
  res.json(await attachItems(pool, rows));
}));

router.post('/orders/:id/cancel', asyncRoute(async (req, res) => {
  await transaction(async (conn) => {
    const [rows] = await conn.execute('SELECT * FROM customer_orders WHERE order_id = ? FOR UPDATE', [toId(req.params.id)]);
    if (!rows[0]) throw new HttpError(404, 'Order not found.');
    if (!adminCanCancel(rows[0])) throw new HttpError(409, 'This order is already closed.');
    await applyStatus(conn, rows[0], 'CANCELLED');
  });
  res.json({ order_status: 'CANCELLED' });
}));

router.get('/deliveries', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT o.order_code, o.order_type, o.order_status, d.delivery_id, d.delivery_status, d.rider_earning, ru.full_name AS rider_name, s.store_name
    FROM customer_orders o JOIN stores s ON s.store_id = o.store_id LEFT JOIN deliveries d ON d.order_id = o.order_id LEFT JOIN users ru ON ru.user_id = d.rider_id ORDER BY o.created_at DESC LIMIT 300`);
  res.json(rows);
}));

router.get('/payments', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT p.payment_id, p.method, p.amount, p.commission_amount, p.payment_status, p.transaction_ref, p.created_at, o.order_code, s.store_name
    FROM payments p JOIN customer_orders o ON o.order_id = p.order_id JOIN stores s ON s.store_id = o.store_id ORDER BY p.created_at DESC LIMIT 300`);
  res.json(rows);
}));

router.patch('/payments/:id', asyncRoute(async (req, res) => {
  const status = req.body?.status;
  if (!['PAID', 'FAILED', 'REFUNDED'].includes(status)) throw new HttpError(400, 'Invalid payment status.');
  const [x] = await pool.execute('UPDATE payments SET payment_status = ?, paid_at = IF(? = "PAID", NOW(), paid_at) WHERE payment_id = ?', [status, status, toId(req.params.id)]);
  if (!x.affectedRows) throw new HttpError(404, 'Payment not found.');
  res.json({ payment_status: status });
}));

router.get('/complaints', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT c.complaint_id, c.subject, c.description, c.status, c.resolution, c.created_at, u.full_name, u.role, o.order_code
    FROM complaints c JOIN users u ON u.user_id = c.user_id LEFT JOIN customer_orders o ON o.order_id = c.order_id ORDER BY c.status IN ('OPEN','IN_PROGRESS') DESC, c.created_at DESC LIMIT 300`);
  res.json(rows);
}));

router.patch('/complaints/:id', asyncRoute(async (req, res) => {
  const status = req.body?.status, resolution = str(req.body?.resolution, 1000);
  validate((fail) => {
    if (!['IN_PROGRESS', 'RESOLVED', 'REJECTED'].includes(status)) fail('status', 'Invalid status.');
  });
  const [rows] = await pool.execute('SELECT user_id, subject FROM complaints WHERE complaint_id = ?', [toId(req.params.id)]);
  if (!rows[0]) throw new HttpError(404, 'Complaint not found.');
  await pool.execute('UPDATE complaints SET status = ?, resolution = ?, resolved_at = IF(? = "IN_PROGRESS", NULL, NOW()) WHERE complaint_id = ?', [status, resolution || null, status, toId(req.params.id)]);
  await notify(pool, rows[0].user_id, 'Complaint update', `Your complaint "${rows[0].subject}" is now ${status.replace('_', ' ').toLowerCase()}.`);
  res.json({ status });
}));

router.get('/reviews', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT r.review_id, r.rating, r.comment, r.is_hidden, r.created_at, u.full_name AS buyer_name, s.store_name
    FROM reviews r JOIN users u ON u.user_id = r.buyer_id JOIN stores s ON s.store_id = r.store_id ORDER BY r.created_at DESC LIMIT 300`);
  res.json(rows.map((r) => ({ ...r, is_hidden: Boolean(r.is_hidden) })));
}));

router.patch('/reviews/:id', asyncRoute(async (req, res) => {
  await transaction(async (conn) => {
    const [rows] = await conn.execute('SELECT store_id FROM reviews WHERE review_id = ? FOR UPDATE', [toId(req.params.id)]);
    if (!rows[0]) throw new HttpError(404, 'Review not found.');
    await conn.execute('UPDATE reviews SET is_hidden = ? WHERE review_id = ?', [req.body?.hidden ? 1 : 0, toId(req.params.id)]);
    await recalcRating(conn, rows[0].store_id);
  });
  res.json({ hidden: Boolean(req.body?.hidden) });
}));

router.get('/reports', asyncRoute(async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
  const [[t]] = await pool.query(`SELECT COUNT(*) AS orders, SUM(order_status = 'COMPLETED') AS completed, SUM(order_status IN ('CANCELLED','REJECTED')) AS lost,
    COALESCE(SUM(CASE WHEN order_status = 'COMPLETED' THEN total_amount END), 0) AS gmv FROM customer_orders WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)`, [days - 1]);
  const [[c]] = await pool.query(`SELECT COALESCE(SUM(p.commission_amount), 0) AS commission FROM payments p JOIN customer_orders o ON o.order_id = p.order_id
    WHERE o.order_status = 'COMPLETED' AND o.created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)`, [days - 1]);
  const [daily] = await pool.query(`SELECT DATE(created_at) AS day, COUNT(*) AS orders, COALESCE(SUM(CASE WHEN order_status = 'COMPLETED' THEN total_amount END), 0) AS sales
    FROM customer_orders WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY) GROUP BY DATE(created_at) ORDER BY day`, [Math.min(days, 14) - 1]);
  const [top] = await pool.query(`SELECT s.store_name, COUNT(*) AS orders, COALESCE(SUM(o.total_amount), 0) AS sales FROM customer_orders o JOIN stores s ON s.store_id = o.store_id
    WHERE o.order_status = 'COMPLETED' AND o.created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY) GROUP BY s.store_id ORDER BY sales DESC LIMIT 5`, [days - 1]);
  res.json({ period_days: days, orders: t.orders, completed: Number(t.completed || 0), lost: Number(t.lost || 0), gmv: Number(t.gmv), commission: Number(c.commission), daily: daily.map((r) => ({ ...r, sales: Number(r.sales) })), top_stores: top.map((r) => ({ ...r, sales: Number(r.sales) })) });
}));

export default router;
