// DEVELOPMENT ONLY. Inserts a few clearly-labelled test kitchens around Dhaka so the
// "kitchens near me" flow can be tried before real sellers register. Never run in production.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

if (process.env.NODE_ENV === 'production') throw new Error('seed-dev refuses to run when NODE_ENV=production');

const hash = await bcrypt.hash(`dev-${Date.now()}-${Math.random()}`, 10);
const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM users WHERE email LIKE '%@homebite-test.invalid'");
if (n > 0) { console.log('Test kitchens already exist; nothing to do.'); await pool.end(); process.exit(0); }

const [cats] = await pool.query('SELECT category_id, category_name FROM categories');
const cat = Object.fromEntries(cats.map(c => [c.category_name, c.category_id]));
if (!cats.length) throw new Error('Run `npm run db:seed` first (categories are missing).');

const kitchens = [
  ['Test Kitchen · Dhanmondi', 'Dhanmondi', 23.7461, 90.3742, [['Chicken khichuri', 'Rice & Biryani', 180], ['Beef tehari', 'Rice & Biryani', 220], ['Mishti doi', 'Dessert', 90]]],
  ['Test Kitchen · Banani', 'Banani', 23.7937, 90.4066, [['Butter cookies (12 pcs)', 'Bakery', 240], ['Chicken roast & polao', 'Rice & Biryani', 260]]],
  ['Test Kitchen · Mirpur', 'Mirpur', 23.8223, 90.3654, [['Beef bhuna & paratha', 'Curry', 230], ['Shorshe ilish', 'Fish', 350]]],
  ['Test Kitchen · Uttara', 'Uttara', 23.8759, 90.3795, [['Seasonal garden salad', 'Healthy', 140], ['Vegetable samosa (6 pcs)', 'Snacks', 90]]]
];

let i = 0;
for (const [name, area, lat, lng, foods] of kitchens) {
  i++;
  const [u] = await pool.execute("INSERT INTO users (full_name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, 'SELLER', 'SUSPENDED')", [name, `test-kitchen-${i}@homebite-test.invalid`, `0170000000${i}`, hash]);
  await pool.execute("INSERT INTO seller_profiles (seller_id, business_name, verification_status) VALUES (?, ?, 'VERIFIED')", [u.insertId, name]);
  const [s] = await pool.execute("INSERT INTO stores (seller_id, store_name, description, area, address, latitude, longitude, approval_status) VALUES (?, ?, 'Test data for development.', ?, ?, ?, ?, 'APPROVED')", [u.insertId, name, area, `${area}, Dhaka`, lat, lng]);
  for (const [fname, c, price] of foods) {
    await pool.execute('INSERT INTO foods (store_id, category_id, food_name, description, price, prep_time) VALUES (?, ?, ?, ?, ?, ?)', [s.insertId, cat[c], fname, 'Test item', price, '30 min']);
  }
}
await pool.end();
console.log('Inserted 4 test kitchens (suspended seller logins, cannot sign in). Remove them before launch.');
