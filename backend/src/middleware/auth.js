import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';

export const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Verifies the bearer token, then re-checks the account in the database so suspensions take effect immediately. */
export const authenticate = asyncRoute(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please sign in to continue.' });
  let payload;
  try { payload = jwt.verify(token, env.jwtSecret); }
  catch { return res.status(401).json({ error: 'Your session has expired. Please sign in again.' }); }
  const [rows] = await pool.execute('SELECT user_id, role, status FROM users WHERE user_id = ?', [payload.user_id]);
  const user = rows[0];
  if (!user || user.status !== 'ACTIVE') return res.status(401).json({ error: 'This account is not active.' });
  req.user = { user_id: user.user_id, role: user.role };
  next();
});

export const allowRoles = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'You do not have permission to do that.' });

export const notify = (conn, userId, title, message) =>
  conn.execute('INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)', [userId, title, message]);
