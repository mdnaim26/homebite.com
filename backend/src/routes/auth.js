import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool, transaction } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncRoute, authenticate } from '../middleware/auth.js';
import { RE, HttpError, validate, str, normalizePhone, checkPassword, isLat, isLng } from '../utils/validate.js';

const router = Router();
const VEHICLES = ['Motorbike', 'Bicycle', 'Car'];

const publicUser = (u) => ({ user_id: u.user_id, full_name: u.full_name, email: u.email, phone: u.phone, role: u.role });
const issue = (u) => ({
  token: jwt.sign({ user_id: u.user_id, role: u.role }, env.jwtSecret, { expiresIn: env.jwtExpires }),
  user: publicUser(u)
});

router.post('/register', asyncRoute(async (req, res) => {
  const b = req.body || {};
  const data = {
    full_name: str(b.full_name, 80),
    email: str(b.email, 190).toLowerCase(),
    phone: normalizePhone(b.phone),
    role: b.role,
    business_name: str(b.business_name, 100),
    vehicle_type: str(b.vehicle_type, 40),
    vehicle_number: str(b.vehicle_number, 30)
  };
  validate((fail) => {
    if (!RE.name.test(data.full_name)) fail('full_name', 'Enter your full name (letters only, 2–80 characters).');
    if (!RE.email.test(data.email)) fail('email', 'Enter a valid email address.');
    if (!data.phone) fail('phone', 'Enter a valid Bangladeshi mobile number, e.g. 01712345678.');
    const weak = checkPassword(b.password);
    if (weak) fail('password', weak);
    if (!['BUYER', 'SELLER', 'DELIVERY_MAN'].includes(data.role)) fail('role', 'Choose how you will use HomeBite.');
    if (data.role === 'SELLER' && data.business_name.length < 2) fail('business_name', 'Enter your kitchen or business name.');
    if (data.role === 'DELIVERY_MAN' && !VEHICLES.includes(data.vehicle_type)) fail('vehicle_type', 'Choose your vehicle type.');
    if (b.accept_terms !== true) fail('accept_terms', 'Please accept the terms to continue.');
  });

  const hash = await bcrypt.hash(b.password, env.bcryptRounds);
  try {
    const user = await transaction(async (conn) => {
      const [x] = await conn.execute('INSERT INTO users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)', [data.full_name, data.email, data.phone, hash, data.role]);
      if (data.role === 'SELLER') await conn.execute('INSERT INTO seller_profiles (seller_id, business_name) VALUES (?, ?)', [x.insertId, data.business_name]);
      if (data.role === 'DELIVERY_MAN') await conn.execute('INSERT INTO delivery_man_profiles (delivery_man_id, vehicle_type, vehicle_number) VALUES (?, ?, ?)', [x.insertId, data.vehicle_type, data.vehicle_number || null]);
      return { user_id: x.insertId, ...data };
    });
    res.status(201).json(issue(user));
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      const field = String(e.sqlMessage).includes('phone') ? 'phone' : 'email';
      throw new HttpError(409, field === 'phone' ? 'That phone number is already registered.' : 'That email is already registered.', { [field]: 'Already registered. Try signing in instead.' });
    }
    throw e;
  }
}));

router.post('/login', asyncRoute(async (req, res) => {
  const email = str(req.body?.email, 190).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  validate((fail) => {
    if (!RE.email.test(email)) fail('email', 'Enter a valid email address.');
    if (!password) fail('password', 'Enter your password.');
  });
  const [rows] = await pool.execute('SELECT user_id, full_name, email, phone, role, password_hash, status FROM users WHERE email = ?', [email]);
  const user = rows[0];
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) throw new HttpError(401, 'Incorrect email or password.');
  if (user.status !== 'ACTIVE') throw new HttpError(403, 'This account has been suspended. Please contact support.');
  await pool.execute('UPDATE users SET last_login_at = NOW() WHERE user_id = ?', [user.user_id]);
  res.json(issue(user));
}));

const profileSql = `SELECT u.user_id, u.full_name, u.email, u.phone, u.role, u.default_address, u.default_latitude, u.default_longitude, u.created_at,
  sp.business_name, sp.verification_status, dp.vehicle_type, dp.vehicle_number, dp.is_available
  FROM users u LEFT JOIN seller_profiles sp ON sp.seller_id = u.user_id LEFT JOIN delivery_man_profiles dp ON dp.delivery_man_id = u.user_id WHERE u.user_id = ?`;

router.get('/me', authenticate, asyncRoute(async (req, res) => {
  const [rows] = await pool.execute(profileSql, [req.user.user_id]);
  res.json({ user: rows[0] });
}));

router.patch('/profile', authenticate, asyncRoute(async (req, res) => {
  const b = req.body || {};
  const full_name = str(b.full_name, 80);
  const phone = normalizePhone(b.phone);
  const address = str(b.default_address, 255);
  validate((fail) => {
    if (!RE.name.test(full_name)) fail('full_name', 'Enter your full name (letters only, 2–80 characters).');
    if (!phone) fail('phone', 'Enter a valid Bangladeshi mobile number.');
    if (b.default_latitude != null && b.default_latitude !== '' && !(isLat(b.default_latitude) && isLng(b.default_longitude))) fail('default_address', 'Saved coordinates are invalid.');
    if (req.user.role === 'DELIVERY_MAN' && b.vehicle_type && !VEHICLES.includes(b.vehicle_type)) fail('vehicle_type', 'Choose a valid vehicle type.');
  });
  try {
    await transaction(async (conn) => {
      await conn.execute('UPDATE users SET full_name = ?, phone = ?, default_address = ?, default_latitude = ?, default_longitude = ? WHERE user_id = ?',
        [full_name, phone, address || null, b.default_latitude || null, b.default_longitude || null, req.user.user_id]);
      if (req.user.role === 'DELIVERY_MAN' && b.vehicle_type) {
        await conn.execute('UPDATE delivery_man_profiles SET vehicle_type = ?, vehicle_number = ? WHERE delivery_man_id = ?', [b.vehicle_type, str(b.vehicle_number, 30) || null, req.user.user_id]);
      }
      if (req.user.role === 'SELLER' && str(b.business_name, 100).length >= 2) {
        await conn.execute('UPDATE seller_profiles SET business_name = ? WHERE seller_id = ?', [str(b.business_name, 100), req.user.user_id]);
      }
    });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'That phone number is already registered.', { phone: 'Already used by another account.' });
    throw e;
  }
  const [rows] = await pool.execute(profileSql, [req.user.user_id]);
  res.json({ user: rows[0] });
}));

router.post('/change-password', authenticate, asyncRoute(async (req, res) => {
  const { current_password, new_password } = req.body || {};
  validate((fail) => {
    if (!current_password) fail('current_password', 'Enter your current password.');
    const weak = checkPassword(new_password);
    if (weak) fail('new_password', weak);
  });
  const [rows] = await pool.execute('SELECT password_hash FROM users WHERE user_id = ?', [req.user.user_id]);
  if (!(await bcrypt.compare(current_password, rows[0].password_hash))) throw new HttpError(422, 'Current password is incorrect.', { current_password: 'Incorrect password.' });
  await pool.execute('UPDATE users SET password_hash = ? WHERE user_id = ?', [await bcrypt.hash(new_password, env.bcryptRounds), req.user.user_id]);
  res.json({ message: 'Password updated.' });
}));

export default router;
