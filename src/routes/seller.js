import { Router } from 'express';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncRoute, authenticate, allowRoles } from '../middleware/auth.js';
import { HttpError, validate, str, toId, isLat, isLng } from '../utils/validate.js';

const router = Router();
router.use(authenticate, allowRoles('SELLER'));

const myStore = async (userId) => (await pool.execute('SELECT * FROM stores WHERE seller_id = ?', [userId]))[0][0];

router.get('/store', asyncRoute(async (req, res) => {
  const [rows] = await pool.execute(`SELECT s.*, sp.verification_status FROM seller_profiles sp LEFT JOIN stores s ON s.seller_id = sp.seller_id WHERE sp.seller_id = ?`, [req.user.user_id]);
  const row = rows[0] || {};
  res.json({ store: row.store_id ? row : null, verification_status: row.verification_status });
}));

router.put('/store', asyncRoute(async (req, res) => {
  const b = req.body || {};
  const d = { store_name: str(b.store_name, 150), description: str(b.description, 1000), area: str(b.area, 100), address: str(b.address, 255), radius: Number(b.delivery_radius_km) };
  validate((fail) => {
    if (d.store_name.length < 3) fail('store_name', 'Kitchen name must be at least 3 characters.');
    if (d.description.length < 20) fail('description', 'Describe your kitchen in at least 20 characters so buyers know what to expect.');
    if (d.area.length < 2) fail('area', 'Enter your neighbourhood, e.g. Dhanmondi.');
    if (d.address.length < 8) fail('address', 'Enter the pickup address (house, road, area).');
    if (!(isLat(b.latitude) && isLng(b.longitude)) || b.latitude === '' || b.longitude === '') fail('latitude', 'Set your kitchen location so nearby buyers can find you.');
    if (!(d.radius >= 1 && d.radius <= 30)) fail('delivery_radius_km', 'Delivery radius must be between 1 and 30 km.');
  });
  const existing = await myStore(req.user.user_id);
  if (existing) {
    const status = existing.approval_status === 'REJECTED' ? 'PENDING' : existing.approval_status;
    await pool.execute(`UPDATE stores SET store_name=?, description=?, area=?, address=?, latitude=?, longitude=?, delivery_radius_km=?, is_open=?, approval_status=? WHERE store_id=?`,
      [d.store_name, d.description, d.area, d.address, b.latitude, b.longitude, d.radius, b.is_open === false ? 0 : 1, status, existing.store_id]);
  } else {
    await pool.execute('INSERT INTO stores (seller_id, store_name, description, area, address, latitude, longitude, delivery_radius_km) VALUES (?,?,?,?,?,?,?,?)',
      [req.user.user_id, d.store_name, d.description, d.area, d.address, b.latitude, b.longitude, d.radius || env.defaultRadiusKm]);
  }
  res.json({ store: await myStore(req.user.user_id) });
}));

async function requireStore(userId) {
  const s = await myStore(userId);
  if (!s) throw new HttpError(409, 'Set up your kitchen first.');
  return s;
}

router.get('/foods', asyncRoute(async (req, res) => {
  const s = await myStore(req.user.user_id);
  if (!s) return res.json([]);
  const [rows] = await pool.execute(`SELECT f.food_id, f.category_id, f.food_name, f.description, f.price, f.old_price, f.available, f.prep_time, f.popular, c.category_name AS category, c.emoji
    FROM foods f LEFT JOIN categories c ON c.category_id = f.category_id WHERE f.store_id = ? AND f.is_archived = 0 ORDER BY f.created_at DESC`, [s.store_id]);
  res.json(rows.map((r) => ({ ...r, available: Boolean(r.available), popular: Boolean(r.popular) })));
}));

function foodInput(b) {
  const f = { name: str(b.food_name, 150), description: str(b.description, 500), price: Number(b.price), old: b.old_price === '' || b.old_price == null ? null : Number(b.old_price), category_id: toId(b.category_id), prep: str(b.prep_time, 50) };
  validate((fail) => {
    if (f.name.length < 2) fail('food_name', 'Dish name must be at least 2 characters.');
    if (!(f.price > 0 && f.price <= 100000)) fail('price', 'Enter a price greater than 0.');
    if (f.old !== null && !(f.old > f.price)) fail('old_price', 'Original price must be higher than the current price.');
    if (!f.category_id) fail('category_id', 'Choose a category.');
  });
  return f;
}

