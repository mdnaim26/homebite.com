import { Router } from 'express';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncRoute } from '../middleware/auth.js';
import { HttpError, toId, isLat, isLng } from '../utils/validate.js';
import { distanceSql, boundingBox, etaMinutes } from '../utils/geo.js';

const router = Router();

const STORE_COLS = `s.store_id, s.store_name, s.description, s.area, s.address, s.latitude, s.longitude, s.delivery_radius_km,
  s.is_open, s.rating, s.review_count,
  (SELECT GROUP_CONCAT(DISTINCT c.category_name ORDER BY c.category_name SEPARATOR ',')
     FROM foods f JOIN categories c ON c.category_id = f.category_id
     WHERE f.store_id = s.store_id AND f.is_archived = 0 AND f.available = 1) AS categories,
  (SELECT COUNT(*) FROM foods f WHERE f.store_id = s.store_id AND f.is_archived = 0 AND f.available = 1) AS dishes_available`;

const shapeStore = (s) => ({
  ...s,
  categories: s.categories ? s.categories.split(',') : [],
  ...(s.distance_km != null ? { distance_km: Math.round(s.distance_km * 10) / 10, eta_minutes: etaMinutes(s.distance_km), delivers_here: s.distance_km <= s.delivery_radius_km } : {})
});

router.get('/config', (req, res) => {
  const payment_methods = Object.entries(env.wallets)
    .filter(([, number]) => number)
    .map(([name, number]) => ({ name, type: 'WALLET', account: number }));
  payment_methods.push({ name: 'Cash on Delivery', type: 'COD' });
  res.json({ currency: 'BDT', delivery_fee: env.deliveryFee, free_delivery_over: env.freeDeliveryOver, payment_methods });
});

router.get('/categories', asyncRoute(async (req, res) => {
  const [rows] = await pool.execute('SELECT category_id, category_name, emoji FROM categories ORDER BY category_name');
  res.json(rows);
}));

router.get('/public/stats', asyncRoute(async (req, res) => {
  const [[s]] = await pool.query("SELECT COUNT(*) AS kitchens FROM stores WHERE approval_status = 'APPROVED'");
  const [[f]] = await pool.query("SELECT COUNT(*) AS dishes FROM foods f JOIN stores s ON s.store_id = f.store_id WHERE s.approval_status = 'APPROVED' AND f.is_archived = 0 AND f.available = 1");
  res.json({ kitchens: s.kitchens, dishes: f.dishes });
}));

/** Areas that currently have approved kitchens, with a centre point, for the "choose your area" fallback. */
router.get('/areas', asyncRoute(async (req, res) => {
  const [rows] = await pool.query(`SELECT area, COUNT(*) AS kitchens, AVG(latitude) AS latitude, AVG(longitude) AS longitude
    FROM stores WHERE approval_status = 'APPROVED' AND area IS NOT NULL AND area <> '' AND latitude IS NOT NULL
    GROUP BY area ORDER BY kitchens DESC, area`);
  res.json(rows);
}));

router.get('/stores/nearby', asyncRoute(async (req, res) => {
  const lat = Number(req.query.lat), lng = Number(req.query.lng);
  if (!isLat(req.query.lat) || !isLng(req.query.lng)) throw new HttpError(400, 'Valid lat and lng are required.');
  const radius = Math.min(Math.max(Number(req.query.radius_km) || 15, 1), 50);
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 60);
  const q = String(req.query.q || '').trim().slice(0, 60);
  const box = boundingBox(lat, lng, radius);
  const dist = distanceSql('s.latitude', 's.longitude');
  const args = [lat, lng, lat, box.minLat, box.maxLat, box.minLng, box.maxLng];
  let sql = `SELECT ${STORE_COLS}, ${dist} AS distance_km FROM stores s
    WHERE s.approval_status = 'APPROVED' AND s.latitude IS NOT NULL AND s.latitude BETWEEN ? AND ? AND s.longitude BETWEEN ? AND ?`;
  if (q) {
    sql += ` AND (s.store_name LIKE ? OR EXISTS (SELECT 1 FROM foods f WHERE f.store_id = s.store_id AND f.is_archived = 0 AND f.food_name LIKE ?))`;
    args.push(`%${q}%`, `%${q}%`);
  }
  sql += ' HAVING distance_km <= ? ORDER BY s.is_open DESC, distance_km ASC LIMIT ?';
  args.push(radius, limit);
  const [rows] = await pool.query(sql, args);
  res.json(rows.map(shapeStore));
}));

router.get('/stores', asyncRoute(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const area = String(req.query.area || '').trim().slice(0, 100);
  const args = [];
  let sql = `SELECT ${STORE_COLS} FROM stores s WHERE s.approval_status = 'APPROVED'`;
  if (area) { sql += ' AND s.area = ?'; args.push(area); }
  if (q) { sql += ' AND s.store_name LIKE ?'; args.push(`%${q}%`); }
  const [rows] = await pool.query(sql + ' ORDER BY s.rating DESC, s.store_name LIMIT 60', args);
  res.json(rows.map(shapeStore));
}));

router.get('/stores/:id', asyncRoute(async (req, res) => {
  const id = toId(req.params.id);
  if (!id) throw new HttpError(404, 'Kitchen not found.');
  const [rows] = await pool.execute(`SELECT ${STORE_COLS} FROM stores s WHERE s.store_id = ? AND s.approval_status = 'APPROVED'`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Kitchen not found.');
  const [foods] = await pool.execute(`SELECT f.food_id, f.food_name, f.description, f.price, f.old_price, f.available, f.prep_time, f.popular, c.category_name AS category, c.emoji
    FROM foods f LEFT JOIN categories c ON c.category_id = f.category_id WHERE f.store_id = ? AND f.is_archived = 0 ORDER BY f.available DESC, f.popular DESC, f.food_name`, [id]);
  const [reviews] = await pool.execute(`SELECT r.rating, r.comment, r.created_at, u.full_name FROM reviews r JOIN users u ON u.user_id = r.buyer_id
    WHERE r.store_id = ? AND r.is_hidden = 0 ORDER BY r.created_at DESC LIMIT 10`, [id]);
  res.json({ store: shapeStore(rows[0]), foods, reviews: reviews.map((r) => ({ ...r, full_name: r.full_name.split(' ')[0] })) });
}));

export default router;
