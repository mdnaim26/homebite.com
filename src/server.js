import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { pool } from './config/db.js';
import { env, assertEnv } from './config/env.js';
import auth from './routes/auth.js';
import catalog from './routes/catalog.js';
import orders from './routes/orders.js';
import account from './routes/account.js';
import seller from './routes/seller.js';
import delivery from './routes/delivery.js';
import admin from './routes/admin.js';

assertEnv();
const app = express();
app.set('trust proxy', 1);
app.use(helmet());

const origins = (process.env.CLIENT_ORIGINS || 'http://localhost:5500,http://127.0.0.1:5500').split(',').map((x) => x.trim());
app.use(cors({
  origin: (origin, cb) => (!origin || origins.includes(origin) ? cb(null, true) : cb(new Error('Origin not allowed by CORS'))),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
}));
app.use(express.json({ limit: '100kb' }));
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many sign-in attempts. Please wait a few minutes.' } }));
app.use('/api/auth/register', rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many sign-up attempts. Please try again later.' } }));

app.get('/api/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok', service: 'HomeBite API' });
});
app.use('/api/auth', auth);
app.use('/api/orders', orders);
app.use('/api/seller', seller);
app.use('/api/delivery', delivery);
app.use('/api/admin', admin);
app.use('/api', catalog);
app.use('/api', account);

app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body.' });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong on our side. Please try again.', ...(err.fields ? { fields: err.fields } : {}) });
});

app.listen(env.port, () => console.log(`HomeBite API listening on ${env.port}`));
