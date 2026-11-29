// Production-safe seed: creates the administrator and reference categories only. No sample kitchens or users.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';
import { env } from './env.js';
import { checkPassword, normalizePhone } from '../utils/validate.js';

const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.startsWith('CHANGE_')) {
  throw new Error('Set ADMIN_EMAIL and a strong ADMIN_PASSWORD in .env first');
}
const weak = checkPassword(ADMIN_PASSWORD);
if (weak) throw new Error(`ADMIN_PASSWORD is too weak: ${weak}`);

const hash = await bcrypt.hash(ADMIN_PASSWORD, env.bcryptRounds);
await pool.execute(
  `INSERT INTO users (full_name, email, phone, password_hash, role)
   VALUES (?, ?, ?, ?, 'ADMIN')
   ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), password_hash = VALUES(password_hash), role = 'ADMIN', status = 'ACTIVE'`,
  [ADMIN_NAME || 'HomeBite Admin', ADMIN_EMAIL.toLowerCase(), normalizePhone(ADMIN_PHONE), hash]
);

const categories = [['Rice & Biryani', '🍚'], ['Curry', '🍛'], ['Fish', '🐟'], ['Bakery', '🧁'], ['Dessert', '🍮'], ['Healthy', '🥗'], ['Snacks', '🥟'], ['Beverages', '🥤']];
for (const [name, emoji] of categories) {
  await pool.execute('INSERT INTO categories (category_name, emoji) VALUES (?, ?) ON DUPLICATE KEY UPDATE emoji = VALUES(emoji)', [name, emoji]);
}
await pool.end();
console.log(`Administrator ready: ${ADMIN_EMAIL}. Categories seeded.`);