router.post('/foods', asyncRoute(async (req, res) => {
  const s = await requireStore(req.user.user_id);
  const f = foodInput(req.body || {});
  const [x] = await pool.execute('INSERT INTO foods (store_id, category_id, food_name, description, price, old_price, prep_time, popular) VALUES (?,?,?,?,?,?,?,?)',
    [s.store_id, f.category_id, f.name, f.description || null, f.price, f.old, f.prep || null, req.body.popular ? 1 : 0]);
  res.status(201).json({ food_id: x.insertId });
}));

async function ownedFood(userId, id) {
  const [rows] = await pool.execute('SELECT f.food_id FROM foods f JOIN stores s ON s.store_id = f.store_id WHERE f.food_id = ? AND s.seller_id = ? AND f.is_archived = 0', [toId(id), userId]);
  if (!rows[0]) throw new HttpError(404, 'Dish not found.');
}

router.put('/foods/:id', asyncRoute(async (req, res) => {
  await ownedFood(req.user.user_id, req.params.id);
  const f = foodInput(req.body || {});
  await pool.execute('UPDATE foods SET category_id=?, food_name=?, description=?, price=?, old_price=?, prep_time=?, popular=? WHERE food_id=?',
    [f.category_id, f.name, f.description || null, f.price, f.old, f.prep || null, req.body.popular ? 1 : 0, req.params.id]);
  res.json({ message: 'Dish updated.' });
}));

router.patch('/foods/:id/availability', asyncRoute(async (req, res) => {
  await ownedFood(req.user.user_id, req.params.id);
  await pool.execute('UPDATE foods SET available = ? WHERE food_id = ?', [req.body?.available ? 1 : 0, req.params.id]);
  res.json({ available: Boolean(req.body?.available) });
}));

router.delete('/foods/:id', asyncRoute(async (req, res) => {
  await ownedFood(req.user.user_id, req.params.id);
  // Archived rather than deleted so past orders keep their item history.
  await pool.execute('UPDATE foods SET is_archived = 1, available = 0 WHERE food_id = ?', [req.params.id]);
  res.json({ message: 'Dish removed.' });
}));

router.patch('/store/open', asyncRoute(async (req, res) => {
  const s = await requireStore(req.user.user_id);
  await pool.execute('UPDATE stores SET is_open = ? WHERE store_id = ?', [req.body?.is_open ? 1 : 0, s.store_id]);
  res.json({ is_open: Boolean(req.body?.is_open) });
}));

router.get('/reports', asyncRoute(async (req, res) => {
  const s = await myStore(req.user.user_id);
  const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 90);
  if (!s) return res.json({ days: [], totals: { orders: 0, sales: 0, average: 0 }, rating: 0, review_count: 0 });
  const [daily] = await pool.execute(`SELECT DATE(created_at) AS day, COUNT(*) AS orders, COALESCE(SUM(subtotal - discount_amount), 0) AS sales
    FROM customer_orders WHERE store_id = ? AND order_status = 'COMPLETED' AND created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY) GROUP BY DATE(created_at) ORDER BY day`, [s.store_id, days - 1]);
  const orders = daily.reduce((n, r) => n + r.orders, 0), sales = daily.reduce((n, r) => n + Number(r.sales), 0);
  const [top] = await pool.execute(`SELECT oi.food_name, SUM(oi.quantity) AS sold FROM order_items oi JOIN customer_orders o ON o.order_id = oi.order_id
    WHERE o.store_id = ? AND o.order_status = 'COMPLETED' AND o.created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY) GROUP BY oi.food_name ORDER BY sold DESC LIMIT 5`, [s.store_id, days - 1]);
  res.json({ days: daily.map((r) => ({ day: r.day, orders: r.orders, sales: Number(r.sales) })), totals: { orders, sales, average: orders ? Math.round(sales / orders) : 0 }, top_items: top, rating: s.rating, review_count: s.review_count, period_days: days });
}));

export default router;
