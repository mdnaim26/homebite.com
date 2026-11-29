import { Router } from 'express';
import { pool, transaction } from '../config/db.js';
import { asyncRoute, authenticate, allowRoles, notify } from '../middleware/auth.js';
import { HttpError, toId, isLat, isLng } from '../utils/validate.js';
import { applyStatus } from '../utils/orderops.js';

const router = Router();
router.use(authenticate, allowRoles('DELIVERY_MAN'));

const JOB_SELECT = `SELECT d.delivery_id, d.delivery_status, d.rider_earning, d.assigned_at, d.completed_at, o.order_id, o.order_code, o.order_status, o.delivery_address, o.contact_phone,
  o.total_amount, o.payment_method, p.payment_status, u.full_name AS buyer_name, s.store_name, s.address AS store_address, s.area AS store_area
  FROM deliveries d JOIN customer_orders o ON o.order_id = d.order_id JOIN stores s ON s.store_id = o.store_id JOIN users u ON u.user_id = o.buyer_id LEFT JOIN payments p ON p.order_id = o.order_id`;

router.patch('/availability', asyncRoute(async (req, res) => {
  const on = req.body?.is_available === true;
  await pool.execute('UPDATE delivery_man_profiles SET is_available = ? WHERE delivery_man_id = ?', [on ? 1 : 0, req.user.user_id]);
  res.json({ is_available: on });
}));

router.get('/requests', asyncRoute(async (req, res) => {
  const [p] = await pool.execute('SELECT is_available FROM delivery_man_profiles WHERE delivery_man_id = ?', [req.user.user_id]);
  if (!p[0]?.is_available) return res.json({ online: false, requests: [] });
  const [rows] = await pool.query(`${JOB_SELECT} WHERE d.delivery_status = 'PENDING' AND o.order_status = 'READY' AND o.order_type = 'HOME_DELIVERY' ORDER BY o.created_at LIMIT 50`);
  res.json({ online: true, requests: rows.map(({ contact_phone, buyer_name, ...r }) => r) }); // buyer details are revealed only after accepting
}));

router.post('/requests/:id/accept', asyncRoute(async (req, res) => {
  await transaction(async (conn) => {
    const [p] = await conn.execute('SELECT is_available FROM delivery_man_profiles WHERE delivery_man_id = ? FOR UPDATE', [req.user.user_id]);
    if (!p[0]?.is_available) throw new HttpError(409, 'Go online to accept deliveries.');
    const [active] = await conn.execute("SELECT 1 FROM deliveries WHERE rider_id = ? AND delivery_status IN ('ASSIGNED','ON_THE_WAY') LIMIT 1", [req.user.user_id]);
    if (active[0]) throw new HttpError(409, 'Finish your current delivery before accepting another.');
    const [x] = await conn.execute("UPDATE deliveries SET rider_id = ?, delivery_status = 'ASSIGNED', assigned_at = NOW() WHERE delivery_id = ? AND rider_id IS NULL AND delivery_status = 'PENDING'", [req.user.user_id, toId(req.params.id)]);
    if (!x.affectedRows) throw new HttpError(409, 'Another rider already accepted this delivery.');
    const [o] = await conn.execute('SELECT o.buyer_id, o.order_code, s.seller_id FROM deliveries d JOIN customer_orders o ON o.order_id = d.order_id JOIN stores s ON s.store_id = o.store_id WHERE d.delivery_id = ?', [req.params.id]);
    await notify(conn, o[0].buyer_id, 'Rider assigned', `A rider will deliver your order ${o[0].order_code}.`);
    await notify(conn, o[0].seller_id, 'Rider assigned', `A rider is coming to collect order ${o[0].order_code}.`);
  });
  res.json({ message: 'Delivery accepted.' });
}));

router.get('/mine', asyncRoute(async (req, res) => {
  const history = req.query.status === 'history';
  const [rows] = await pool.query(`${JOB_SELECT} WHERE d.rider_id = ? AND d.delivery_status ${history ? "IN ('DELIVERED','CANCELLED')" : "IN ('ASSIGNED','ON_THE_WAY')"} ORDER BY d.assigned_at DESC LIMIT 100`, [req.user.user_id]);
  res.json(rows);
}));

/** action: 'pickup' (food collected, heading to buyer) or 'deliver' (handed to buyer). */
router.post('/:id/:action(pickup|deliver)', asyncRoute(async (req, res) => {
  const pick = req.params.action === 'pickup';
  await transaction(async (conn) => {
    const [rows] = await conn.execute(`SELECT d.delivery_id, d.delivery_status, o.* FROM deliveries d JOIN customer_orders o ON o.order_id = d.order_id WHERE d.delivery_id = ? AND d.rider_id = ? FOR UPDATE`, [toId(req.params.id), req.user.user_id]);
    const d = rows[0];
    if (!d) throw new HttpError(404, 'Delivery not found.');
    if (pick) {
      if (d.delivery_status !== 'ASSIGNED') throw new HttpError(409, 'This delivery has already been picked up.');
      if (d.order_status !== 'READY') throw new HttpError(409, 'The kitchen has not marked this order ready yet.');
      await conn.execute("UPDATE deliveries SET delivery_status = 'ON_THE_WAY', picked_up_at = NOW() WHERE delivery_id = ?", [d.delivery_id]);
      await applyStatus(conn, d, 'ON_THE_WAY');
    } else {
      if (d.delivery_status !== 'ON_THE_WAY') throw new HttpError(409, 'Pick up the food before marking it delivered.');
      await conn.execute("UPDATE deliveries SET delivery_status = 'DELIVERED', completed_at = NOW() WHERE delivery_id = ?", [d.delivery_id]);
      await applyStatus(conn, d, 'COMPLETED');
    }
  });
  res.json({ message: pick ? 'Marked as picked up.' : 'Delivery completed.' });
}));

router.post('/:id/location', asyncRoute(async (req, res) => {
  const { latitude, longitude } = req.body || {};
  if (!isLat(latitude) || !isLng(longitude)) throw new HttpError(400, 'Valid GPS coordinates are required.');
  const [d] = await pool.execute("SELECT delivery_id FROM deliveries WHERE delivery_id = ? AND rider_id = ? AND delivery_status IN ('ASSIGNED','ON_THE_WAY')", [toId(req.params.id), req.user.user_id]);
  if (!d[0]) throw new HttpError(404, 'Active delivery not found.');
  await pool.execute('INSERT INTO delivery_locations (delivery_id, latitude, longitude) VALUES (?,?,?)', [d[0].delivery_id, latitude, longitude]);
  res.status(201).json({ message: 'Location shared.' });
}));

export default router;
